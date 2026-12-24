"""Small, lazy observations of exact NEI sprite pixels; never item rarity or 3D geometry."""
from __future__ import annotations

import colorsys
import struct
import threading
import zlib
from collections import OrderedDict
from pathlib import Path

from app.indexer.itempanel_icon_catalog import GOOD_ICON
from app.services.resource_icon_faces import observe_visible_planes, observe_upper_lower_regions

_MAX_BYTES = 512 * 1024
_MAX_SIDE = 256
_cache: OrderedDict[tuple, dict | None] = OrderedDict()
_lock = threading.RLock()


def _bounded_png(data: bytes) -> bool:
    # Validate file and decompressed scanline bounds before using the existing
    # texture decoder. This also keeps icon analysis from allocating on bombs.
    if len(data) > _MAX_BYTES or len(data) < 33 or not data.startswith(b'\x89PNG\r\n\x1a\n'):
        return False
    try:
        if data[12:16] != b'IHDR' or struct.unpack_from('>I', data, 8)[0] != 13:
            return False
        w, h, depth, typ, compression, filtering, interlace = struct.unpack_from('>IIBBBBB', data, 16)
        if not (0 < w <= _MAX_SIDE and 0 < h <= _MAX_SIDE and depth == 8 and typ in (0, 2, 3, 6) and compression == filtering == interlace == 0):
            return False
        bound = h * (1 + w * {0: 1, 2: 3, 3: 1, 6: 4}[typ])
        pos, payload = 8, bytearray()
        while pos + 12 <= len(data):
            n = struct.unpack_from('>I', data, pos)[0]
            end = pos + 12 + n
            if end > len(data):
                return False
            name = data[pos+4:pos+8]
            if name == b'IDAT':
                payload.extend(data[pos+8:pos+8+n])
            pos = end
            if name == b'IEND':
                break
        decoder = zlib.decompressobj()
        raw = decoder.decompress(payload, bound + 1)
        return len(raw) == bound and decoder.eof and not decoder.unconsumed_tail
    except (ValueError, KeyError, struct.error, zlib.error, OverflowError):
        return False


def _family_and_shade(r: int, g: int, b: int) -> tuple[str,str]:
    h, s, v = colorsys.rgb_to_hsv(r/255, g/255, b/255)
    h *= 360
    if v < .12:
        return 'black','black'
    if s < .16:
        color='white' if v > .80 else 'gray'
    elif h < 16 or h >= 344:
        color='red'
    elif h < 40:
        color='orange' if v >= .60 else 'brown'
    elif h < 68:
        color='yellow' if v >= .55 else 'brown'
    elif h < 165:
        color='green'
    elif h < 200:
        color='cyan'
    elif h < 252:
        color='blue'
    elif h < 300:
        color='purple'
    else:
        color='pink'
    if color=='white':
        shade=color
    elif v < .46:
        shade='dark_'+color
    elif (v >= .72 and s <= .55) or (color=='gray' and v>=.65):
        shade='light_'+color
    else:
        shade=color
    return color,shade


def color_family(r: int, g: int, b: int) -> str:
    return _family_and_shade(r,g,b)[0]


def summarize_pixels(width: int, height: int, rows: list[bytes], *, visible_planes=True) -> dict | None:
    bins: dict[tuple[str,str], list[float]] = {}
    total = 0.0
    min_x, min_y, max_x, max_y = width, height, -1, -1
    for y, row in enumerate(rows):
        for x in range(width):
            r, g, b, a = row[4*x:4*x+4]
            if a < 128:
                continue
            weight = a/255
            total += weight
            min_x, max_x, min_y, max_y = min(min_x, x), max(max_x, x), min(min_y, y), max(max_y, y)
            acc = bins.setdefault(_family_and_shade(r,g,b), [0.,0.,0.,0.])
            for i, val in enumerate((r,g,b)):
                acc[i] += val*weight
            acc[3] += weight
    if total < 3 or max_x < min_x or max_y < min_y:
        return None
    palette = []
    remaining=0.0
    for (name, shade), acc in sorted(bins.items(), key=lambda kv: (-kv[1][3],kv[0])):
        share=acc[3]/total
        if (share < .035 and palette) or len(palette)>=6:
            remaining+=share
            continue
        rgb=[round(acc[i]/acc[3]) for i in range(3)]
        palette.append({'color':name,'shade':shade,'hex':'#'+''.join(f'{v:02x}' for v in rgb),'share':round(share,3)})
    w,h=max_x-min_x+1,max_y-min_y+1
    silhouette='wide' if w/h>1.35 else 'tall' if h/w>1.35 else 'balanced'
    result = {'palette':palette,'other_share':round(remaining,3),'silhouette':silhouette,'aspect_ratio':round(w/h,2),'source':'nei_icon_exact','scope':'2D icon pixels; not physical item geometry or material'}
    if visible_planes:
        palette_summary=lambda a,b,c:summarize_pixels(a,b,c,visible_planes=False)
        faces=observe_visible_planes(width,height,rows,palette_summary)
        if not faces or faces['confidence']!='approximate_medium':
            faces=observe_upper_lower_regions(width,height,rows,palette_summary) or faces
        if faces:
            result['visible_planes']=faces
    return result


def read_icon_semantics(context, entry) -> dict | None:
    # Never substitute a different meta or NBT variant, even if render fallback
    # is acceptable for display. Only analyze a known exact base sprite.
    if getattr(entry,'has_nbt',False) or getattr(entry,'nbt_raw',None):
        return None
    catalog=getattr(context,'itempanel_icon_catalog',None)
    if catalog is None:
        return None
    exact=catalog.entries_by_key.get((entry.canonical_key.lower(),entry.meta))
    fallback=False
    if exact is None and entry.meta==0:
        exact=catalog.entries_by_key.get((entry.canonical_key.lower(),None))
        fallback=exact is not None
    if exact is None:
        return None
    try:
        root=Path(catalog.icons_dir).resolve()
        path=(root/exact.icon_file).resolve()
        if not path.is_relative_to(root) or not path.is_file():
            return None
        stat=path.stat()
        if stat.st_size>_MAX_BYTES:
            return None
        key=(str(path),stat.st_size,stat.st_mtime_ns)
        with _lock:
            if key in _cache:
                _cache.move_to_end(key)
                cached=_cache[key]
                return ({**cached,'source':'nei_icon_fallback','scope':'2D unqualified display art; exact meta not verified'} if fallback and cached else cached)
        data=path.read_bytes()
        result=None
        if _bounded_png(data) and catalog.inspect_png_bytes(data)==GOOD_ICON:
            width,height,rows=catalog.read_png_rgba_bytes(data)
            result=summarize_pixels(width,height,rows)
        with _lock:
            _cache[key]=result
            while len(_cache)>2048:
                _cache.popitem(last=False)
        return ({**result,'source':'nei_icon_fallback','scope':'2D unqualified display art; exact meta not verified'} if fallback and result else result)
    except (OSError,ValueError,TypeError,IndexError,struct.error,zlib.error):
        return None
