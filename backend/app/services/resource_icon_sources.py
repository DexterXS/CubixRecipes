"""Resolve bounded atlas display candidates without reading image bytes."""
from __future__ import annotations

import re
import base64
import zlib
import json
from pathlib import Path

from app.indexer.itempanel_icon_catalog import GOOD_ICON
from app.atlas.registry import AtlasRegistry
from app.services.recipe_item_rules import ITEM_RAW_PATTERN
from app.services.derived_recipe_prices import item_token, fold_registry
from app.services.resource_icon_faces import unpack_face_observation

_GOOD = {'good', GOOD_ICON}
_BAD = {'question', 'empty', 'invalid', 'missing_texture_icon', 'transparent_icon',
        'empty_or_black_icon', 'unsupported_icon', 'no_icon_file'}
_MAX_MANIFEST_BYTES = 64 * 1024 * 1024
_MAX_ENTRIES = 100_000
_registry = re.compile(r'^[A-Za-z0-9_|.-]+:[A-Za-z0-9_./-]+$')
_safe_page = re.compile(r'^[A-Za-z0-9._-]+\.png$')

def _candidate_key(raw):
    if not isinstance(raw,str): return None
    match=ITEM_RAW_PATTERN.fullmatch(raw.strip())
    if not match or match[4] or match[2] in ('*','32767') or match[1].startswith('ore:'):
        return None
    token=item_token(raw)
    # Normalize registry case and meta=0 only, not text inside an NBT value.
    return fold_registry(token) if token else None


def _legacy_service(context):
    return (getattr(context,'mod_icon_atlas_service',None)
            or getattr(context,'mod_icon_service',None)
            or getattr(getattr(context,'atlas_revision_service',None),'mod_icon_service',None))


def _legacy_marker(context):
    service=_legacy_service(context)
    if service is None: return None
    root=getattr(service,'atlases_dir',None)
    if root is None:
        return ('legacy_service',str(getattr(service,'manifest_revision','unversioned')))
    try:
        path=Path(root)/'mod-icons-atlas.json'
        stat=path.stat()
        return ('legacy_manifest',str(path),stat.st_size,stat.st_mtime_ns)
    except OSError:
        return ('legacy_manifest_missing',str(root))


def _axis_value(value, axis):
    if isinstance(value,dict): value=value.get(axis,0)
    return value if type(value) is int and 0<=value<=16384 else 0


def _rect(candidate):
    values = tuple(candidate.get(k) for k in ('x', 'y', 'w', 'h'))
    if any(type(v) is not int for v in values): return None
    x,y,w,h=values
    if min(x,y)<0 or min(w,h)<=0: return None
    space=candidate.get('coordinateSpace') or 'pixel'
    if space=='cell':
        tile=candidate.get('tileSize')
        if type(tile) is not int or not 0<tile<=256: return None
        sx,sy=_axis_value(candidate.get('spacing'),'x'),_axis_value(candidate.get('spacing'),'y')
        px,py=_axis_value(candidate.get('padding'),'x'),_axis_value(candidate.get('padding'),'y')
        x=px+x*(tile+sx);y=py+y*(tile+sy)
        w=w*tile+(w-1)*sx;h=h*tile+(h-1)*sy
    elif space!='pixel':
        return None
    if not (0<w<=256 and 0<h<=256 and 0<=x<16384 and 0<=y<16384): return None
    aw,ah=candidate.get('atlasWidth'),candidate.get('atlasHeight')
    if type(aw) is int and aw>0 and x+w>aw:return None
    if type(ah) is int and ah>0 and y+h>ah:return None
    return x,y,w,h


