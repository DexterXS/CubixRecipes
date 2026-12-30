"""One derived, immutable sprite atlas per verified archive (never on every request)."""
from __future__ import annotations

import collections
import json
import re
import shutil
import sqlite3
import tempfile
import threading
import time
import zipfile
from pathlib import Path

from PIL import Image

DERIVED_DIR = 'normalized-v2'
DERIVED_ICON = re.compile(r'^icons/nei3d-v2-[0-9]{4}\.png$')
_FLAT = {'sprite', 'inventory_sprite', 'cutout_panel'}
_LOCK = threading.RLock()
_TILE = 48
_PAGE = 1536
_PER_ROW = _PAGE // _TILE
_PER_PAGE = _PER_ROW ** 2


def _image(archive, path):
    with archive.open(path) as stream, Image.open(stream) as source:
        if source.width > 8192 or source.height > 8192:
            raise ValueError('Image too large')
        return source.convert('RGBA')


def _fit(image):
    bounds = image.getchannel('A').getbbox()
    if bounds is None:
        return None
    crop = image.crop(bounds)
    ratio = 42 / max(crop.size)
    shape = tuple(max(1, round(d * ratio)) for d in crop.size)
    # Minecraft's pixel art must remain sharp; never distort aspect ratio.
    return crop.resize(shape, Image.Resampling.NEAREST)


def normalized_index(path: Path, raw_index: dict) -> dict:
    """Use front-facing extracted textures for verified flat items; fit every
    other verified render tightly into its cell. Build and save exactly once.
    Failed or invalid individual sources retain the original checked icon.
    """
    target = path / DERIVED_DIR
    manifest = target / 'index.json'
    with _LOCK:
        if manifest.is_file():
            value = json.loads(manifest.read_text(encoding='utf-8'))
            if value.get('version') == raw_index['version']:
                return value
        # Interrupted builds may leave a temporary directory after process exit.
        # Clean only our own version-scoped stale working directories.
        for stale in path.glob('.normalized-*'):
            if stale.is_dir() and not stale.is_symlink() and stale.resolve().parent == path.resolve() and time.time()-stale.stat().st_mtime>3600:
                shutil.rmtree(stale)
        if shutil.disk_usage(path).free < 128 * 1024 * 1024:
            return raw_index
        conn = sqlite3.connect(path / 'index.sqlite')
        try:
            flat = {}
            for i, payload in conn.execute('SELECT DISTINCT assets.idx, assets.payload FROM assets JOIN items ON items.asset=assets.idx WHERE items.structure=0'):
                value = json.loads(payload)
                texture = value.get('texture')
                if value.get('kind') in _FLAT and isinstance(texture, str) and texture.startswith('textures/'):
                    flat[i] = texture
        finally:
            conn.close()
        groups = collections.defaultdict(lambda: collections.defaultdict(list))
        for entry in raw_index['rows']:
            _, _, page, x, y, tile, asset = entry
            if asset in flat:
                groups[flat[asset]][None].append(entry)
            else:
                groups[raw_index['pages'][page][0]][(x,y,tile)].append(entry)
        pages, rows, unmatched = [], [], []
        sheet = None
        packed = 0
        with tempfile.TemporaryDirectory(prefix='.normalized-', dir=path) as temp:
            temp = Path(temp)
            def flush():
                nonlocal sheet
                if sheet is None:
                    return
                filename = f'nei3d-v2-{len(pages):04d}.png'
                sheet.save(temp / filename, compress_level=3)
                pages.append(['icons/'+filename,_PAGE,_PAGE])
                sheet.close();sheet=None
            with zipfile.ZipFile(path/'bundle.zip') as archive:
                for filename, tiles in groups.items():
                    try:
                        source = _image(archive, filename)
                    except (KeyError, OSError, ValueError, Image.DecompressionBombError):
                        unmatched.extend(row for entries in tiles.values() for row in entries)
                        continue
                    try:
                        for rect, entries in tiles.items():
                            try:
                                if rect is None:
                                    if max(source.size) > 4 * min(source.size):
                                        raise ValueError('Animation strip')
                                    candidate = source
                                else:
                                    x,y,n = rect
                                    candidate = source.crop((x,y,x+n,y+n))
                                sprite = _fit(candidate)
                            except (OSError,ValueError):
                                sprite = None
                            if sprite is None:
                                unmatched.extend(entries);continue
                            if packed % _PER_PAGE == 0:
                                flush();sheet=Image.new('RGBA',(_PAGE,_PAGE))
                            pos = packed % _PER_PAGE
                            x,y = (pos % _PER_ROW)*_TILE, (pos // _PER_ROW)*_TILE
                            sheet.paste(sprite,(x+(_TILE-sprite.width)//2,y+(_TILE-sprite.height)//2))
                            sprite.close()
                            for raw,key,_,_,_,_,asset in entries:
                                rows.append([raw,key,len(pages),x,y,_TILE,asset])
                            packed += 1
                    finally:
                        source.close()
            flush()
            if not rows:
                return raw_index
            old_pages = {}
            for raw,key,page,x,y,tile,asset in unmatched:
                if page not in old_pages:
                    old_pages[page] = len(pages);pages.append(raw_index['pages'][page])
                rows.append([raw,key,old_pages[page],x,y,tile,asset])
            rows.sort(key=lambda row:row[1])
            value = {'version':raw_index['version'],'pages':pages,'rows':rows}
            (temp/'index.json').write_text(json.dumps(value,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
            # Directory is new and version-local. Publish only completed pages.
            if target.exists():
                return json.loads(manifest.read_text(encoding='utf-8')) if manifest.is_file() else raw_index
            temp.rename(target)
            return value
