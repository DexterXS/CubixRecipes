"""Incremental server-scoped observations of immutable Atlas v2 sprite pixels.

Primary Atlas candidates carry an explicit meta identity. ZIP candidates arise
from name-based display matching, never an exact variant binding; their art is
reported separately as fallback and is not evidence for actual item colors.
"""
from __future__ import annotations

import hashlib
import json
import re
import struct
import threading
import time
import uuid
import zlib
from collections import Counter, OrderedDict, defaultdict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from app.indexer.itempanel_icon_catalog import GOOD_ICON
from app.items.item_catalog import build_item_raw
from app.services.resource_icon_semantics import read_icon_semantics, summarize_pixels

_VERSION = 1
_MAX_COMPRESSED = 16 * 1024 * 1024
_MAX_PIXELS = 24 * 1024 * 1024
_MAX_ENTRIES = 100_000
_BATCH = 256
_GOOD = {'good', GOOD_ICON}
_PNG = b'\x89PNG\r\n\x1a\n'
_safe_page = re.compile(r'^[A-Za-z0-9._-]+\.png$')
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
    updated: float = field(default_factory=time.monotonic)

    def metadata(self):
        return {'status': self.status, 'processed': self.processed, 'total': self.total,
                'observed': self.observed, 'fallback': self.fallback,
                'atlas_revision': self.revision, 'error': self.error}


_states: OrderedDict[str, _Snapshot] = OrderedDict()


def _raw(entry):
    return getattr(entry, 'raw', None) or build_item_raw(entry.canonical_key, entry.meta, entry.nbt_raw)


def _identity(entry):
    return str(entry.canonical_key).casefold(), int(entry.meta)


def _eligible(entry):
    return not (getattr(entry, 'has_nbt', False) or getattr(entry, 'nbt_raw', None)) and 0 <= int(entry.meta) < 32767


def _revision(context):
    service = getattr(context, 'atlas_revision_service', None)
    if service is None:
        return None
    try:
        return service.store.read_current_revision()
    except (OSError, ValueError, AttributeError):
        return None


def _cache_key(context, entries, revision):
    catalog = context.item_catalog_service
    fingerprint = getattr(catalog, 'last_cache_fingerprint', None)
    # Catalog fingerprint incorporates icon source fingerprints calculated on
    # scan. No source-directory walk on every UI/list/MCP request.
    return hashlib.sha256(json.dumps([_VERSION, fingerprint or f'ephemeral-{id(entries)}', revision, len(entries)],
                                    separators=(',', ':')).encode()).hexdigest()


def _safe_icon_record(record):
    return (isinstance(record, dict) and record.get('source') in {'nei_icon_exact', 'nei_icon_fallback'}
            and isinstance(record.get('palette'), list) and len(record['palette']) <= 3)


def _load_checkpoint(path: Path, key, total):
    try:
        if path.stat().st_size > 64 * 1024 * 1024:
            return {}, 0
        data = json.loads(path.read_text(encoding='utf-8'))
        rows, processed = data.get('records'), data.get('processed')
        if (data.get('key') != key or type(processed) is not int or not 0 <= processed <= total
                or not isinstance(rows, dict) or len(rows) > processed):
            return {}, 0
        return {raw: record for raw, record in rows.items() if isinstance(raw, str) and _safe_icon_record(record)}, processed
    except (OSError, TypeError, ValueError, AttributeError):
        return {}, 0