def _candidate_add(candidate, primary, fallback, diagnostics, prefix, revision, page=None, legacy=False):
    diagnostics[prefix+'_candidates']+=1
    if not isinstance(candidate,dict):
        diagnostics[prefix+'_invalid_record']+=1;return
    if candidate.get('revision') not in (None,'',revision):
        diagnostics[prefix+'_revision_mismatch']+=1;return
    if candidate.get('quality') in _BAD:
        diagnostics[prefix+'_rejected_quality']+=1;return
    # Like frontend, unknown old quality may be display-good, but only
    # explicitly good primary identity can be an exact pixel observation.
    verified_quality=candidate.get('quality') in _GOOD
    if not verified_quality: diagnostics[prefix+'_unverified_quality']+=1
    normalized={**(page or {}),**{k:v for k,v in candidate.items() if v is not None}}
    filename=candidate.get('page')
    if not isinstance(filename,str) or not _safe_page.fullmatch(filename):
        diagnostics[prefix+'_invalid_page']+=1;return
    if prefix!='bundled_atlas' and not _rect(normalized):
        diagnostics[prefix+'_invalid_geometry']+=1;return
    raw=candidate.get('raw')
    raw_key=_candidate_key(raw)
    match=ITEM_RAW_PATTERN.fullmatch(raw.strip()) if raw_key else None
    explicit_key=candidate.get('key')
    explicit_meta=candidate.get('meta')
    if isinstance(explicit_key,str) and _registry.fullmatch(explicit_key):
        registry=explicit_key.casefold()
        if match and match[1].casefold()!=registry:
            diagnostics[prefix+'_registry_mismatch']+=1;return
    elif match:
        registry=match[1].casefold()
    else:
        diagnostics[prefix+'_invalid_raw']+=1;return
    if explicit_meta is not None and (type(explicit_meta) is not int or not 0<=explicit_meta<=2147483647):
        diagnostics[prefix+'_invalid_meta']+=1;return
    meta=explicit_meta if explicit_meta is not None else int(match[2] or 0) if match else 0
    if match and explicit_meta is not None and int(match[2] or 0)!=explicit_meta:
        diagnostics[prefix+'_meta_mismatch']+=1;return
    source=candidate.get('source')
    if source not in ('primary','zip'):
        diagnostics[prefix+'_invalid_source']+=1;return
    if not raw_key:
        diagnostics[prefix+'_explicit_key_recovered']+=1
    exact=bool(not legacy and prefix!='bundled_atlas' and source=='primary' and verified_quality and match and
               not match[3] and type(explicit_meta) is int)
    if source=='primary' and match and match[3]:
        diagnostics[prefix+'_primary_nbt_display']+=1
    normalized.update(_backend=prefix if prefix in {'primary_atlas','bundled_atlas'} else 'legacy' if legacy else 'v2',_exact=exact and prefix!='bundled_atlas',_revision=revision,
                      _registry=registry,_meta=meta,_raw_key=raw_key)
    bucket=primary if exact else fallback
    # Retain registry-only sources separately from exact raw identity so a
    # legacy raw-less manifest cannot displace a real mapped raw candidate.
    key=(registry,meta,raw_key,source)
    old=bucket.get(key)
    size=normalized.get('size')
    normalized['size']=size if type(size) is int and size>0 else 32
    if old is None or normalized['size']<old['size']:
        bucket[key]=normalized


class DisplayCandidates:
    """Precompute top candidates by raw/registry-meta/registry, O(N) space.

    Match order follows AtlasLookup. Unknown quality is usable display art
    but never exact identity; bad/placeholder quality was filtered upstream.
    Keep at most one candidate per source backend per match level to allow
    a bounded fallback when an atlas page is unavailable.
    """
    def __init__(self,*maps):
        self.by_raw={}
        self.by_meta={}
        self.by_registry={}
        self._selected={}
        for candidates in maps:
            for candidate in candidates.values():
                for index,key in (
                    (self.by_raw,candidate['_raw_key']),
                    (self.by_meta,(candidate['_registry'],candidate['_meta'])),
                    (self.by_registry,candidate['_registry'])):
                    if key is None:continue
                    bucket=index.setdefault(key,{})
                    source=(candidate['_backend'],candidate['source'])
                    prior=bucket.get(source)
                    if prior is None or (self._rank(candidate), index is self.by_registry and candidate['_meta']==0) > (self._rank(prior), index is self.by_registry and prior['_meta']==0):
                        bucket[source]=candidate

    @staticmethod
    def _rank(candidate):
        return (candidate['source']=='primary',candidate['size']==32,
                '' if candidate['_backend']=='bundled_atlas' else candidate['_revision'],candidate['_backend']=='v2')

    def match(self,raw,registry,meta,eligible):
        raw_key=_candidate_key(raw)
        found={}
        for rank,group in ((3,self.by_raw.get(raw_key,{})),
                           (2,self.by_meta.get((registry,meta),{})),
                           (1,self.by_registry.get(registry,{}))):
            for candidate in group.values():
                unique=(candidate['_backend'],candidate['page'],candidate.get('_palette_index') if candidate['_backend']=='bundled_atlas' else _rect(candidate))
                if unique in found:continue
                exact=bool(rank==3 and eligible and candidate['_exact'])
                binding=('primary_exact' if exact else
                         'bundled_display_fallback' if candidate['_backend']=='bundled_atlas' else
                         'legacy_display_fallback' if candidate['_backend']=='legacy' else
                         'display_raw_fallback' if rank==3 else
                         'display_same_meta_fallback' if rank==2 else 'display_registry_fallback')
                # Reuse selected records across thousands of NBT variants
                # sharing displayed art; avoid copying sprite descriptors per item.
                selection=(id(candidate),exact,binding)
                selected=self._selected.get(selection)
                if selected is None:
                    selected={**candidate,'_exact':exact,'_binding':binding}
                    self._selected[selection]=selected
                found[unique]=(rank,selected)
        # ResourceCatalogPage registers primary and V2; legacy direct ZIP
        # art is useful only when the UI-visible primary/V2 sources fail.
        ranked=sorted(found.values(),key=lambda row:(row[1]['_backend']!='legacy',row[0],self._rank(row[1])),reverse=True)
        return [candidate for _,candidate in ranked[:4]]


