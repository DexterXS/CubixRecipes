"""Incremental server-scoped observations of immutable Atlas v2 sprite pixels.

Primary Atlas candidates carry an explicit meta identity. ZIP candidates arise
from name-based display matching, never an exact variant binding; their art is
reported separately as fallback and is not evidence for actual item colors.
"""
from __future__ import annotations

import hashlib
import json
import struct
import threading
import time
import uuid
import zlib
from collections import Counter, OrderedDict, defaultdict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from app.items.item_catalog import build_item_raw
from app.services.resource_icon_semantics import read_icon_semantics, summarize_pixels
from app.services.resource_icon_sources import _candidate_key, _legacy_service, _legacy_marker, _rect, _index_candidates, _legacy_candidates, DisplayCandidates, _primary_atlas_candidates, _bundled_atlas_marker

_VERSION = 6
_MAX_COMPRESSED = 16 * 1024 * 1024
_MAX_PIXELS = 24 * 1024 * 1024
_MAX_ENTRIES = 100_000
_BATCH = 256
_PNG = b'\x89PNG\r\n\x1a\n'
_lock = threading.RLock()
_worker_slots = threading.Semaphore(1)


@dataclass
class _Snapshot:
    key: str
    revision: str | None
    total: int
    records: dict[str, dict] = field(default_factory=dict)
    processed: int = 0
    status: str = 'pending'
    observed: int = 0
    fallback: int = 0
    error: str | None = None
    legacy_marker: tuple | None = None
    bundled_marker: tuple | None = None
    diagnostics: dict[str, int] = field(default_factory=dict)
    updated: float = field(default_factory=time.monotonic)

    def metadata(self):
        return {'status': self.status, 'processed': self.processed, 'total': self.total,
                'observed': self.observed, 'fallback': self.fallback,
                'atlas_revision': self.revision, 'error': self.error,'diagnostics':dict(self.diagnostics)}


_states: OrderedDict[str, _Snapshot] = OrderedDict()


def _raw(entry):
    return getattr(entry, 'raw', None) or build_item_raw(entry.canonical_key, entry.meta, entry.nbt_raw)


def _identity(entry):
    return str(entry.canonical_key).casefold(), int(entry.meta)


def _eligible(entry):
    # Forge uses 32767 specifically as wildcard; larger metadata values
    # occur as genuine catalogue variants (e.g. Botany).
    return not (getattr(entry, 'has_nbt', False) or getattr(entry, 'nbt_raw', None)) and 0 <= int(entry.meta) <= 2147483647 and int(entry.meta)!=32767


def _revision(context):
    service = getattr(context, 'atlas_revision_service', None)
    if service is None:
        return None
    try:
        return service.store.read_current_revision()
    except (OSError, ValueError, AttributeError):
        return None


def _cache_key(context, entries, revision, legacy_marker, bundled_marker):
    catalog = context.item_catalog_service
    fingerprint = getattr(catalog, 'last_cache_fingerprint', None)
    # Catalog fingerprint incorporates icon source fingerprints calculated on
    # scan. No source-directory walk on every UI/list/MCP request.
    return hashlib.sha256(json.dumps([_VERSION, fingerprint or f'ephemeral-{id(entries)}', revision, legacy_marker, bundled_marker, len(entries)],
                                    separators=(',', ':')).encode()).hexdigest()


def _safe_icon_record(record):
    return (isinstance(record, dict) and record.get('source') in {'nei_icon_exact', 'nei_icon_fallback'}
            and isinstance(record.get('palette'), list) and len(record['palette']) <= 6)


def _load_checkpoint(path: Path, key, total):
    try:
        if path.stat().st_size > 64 * 1024 * 1024:
            return {}, 0, {}
        data = json.loads(path.read_text(encoding='utf-8'))
        rows, processed = data.get('records'), data.get('processed')
        diagnostics=data.get('diagnostics',{})
        if (data.get('key') != key or type(processed) is not int or not 0 <= processed <= total
                or not isinstance(rows, dict) or len(rows) > processed
                or not all(isinstance(raw,str) and _safe_icon_record(record) for raw,record in rows.items())
                or not isinstance(diagnostics,dict) or not all(type(v) is int and v>=0 for v in diagnostics.values())):
            return {}, 0, {}
        return rows, processed, diagnostics
    except (OSError, TypeError, ValueError, AttributeError):
        return {}, 0, {}


