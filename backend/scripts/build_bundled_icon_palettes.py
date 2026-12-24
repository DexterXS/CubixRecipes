"""Generate compact measured palettes from frontend's committed fallback atlas.

Run from repository root: PYTHONPATH=backend python backend/scripts/build_bundled_icon_palettes.py
The output ships with Railway's backend-only build; it contains no image bytes.
"""
import base64
import gzip
import hashlib
import json
from pathlib import Path

from app.services.resource_icon_enrichment import _decode_page, _observe_rect
from app.services.resource_icon_faces import pack_face_observation

ROOT = Path(__file__).resolve().parents[2]
manifest_path = ROOT/'frontend/public/itempanel-atlas.json'
png_path = ROOT/'frontend/public/itempanel-atlas.png'
output_path = ROOT/'backend/app/assets/bundled_icon_palettes.json.gz.b64'


def is_missing_texture(page, rect):
    """Match the existing magenta/black missing-texture checker; dark
    legitimate art is not rejected merely for having few colors."""
    pw,_,pixels=page
    x,y,w,h=rect
    stride=1+pw*4
    visible,magenta,dark=0,0,0
    colors=set()
    for row in range(y,y+h):
        data=pixels[row*stride+1+x*4:row*stride+1+(x+w)*4]
        for offset in range(0,len(data),4):
            r,g,b,a=data[offset:offset+4]
            if a<128:continue
            visible+=1
            if len(colors)<=4:colors.add((r,g,b))
            if r>180 and b>180 and g<80:magenta+=1
            if r<40 and g<40 and b<40:dark+=1
    return visible>0 and len(colors)<=4 and magenta>=visible*.2 and dark>=visible*.2


def main():
    manifest_bytes=manifest_path.read_bytes()
    png_bytes=png_path.read_bytes()
    manifest=json.loads(manifest_bytes)
    page=_decode_page(png_bytes)
    if page is None:
        raise RuntimeError('Invalid bundled PNG; no palette index written')
    entries, palettes={},[]
    rect_indexes={}
    for raw,entry in manifest['entries'].items():
        rect=tuple(entry[k] for k in ('x','y','w','h'))
        if rect not in rect_indexes:
            result=None if is_missing_texture(page,rect) else _observe_rect(page,rect)
            if result is None:
                rect_indexes[rect]=None
            else:
                index=len(palettes); rect_indexes[rect]=index
                palette=[[p['color'],p['shade'],p['hex'],round(p['share']*1000)] for p in result['palette']]
                palettes.append([palette, round(result['other_share']*1000), result['silhouette'],
                                 result['aspect_ratio'],result['sample_step'],pack_face_observation(result.get('visible_planes'))])
        index=rect_indexes[rect]
        if index is not None:
            entries[raw]=[entry['item_key'],entry.get('meta'),index]
    value={'schema':2,'revision':'bundled-'+hashlib.sha256(manifest_bytes+png_bytes).hexdigest(),
           'manifest_sha256':hashlib.sha256(manifest_bytes).hexdigest(),'png_sha256':hashlib.sha256(png_bytes).hexdigest(),
           'entries':entries,'palettes':palettes}
    payload=json.dumps(value,separators=(',',':'),ensure_ascii=False).encode('utf-8')
    output_path.write_bytes(base64.b64encode(gzip.compress(payload,compresslevel=9,mtime=0))+b'\n')
    print(f'{len(entries)} entries, {len(palettes)} unique measured sprites, {output_path.stat().st_size} bytes')
    for raw in ('<advancedsolarpanel:blockadvsolarpanel:1>','<cubix_crypto:mining_rig_4_core>'):
        print(raw,palettes[entries[raw][2]])


if __name__=='__main__':main()