def _index_candidates(service, revision, diagnostics):
    if not service or not revision:
        diagnostics['v2_no_active_revision']+=1
        return {}, {}, False
    try:
        index=service.store.read_json(revision,'index.json')
        if not isinstance(index,dict) or index.get('revision') not in (None,revision):
            diagnostics['v2_index_unavailable']+=1
            return {},{},True
        primary,fallback={},{}
        pages=index.get('pages') or []
        by_name={page.get('name'):page for page in pages if isinstance(page,dict) and isinstance(page.get('name'),str)}
        diagnostics['v2_pages']=len(by_name)
        candidates=index.get('candidates')
        if not isinstance(candidates,list) or len(candidates)>_MAX_ENTRIES*4:
            diagnostics['v2_invalid_index_shape']+=1
            return {},{},True
        for candidate in candidates:
            page=by_name.get(candidate.get('page')) if isinstance(candidate,dict) else None
            _candidate_add(candidate,primary,fallback,diagnostics,'v2',revision,page)
        diagnostics['v2_primary_mappings']=len(primary)
        diagnostics['v2_fallback_mappings']=len(fallback)
        return primary,fallback,False
    except (OSError,ValueError,TypeError,AttributeError):
        diagnostics['v2_index_unavailable']+=1
        return {},{},True


def _legacy_candidates(context, entries, diagnostics):
    service=_legacy_service(context)
    if service is None:
        diagnostics['legacy_no_service']+=1
        return {},False
    try:
        root=getattr(service,'atlases_dir',None)
        manifest_exists=False
        if root is not None:
            path=Path(root)/'mod-icons-atlas.json'
            manifest_exists=path.is_file()
            if manifest_exists and path.stat().st_size>_MAX_MANIFEST_BYTES:
                diagnostics['legacy_manifest_oversize']+=1
                return {},True
        manifest=service.read_manifest()
        if not isinstance(manifest,dict):
            diagnostics['legacy_manifest_invalid' if manifest_exists else 'legacy_manifest_absent']+=1
            return {},manifest_exists
        revision=str(manifest.get('revision') or 'legacy-display')
        pages={}
        for page in manifest.get('atlases') or []:
            if not isinstance(page,dict):continue
            filename=page.get('file')
            if not isinstance(filename,str) or not _safe_page.fullmatch(filename) or not filename.startswith('mod-icons-'):
                diagnostics['legacy_invalid_page']+=1;continue
            pages[filename]={**page,'name':filename,'url':str(page.get('image_url') or '')}
        diagnostics['legacy_pages']=len(pages)
        # Match the same catalogue/name mapping used to create the V2 ZIP
        # registry. No source ZIP scanning or network calls, only current manifest.
        candidates,stats=AtlasRegistry(context.item_catalog_service).map_zip_icons(manifest,revision,pages)
        diagnostics['legacy_icons']=stats['zipIcons']
        diagnostics['legacy_mapped_candidates']=stats['mappedCandidates']
        if len(candidates)>_MAX_ENTRIES*4:
            diagnostics['legacy_candidates_oversize']+=1
            return {},True
        fallback={}
        for candidate in candidates:
            _candidate_add(candidate,{},fallback,diagnostics,'legacy',revision,pages.get(candidate.get('page')),legacy=True)
        diagnostics['legacy_fallback_mappings']=len(fallback)
        return fallback,False
    except (OSError,ValueError,TypeError,AttributeError,KeyError):
        diagnostics['legacy_manifest_invalid']+=1
        return {},True



_BUNDLED_PALETTES=Path(__file__).resolve().parents[1]/'assets'/'bundled_icon_palettes.json.gz.b64'


def _bundled_atlas_marker(context):
    try:
        stat=_BUNDLED_PALETTES.stat()
        return (stat.st_size,stat.st_mtime_ns)
    except OSError:return None