def _save_checkpoint(path, key, records, processed, diagnostics):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f'.{path.name}.{uuid.uuid4().hex}.tmp')
    try:
        temporary.write_text(json.dumps({'key': key, 'processed': processed, 'records': records,'diagnostics':diagnostics},
                                        separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
        temporary.replace(path)
    finally:
        try:
            temporary.unlink(missing_ok=True)
        except OSError:
            pass

def _decode_page(data: bytes):
    """Bound generated, RGBA/filter-zero Atlas v2 pages before any allocation."""
    if len(data) < 33 or len(data) > _MAX_COMPRESSED or not data.startswith(_PNG):
        return None
    try:
        if struct.unpack_from('>I', data, 8)[0] != 13 or data[12:16] != b'IHDR':
            return None
        w, h, depth, typ, compression, filtering, interlace = struct.unpack_from('>IIBBBBB', data, 16)
        if not (0 < w <= 16384 and 0 < h <= 16384 and w*h <= _MAX_PIXELS and
                (depth, typ, compression, filtering, interlace) == (8, 6, 0, 0, 0)):
            return None
        pos, payload = 8, bytearray()
        while pos+12 <= len(data):
            size = struct.unpack_from('>I', data, pos)[0]
            end = pos+size+12
            if end > len(data):
                return None
            name = data[pos+4:pos+8]
            if name == b'IDAT':
                payload.extend(data[pos+8:pos+8+size])
            pos = end
            if name == b'IEND':
                break
        stride = 1+w*4
        bound = stride*h
        decoder = zlib.decompressobj()
        rows = decoder.decompress(payload, bound+1)
        if len(rows) != bound or not decoder.eof or decoder.unconsumed_tail:
            return None
        # Both Atlas builders emit filter-zero RGBA; refuse unexpected foreign
        # page encodings rather than decode unbounded input.
        if any(rows[y*stride] != 0 for y in range(h)):
            return None
        return w, h, rows
    except (struct.error, OverflowError, zlib.error, ValueError):
        return None


def _observe_rect(page, rect):
    if not page or not rect:
        return None
    pw, ph, pixels = page
    x, y, w, h = rect
    if x+w > pw or y+h > ph:
        return None
    stride = 1+pw*4
    # Decode once per page; for 256px art use a regular bounded sample
    # (reported explicitly), preserving 2D silhouette and dominant colors.
    step = max(1, (max(w,h)+63)//64)
    rows = []
    for row in range(y, y+h, step):
        start = row*stride+1+x*4
        stop = start+w*4
        source = pixels[start:stop]
        rows.append(source if step == 1 else b''.join(source[i:i+4] for i in range(0,len(source),step*4)))
    result = summarize_pixels((w+step-1)//step, (h+step-1)//step, rows)
    if result:
        result = {**result, 'sample_step': step}
        if 'visible_planes' in result:
            result['visible_planes']['sample_step'] *= step
    return result


def _publish(scope, state, records, processed, status, error=None, diagnostics=None):
    counts = Counter(record.get('source') for record in records.values())
    with _lock:
        if _states.get(scope) is state:
            state.records = dict(records)
            state.processed = processed
            state.status = status
            state.observed = counts['nei_icon_exact']
            state.fallback = counts['nei_icon_fallback']
            state.error = error
            if diagnostics is not None: state.diagnostics=dict(diagnostics)
            state.updated = time.monotonic()


def _is_current(scope, state):
    with _lock:
        return _states.get(scope) is state


def _work(scope, context, entries, state):
    path = Path(context.admin_data_dir) / 'resource_icon_observations.json'
    records, processed, diagnostics = {}, 0, Counter()
    try:
        with _worker_slots:
            if not _is_current(scope, state): return
            service = getattr(context, 'atlas_revision_service', None)
            legacy_service=_legacy_service(context)
            primary, fallback, v2_error = _index_candidates(service, state.revision, diagnostics)
            legacy, legacy_error = _legacy_candidates(context, entries, diagnostics)
            direct_primary,direct_fallback,primary_error=_primary_atlas_candidates(context,diagnostics)
            unresolved=bool(v2_error or legacy_error or primary_error)
            # Guard old case-folded registries that contain distinct canonical
            # spellings. NBT is preserved in the candidate key and is never
            # an exact original-image claim.
            identities=defaultdict(set)
            for entry in entries:
                identities[_identity(entry)[0]].add(entry.canonical_key)
            lookup=DisplayCandidates(primary,fallback,legacy,direct_primary,direct_fallback)
            jobs=[]
            for entry in entries:
                raw=_raw(entry)
                registry,meta=_identity(entry)
                key=_candidate_key(raw)
                ambiguous=not key or len(identities[registry])!=1
                eligible=_eligible(entry) and not ambiguous
                if ambiguous: diagnostics['skip_ambiguous_raw']+=1
                elif eligible: diagnostics['eligible_exact']+=1
                else: diagnostics['skip_exact_nbt_or_meta']+=1
                candidates=lookup.match(raw,registry,meta,eligible) if not ambiguous else []
                for candidate in candidates:
                    binding=candidate['_binding']
                    diagnostics['items_'+binding]+=1
                if not ambiguous and not candidates: diagnostics['items_no_atlas_mapping']+=1
                first=candidates[0] if candidates else {}
                jobs.append(((first.get('_backend',''),first.get('page','')),raw,entry,candidates,eligible,ambiguous))
            jobs.sort(key=lambda job:(job[0],job[1]))
            records,processed,saved_diagnostics=_load_checkpoint(path,state.key,len(jobs))
            # Saved runtime diagnostics reflect completed work; mapping
            # diagnostics above are recomputed from these immutable sources.
            for key,number in saved_diagnostics.items():
                if key.startswith(('pages_','rectangles_','direct_','observations_','skip_unobserved')):
                    diagnostics[key]=number
            if processed:diagnostics['checkpoint_resumed']=processed
            _publish(scope,state,records,processed,'running',diagnostics=diagnostics)
            page_rects=defaultdict(set)
            for _,_,_,candidates,_,_ in jobs[processed:]:
                for candidate in candidates:
                    if candidate and candidate['_backend']!='bundled_atlas':
                        page_rects[(candidate['_backend'],candidate['page'])].add(_rect(candidate))
            # Tiny palette summaries only; one bounded inflated page at a time.
            page_summaries={}
            page_errors={}

            def sources_unchanged():
                return (_revision(context)==state.revision and _legacy_marker(context)==state.legacy_marker
                        and _bundled_atlas_marker(context)==state.bundled_marker)

            def observe(candidate):
                nonlocal unresolved
                if candidate is None:return None
                name=candidate['page'];backend=candidate['_backend'];page_key=(backend,name)
                if backend=='bundled_atlas':
                    diagnostics['observations_bundled']+=1
                    return {**candidate['_observation'],'source':'nei_icon_fallback',
                            'scope':'2D bundled frontend display artwork; not verified current server item pixels',
                            'atlas_revision':candidate['_revision'],'icon_binding':'bundled_display_fallback',
                            'icon_source':'bundled_frontend','display_registry':candidate['_registry'],'display_meta':candidate['_meta']}
                rect=_rect(candidate)
                if page_key not in page_summaries:
                    diagnostics['pages_requested']+=1
                    try:
                        if backend=='legacy' and legacy_service:
                            data=legacy_service.read_atlas_png(name)
                        elif backend=='primary_atlas':
                            data=context.itempanel_icon_catalog.read_atlas_png()
                        else:
                            data=service.read_page(name,state.revision) if service else None
                    except (OSError,ValueError,TypeError):
                        data=None
                    if not data:
                        diagnostics['pages_missing']+=1;page_errors[page_key]='missing'
                        page_summaries[page_key]={}
                        return None
                    page=_decode_page(data)
                    if page is None:
                        diagnostics['pages_decoder_rejected']+=1;page_errors[page_key]='decoder'
                        page_summaries[page_key]={}
                        return None
                    diagnostics['pages_decoded']+=1
                    if page:
                        diagnostics['rectangles_requested']+=len(page_rects[page_key])
                    summary={area:_observe_rect(page,area) for area in page_rects[page_key]}
                    diagnostics['rectangles_observed']+=sum(bool(result) for result in summary.values())
                    diagnostics['rectangles_unobserved']+=sum(not result for result in summary.values())
                    page_summaries[page_key]=summary
                    del page,data
                result=page_summaries[page_key].get(rect)
                if not result:return None
                exact=candidate['_exact']
                return {**result,'source':'nei_icon_exact' if exact else 'nei_icon_fallback',
                        'scope':'2D exact NEI sprite pixels; not physical geometry or material' if exact else
                                '2D display fallback art; not verified pixels of this exact item variant',
                        'atlas_revision':candidate['_revision'],
                        'icon_binding':candidate['_binding'], 'icon_source':candidate['source'],
                        'display_registry':candidate['_registry'], 'display_meta':candidate['_meta']}

            for index in range(processed,len(jobs)):
                if index%_BATCH==0 and not _is_current(scope,state):return
                _,raw,entry,candidates,eligible,ambiguous=jobs[index]
                if not ambiguous:
                    result=None
                    direct_result=None
                    preferred=candidates[0] if candidates else None
                    if preferred and preferred['_exact']:
                        result=observe(preferred)
                    # Original exact primary files match the UI's direct
                    # primary atlas preference. Never use original NBT as exact.
                    if result is None and eligible:
                        diagnostics['direct_attempts']+=1
                        direct_result=read_icon_semantics(context,entry)
                        if direct_result:
                            diagnostics['direct_observed']+=1
                            if direct_result.get('source')=='nei_icon_exact':result=direct_result
                    if result is None:
                        for candidate in candidates:
                            if candidate is preferred and preferred['_exact']:continue
                            result=observe(candidate)
                            if result:break
                    if result is None:result=direct_result
                    if result:
                        records[raw]=result
                        if result.get('icon_binding')=='legacy_display_fallback':diagnostics['observations_legacy']+=1
                    else:
                        diagnostics['skip_unobserved']+=1
                        if any(candidate and page_errors.get((candidate['_backend'],candidate['page']))
                               for candidate in candidates):
                            unresolved=True
                processed=index+1
                if processed%_BATCH==0 or processed==len(jobs):
                    if processed%(_BATCH*4)==0 or processed==len(jobs):
                        _publish(scope,state,records,processed,'running',diagnostics=diagnostics)
                    if processed%(_BATCH*4)==0 and processed<len(jobs) and not unresolved and (records or not (primary or fallback or legacy or direct_primary or direct_fallback)):
                        if not _is_current(scope,state):return
                        if not sources_unchanged():
                            _publish(scope,state,records,processed,'error','icon_sources_changed',diagnostics);return
                        _save_checkpoint(path,state.key,records,processed,dict(diagnostics))
                    time.sleep(.005)
            if not _is_current(scope,state):return
            if not sources_unchanged():
                _publish(scope,state,records,processed,'error','icon_sources_changed',diagnostics);return
            # A zero result despite mapped candidates (or transient source
            # failures) is not durable completion. Retry from last good
            # checkpoint, preserving visible partial results in memory.
            if unresolved or (not records and (primary or fallback or legacy or direct_primary or direct_fallback)):
                _publish(scope,state,records,processed,'error','icon_sources_incomplete',diagnostics);return
            _save_checkpoint(path,state.key,records,processed,dict(diagnostics))
            _publish(scope,state,records,processed,'complete',diagnostics=diagnostics)
    except Exception as exc:
        _publish(scope,state,records,processed,'error',exc.__class__.__name__,diagnostics)


def resource_icon_observations(context) -> tuple[dict[str,dict],dict[str,Any]]:
    """Return a stable read snapshot immediately; first access queues enrichment.

    No HTTP request decodes atlases or scans their files. Published map objects
    are replaced, not mutated. A matching persistent checkpoint resumes after
    restart; rescan or active Atlas revision changes invalidate the old map.
    """
    catalog = getattr(context,'item_catalog_service',None)
    entries = getattr(catalog,'entries',None)
    if entries is None:
        entries = []
    if not hasattr(context,'admin_data_dir') or len(entries)>_MAX_ENTRIES:
        return {}, {'status':'error','processed':0,'total':len(entries),'observed':0,'fallback':0,
                    'atlas_revision':None,'error':'unsupported_catalog','diagnostics':{}}
    revision = _revision(context)
    legacy_marker=_legacy_marker(context)
    bundled_marker=_bundled_atlas_marker(context)
    key = _cache_key(context,entries,revision,legacy_marker,bundled_marker)
    scope = str(Path(context.admin_data_dir).resolve())
    with _lock:
        state = _states.get(scope)
        if state is None or state.key != key or (state.status=='error' and time.monotonic()-state.updated>=30):
            state = _Snapshot(key,revision,len(entries),legacy_marker=legacy_marker,bundled_marker=bundled_marker)
            _states[scope] = state
            threading.Thread(target=_work,args=(scope,context,entries,state),name='resource-icon-enrichment',daemon=True).start()
        _states.move_to_end(scope)
        for old_scope,old in list(_states.items()):
            if len(_states)<=4:
                break
            if old_scope != scope and old.status in {'complete','error'}:
                _states.pop(old_scope,None)
        return state.records,state.metadata()