def _save_checkpoint(path, key, records, processed):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f'.{path.name}.{uuid.uuid4().hex}.tmp')
    try:
        temporary.write_text(json.dumps({'key': key, 'processed': processed, 'records': records},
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


def _rect(candidate):
    if candidate.get('coordinateSpace', 'pixel') != 'pixel':
        return None
    values = tuple(candidate.get(k) for k in ('x', 'y', 'w', 'h'))
    if any(type(v) is not int for v in values):
        return None
    x, y, w, h = values
    return values if min(x, y) >= 0 and 0 < w <= 256 and 0 < h <= 256 else None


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
    return result


def _index_candidates(service, revision):
    if not service or not revision:
        return {}, {}
    try:
        index = service.store.read_json(revision, 'index.json')
        if not isinstance(index, dict) or index.get('revision') != revision:
            raise OSError('active atlas index unavailable')
        primary, fallback = {}, {}
        for candidate in index.get('candidates', []):
            if (not isinstance(candidate, dict) or candidate.get('revision') != revision
                    or candidate.get('quality') not in _GOOD or not _rect(candidate)
                    or not isinstance(candidate.get('page'), str) or not _safe_page.fullmatch(candidate['page'])):
                continue
            raw = candidate.get('raw')
            if not isinstance(raw, str) or not raw.startswith('<') or not raw.endswith('>') or '*' in raw:
                continue
            if candidate.get('source') not in {'primary', 'zip'}:
                continue
            exact = candidate.get('source') == 'primary' and type(candidate.get('meta')) is int
            bucket = primary if exact else fallback
            key = raw.casefold()
            old = bucket.get(key)
            if old is None or int(candidate.get('size') or 32) < int(old.get('size') or 32):
                bucket[key] = candidate
        return primary, fallback
    except (ValueError, TypeError, AttributeError) as exc:
        raise OSError('active atlas index invalid') from exc


def _publish(scope, state, records, processed, status, error=None):
    counts = Counter(record.get('source') for record in records.values())
    with _lock:
        if _states.get(scope) is state:
            state.records = dict(records)
            state.processed = processed
            state.status = status
            state.observed = counts['nei_icon_exact']
            state.fallback = counts['nei_icon_fallback']
            state.error = error
            state.updated = time.monotonic()


def _is_current(scope, state):
    with _lock:
        return _states.get(scope) is state


def _work(scope, context, entries, state):
    path = Path(context.admin_data_dir) / 'resource_icon_observations.json'
    records, processed = {}, 0
    try:
        with _worker_slots:
            if not _is_current(scope, state):
                return
            service = getattr(context, 'atlas_revision_service', None)
            primary, fallback = _index_candidates(service, state.revision)
            # Avoid lower-cased bindings where multiple canonical registry
            # spellings collide; that historical display mapping is ambiguous.
            identities = defaultdict(set)
            for entry in entries:
                if _eligible(entry):
                    identities[_identity(entry)].add(entry.canonical_key)
            jobs = []
            for entry in entries:
                raw = _raw(entry)
                ambiguous = not _eligible(entry) or len(identities[_identity(entry)]) != 1
                exact = None if ambiguous else primary.get(raw.casefold())
                if exact and exact.get('meta') != entry.meta:
                    exact = None
                alt = None if ambiguous else fallback.get(raw.casefold())
                if alt and alt.get('meta') is not None and alt.get('meta') != entry.meta:
                    alt = None
                # Stable page ordering means each page is inflated once in
                # the common path. Cache cursor can resume after interruption.
                page = (exact or alt or {}).get('page', '')
                jobs.append((page, raw, entry, exact, alt, ambiguous))
            jobs.sort(key=lambda job: (job[0],job[1]))
            records, processed = _load_checkpoint(path,state.key,len(jobs))
            _publish(scope,state,records,processed,'running')
            page_rects = defaultdict(set)
            for _,_,_,exact,alt,_ in jobs[processed:]:
                for candidate in (exact,alt):
                    if candidate:
                        page_rects[candidate['page']].add(_rect(candidate))
            # Retain tiny summaries, never multiple inflated atlas pages.
            # Precompute all relevant rectangles on first use of each page.
            # A fallback on another page cannot repeatedly trigger decoding
            # of the large primary atlas.
            page_summaries = {}

            def observe(candidate):
                if candidate is None or service is None:
                    return None
                name = candidate['page']
                rect = _rect(candidate)
                if name not in page_summaries:
                    data = service.read_page(name,state.revision)
                    if not data:
                        # A missing immutable page may be transient on storage;
                        # don't mark the run complete or cache missing evidence.
                        raise OSError('atlas page unavailable')
                    page = _decode_page(data)
                    page_summaries[name] = {area:_observe_rect(page,area) for area in page_rects[name]}
                    del page, data
                result = page_summaries[name].get(rect)
                if not result:
                    return None
                exact = candidate.get('source') == 'primary' and type(candidate.get('meta')) is int
                return {**result, 'source': 'nei_icon_exact' if exact else 'nei_icon_fallback',
                        'scope': '2D exact NEI sprite pixels; not physical geometry or material' if exact else
                                 '2D display fallback art; not verified pixels of this exact item variant',
                        'atlas_revision': state.revision, 'icon_binding': 'primary_exact' if exact else 'display_fallback'}

            for index in range(processed,len(jobs)):
                if index % _BATCH == 0 and not _is_current(scope,state):
                    return
                _,raw,entry,exact,alt,ambiguous=jobs[index]
                if not ambiguous:
                    result = observe(exact)
                    if result is None:
                        # Prefer an exact original NEI icon over approximate
                        # ZIP art, independent of atlas readiness or size.
                        result = read_icon_semantics(context,entry)
                    if result is None:
                        result = observe(alt)
                    if result:
                        records[raw] = result
                processed = index+1
                if processed % _BATCH == 0 or processed == len(jobs):
                    if processed % (_BATCH*4) == 0 or processed == len(jobs):
                        _publish(scope,state,records,processed,'running')
                    if processed % (_BATCH*4) == 0:
                        if not _is_current(scope,state):
                            return
                        _save_checkpoint(path,state.key,records,processed)
                    # Yield the GIL between chunks so interactive APIs remain
                    # responsive; one page/worker at a time bounds memory.
                    time.sleep(.005)
            if not _is_current(scope,state):
                return
            _save_checkpoint(path,state.key,records,processed)
            _publish(scope,state,records,processed,'complete')
    except Exception as exc:
        _publish(scope,state,records,processed,'error',exc.__class__.__name__)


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
                    'atlas_revision':None,'error':'unsupported_catalog'}
    revision = _revision(context)
    key = _cache_key(context,entries,revision)
    scope = str(Path(context.admin_data_dir).resolve())
    with _lock:
        state = _states.get(scope)
        if state is None or state.key != key or (state.status=='error' and time.monotonic()-state.updated>=30):
            state = _Snapshot(key,revision,len(entries))
            _states[scope] = state
            threading.Thread(target=_work,args=(scope,context,entries,state),name='resource-icon-enrichment',daemon=True).start()
        _states.move_to_end(scope)
        for old_scope,old in list(_states.items()):
            if len(_states)<=4:
                break
            if old_scope != scope and old.status in {'complete','error'}:
                _states.pop(old_scope,None)
        return state.records,state.metadata()