def _bundled_candidates(diagnostics):
    """Read palettes measured from the exact committed frontend fallback PNG."""
    try:
        if _BUNDLED_PALETTES.stat().st_size>2*1024*1024:
            diagnostics['bundled_atlas_oversize']+=1;return {},{},True
        compressed=base64.b64decode(_BUNDLED_PALETTES.read_bytes().strip(),validate=True)
        decoder=zlib.decompressobj(16+zlib.MAX_WBITS)
        payload=decoder.decompress(compressed,8*1024*1024+1)
        if len(payload)>8*1024*1024 or not decoder.eof or decoder.unconsumed_tail:
            raise ValueError('bundled palette index exceeds bounds')
        data=json.loads(payload)
        entries,palettes,revision=data['entries'],data['palettes'],data['revision']
        if data['schema'] not in (1,2,3) or not isinstance(entries,dict) or len(entries)>_MAX_ENTRIES or not isinstance(palettes,list) or len(palettes)>_MAX_ENTRIES:
            raise ValueError('unsupported bundled palette index')
        observed=[]
        for row in palettes:
            palette,other,silhouette,aspect,step=row[:5]
            if len(row)!=(6 if data['schema'] in (2,3) else 5):raise ValueError('invalid palette row')
            observation={'palette':[{'color':color,'shade':shade,'hex':rgb,'share':share/1000}
                                         for color,shade,rgb,share in palette],
                             'other_share':other/1000,'silhouette':silhouette,'aspect_ratio':aspect,'sample_step':step}
            if data['schema'] in (2,3):
                faces=unpack_face_observation(row[5])
                if faces:observation['visible_planes']=faces
            observed.append(observation)
        fallback={}
        for raw,(registry,meta,index) in entries.items():
            if type(index) is not int or not 0<=index<len(observed):raise ValueError('invalid palette index')
            candidate={'raw':raw,'key':registry,'meta':meta,'source':'primary','size':32,
                       'page':'itempanel-atlas.png','revision':revision,
                       '_palette_index':index,'_observation':observed[index]}
            _candidate_add(candidate,{},fallback,diagnostics,'bundled_atlas',revision)
        diagnostics['bundled_atlas_fallback_mappings']=len(fallback)
        diagnostics['bundled_atlas_unique_palettes']=len(observed)
        return {},fallback,False
    except (OSError,ValueError,TypeError,KeyError,IndexError,zlib.error):
        diagnostics['bundled_atlas_manifest_invalid']+=1
        return {},{},True


def _primary_atlas_candidates(context, diagnostics):
    """Mirror getItemPanelAtlas: current server primary, otherwise bundled.

    Bundled artwork is shared static display fallback, not a verified
    observation of a current server's exact variant. This reproduces the
    visible frontend fallback without any external request.
    """
    catalog=getattr(context,'itempanel_icon_catalog',None)
    manifest=None
    try:
        if catalog is not None:manifest=catalog.get_atlas_manifest()
    except (OSError,ValueError,TypeError,AttributeError):
        diagnostics['primary_atlas_manifest_unavailable']+=1
    backend='primary_atlas'
    if not isinstance(manifest,dict) or not manifest.get('entries'):
        return _bundled_candidates(diagnostics)
    if not isinstance(manifest,dict) or not isinstance(manifest.get('entries'),dict) or len(manifest['entries'])>_MAX_ENTRIES*4:
        diagnostics[backend+'_manifest_invalid']+=1;return {},{},True
    revision=str(manifest.get('revision') or '')
    if not revision:
        revision=backend+'-unversioned'
    page={'tileSize':manifest.get('tile_size'),'coordinateSpace':manifest.get('coordinate_space','pixel'),
          'atlasWidth':manifest.get('atlas_width'),'atlasHeight':manifest.get('atlas_height'),
          'padding':manifest.get('padding'),'spacing':manifest.get('spacing')}
    primary,fallback={},{}
    for raw,entry in manifest['entries'].items():
        if not isinstance(entry,dict):
            diagnostics[backend+'_invalid_record']+=1;continue
        candidate={**entry,'raw':raw,'key':entry.get('item_key'),'meta':entry.get('meta'),
                   'quality':entry.get('quality'),'source':'zip' if entry.get('source')=='zip' else 'primary',
                   'page':'itempanel-atlas.png','revision':revision,
                   'size':256 if isinstance(page['tileSize'],int) and page['tileSize']>=128 else 32,
                   'coordinateSpace':entry.get('coordinate_space') or page['coordinateSpace']}
        _candidate_add(candidate,primary,fallback,diagnostics,backend,revision,page)
    diagnostics[backend+'_primary_mappings']=len(primary)
    diagnostics[backend+'_fallback_mappings']=len(fallback)
    return primary,fallback,False
