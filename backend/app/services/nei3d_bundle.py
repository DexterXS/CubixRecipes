"""Private, server-scoped experimental NEI 3D catalogue. Never replaces the active legacy index."""
from __future__ import annotations

import collections
import csv
import atexit
import hashlib
import gzip
import io
import json
import os
import re
import shutil
import sqlite3
import stat
import struct
import threading
import time
import uuid
import zipfile
from pathlib import Path, PurePosixPath

from app.items.itempanel_merge import extract_tag_snbt
from app.items.item_catalog import build_item_raw
from app.services.nei3d_icon_normalize import DERIVED_DIR, DERIVED_ICON, normalized_index
from app.services.nei3d_release_guard import release_write_guard

CHUNK_BYTES = 4 * 1024 * 1024
MAX_BUNDLE = 384 * 1024 * 1024
MAX_UNPACKED = 1536 * 1024 * 1024
MAX_MEMBERS = 150_000
MAX_MEMBER = 128 * 1024 * 1024
HEX24 = re.compile(r'^[a-f0-9]{24}$')
HEX32 = re.compile(r'^[a-f0-9]{32}$')
HEX64 = re.compile(r'^[a-f0-9]{64}$')
RESOURCE_PREFIXES = ('models/', 'textures/', 'icons/')
_REQUIRED = {'manifest.json','catalog.json','items.jsonl','itempanel.csv','itempanel.json'}
_LOCK = threading.RLock()
_WORKERS: set[str] = set()
_VERSION_READERS: collections.Counter[str] = collections.Counter()
_ZIPS: collections.OrderedDict[str, zipfile.ZipFile] = collections.OrderedDict()


def close_zip_cache():
    with _LOCK:
        for z in _ZIPS.values():
            z.close()
        _ZIPS.clear()


atexit.register(close_zip_cache)


def safe_member(path: str) -> bool:
    return bool(path and len(path) <= 500 and not path.startswith('/') and '\\' not in path
                and all(part not in ('', '.', '..') for part in path.split('/'))
                and all(ord(c) >= 32 for c in path) and ':' not in path)


def _json_atomic(path: Path, value: dict) -> None:
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    # Windows readers may briefly hold the old state file open while polling.
    for attempt in range(6):
        try:
            os.replace(tmp, path)
            break
        except PermissionError:
            if attempt==5:raise
            time.sleep(.025*(attempt+1))


def _read(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        raise KeyError('Not found') from None


class JsonStream:
    """Parse top-level JSON arrays item by item, not the 50MB catalog as one Python object."""

    def __init__(self, stream):
        self.stream, self.buffer, self.pos, self.eof = stream, '', 0, False
        self.decoder = json.JSONDecoder()

    def fill(self):
        if self.pos:
            self.buffer = self.buffer[self.pos:]
            self.pos = 0
        data = self.stream.read(64 * 1024)
        if not data:
            self.eof = True
        self.buffer += data
        if len(self.buffer) > 16 * 1024 * 1024:
            raise ValueError('JSON value is too large')

    def peek(self):
        while True:
            while self.pos < len(self.buffer) and self.buffer[self.pos].isspace():
                self.pos += 1
            if self.pos < len(self.buffer):
                return self.buffer[self.pos]
            if self.eof:
                return ''
            self.fill()

    def take(self, expected):
        if self.peek() != expected:
            raise ValueError('Invalid catalog JSON')
        self.pos += 1

    def value(self):
        self.peek()
        while True:
            try:
                value, end = self.decoder.raw_decode(self.buffer, self.pos)
                # A scalar at a chunk boundary may still have more digits.
                if end == len(self.buffer) and not self.eof:
                    self.fill()
                    continue
                self.pos = end
                return value
            except json.JSONDecodeError:
                if self.eof:
                    raise ValueError('Invalid catalog JSON') from None
                self.fill()

    def arrays(self, targets):
        self.take('{')
        seen = set()
        while self.peek() != '}':
            key = self.value()
            if key in seen:
                raise ValueError('Duplicate catalog member')
            seen.add(key)
            self.take(':')
            if key in targets:
                self.take('[')
                idx = 0
                while self.peek() != ']':
                    yield key, idx, self.value()
                    idx += 1
                    if self.peek() != ']':
                        self.take(',')
                self.take(']')
            else:
                self.value()
            if self.peek() != '}':
                self.take(',')
        self.take('}')
        if self.peek() or not targets.issubset(seen):
            raise ValueError('Incomplete catalog JSON')


def validate_inventory(zf: zipfile.ZipFile):
    infos = zf.infolist()
    names = {i.filename for i in infos}
    if (len(infos) > MAX_MEMBERS or len(names) != len(infos)
            or not _REQUIRED.issubset(names) or sum(i.file_size for i in infos) > MAX_UNPACKED):
        raise ValueError('Invalid ZIP inventory or size')
    for i in infos:
        if (not safe_member(i.filename) or i.is_dir() or stat.S_ISLNK(i.external_attr >> 16)
                or i.file_size > MAX_MEMBER or (i.filename.startswith(RESOURCE_PREFIXES) and i.file_size > 32*1024*1024) or i.flag_bits & 1):
            raise ValueError('Invalid ZIP member')
    manifest = json.loads(zf.read('manifest.json'))
    files = manifest.get('files')
    if (manifest.get('schema') != 'cubixrecipe.nei.bundle' or manifest.get('schema_version') != 1
            or not isinstance(files, dict) or set(files) | {'manifest.json'} != names):
        raise ValueError('Unsupported bundle format or missing manifest entries')
    for info in infos:
        if info.filename == 'manifest.json':
            continue
        entry = files.get(info.filename)
        if not isinstance(entry, dict) or entry.get('size') != info.file_size or not HEX64.fullmatch(str(entry.get('sha256',''))):
            raise ValueError('Invalid manifest entry')
    return manifest


def _model_refs(value):
    if isinstance(value, str) and value.startswith(RESOURCE_PREFIXES):
        yield value
    elif isinstance(value, dict):
        for v in value.values():
            yield from _model_refs(v)
    elif isinstance(value, list):
        for v in value:
            yield from _model_refs(v)


def _verify_icon(icon, files):
    if icon is None:
        return
    if not (isinstance(icon, list) and len(icon) == 4 and isinstance(icon[0], str)
            and icon[0].startswith('icons/') and icon[0] in files
            and all(type(x) is int and x >= 0 for x in icon[1:]) and 0 < icon[3] <= 512):
        raise ValueError('Invalid icon reference')


def build_index(zf, manifest, db_path, progress):
    files = manifest['files']
    db = sqlite3.connect(db_path)
    try:
        db.executescript('''
          PRAGMA journal_mode=DELETE;
          CREATE TABLE assets(idx INTEGER PRIMARY KEY,payload TEXT NOT NULL);
          CREATE TABLE items(key INTEGER PRIMARY KEY,id TEXT,name TEXT,meta INTEGER,numeric INTEGER,
            snbt TEXT,variant_key TEXT,asset INTEGER,icon TEXT,model_kind TEXT,search TEXT,structure INTEGER NOT NULL);
          CREATE INDEX items_structure ON items(structure,key);
          CREATE TABLE resources(path TEXT PRIMARY KEY,hash TEXT NOT NULL);
        ''')
        assets_count = 0
        for key, idx, value in JsonStream(io.TextIOWrapper(zf.open('catalog.json'),encoding='utf-8')).arrays({'rows','assets'}):
            if not isinstance(value, dict):
                raise ValueError('Invalid catalogue row')
            if key == 'assets':
                if any(ref not in files for ref in _model_refs(value)):
                    raise ValueError('Missing model resource')
                db.execute('INSERT INTO assets VALUES(?,?)',(idx,json.dumps(value,ensure_ascii=False,separators=(',',':'))))
                assets_count += 1
            elif value.get('category') == 'structure':
                icon = value.get('preview_icon') or value.get('icon')
                _verify_icon(icon,files)
                db.execute('INSERT INTO items VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',(
                    -idx-1,value.get('id'),str(value.get('name','')),value.get('meta'),None,None,
                    value.get('variant_hash'),value.get('asset'),json.dumps(icon),
                    None, (str(value.get('name',''))+' '+str(value.get('id',''))+' '+str(value.get('mod',''))).casefold(),1))
        count=0
        with zf.open('items.jsonl') as stream, io.TextIOWrapper(zf.open('itempanel.csv'),encoding='utf-8-sig',newline='') as csv_source, io.TextIOWrapper(zf.open('itempanel.json'),encoding='utf-8-sig') as snbt_source:
            csv_rows=csv.DictReader(csv_source)
            if not {'Item Name','Item ID','Item meta','Has NBT','Display Name'}.issubset(csv_rows.fieldnames or []):raise ValueError('Invalid native CSV header')
            snbts=(line.strip() for line in snbt_source if line.strip())
            for raw in stream:
                if len(raw)>2*1024*1024:raise ValueError('Oversized item record')
                r=json.loads(raw)
                if not isinstance(r,dict) or not isinstance(r.get('id'),str) or not isinstance(r.get('name'),str):
                    raise ValueError('Invalid native item')
                native=next(csv_rows,None);snbt=next(snbts,None)
                if native is None or snbt is None:raise ValueError('Native itempanel row mismatch')
                if (r['id']!=native['Item Name'] or r['name']!=native['Display Name']
                    or r.get('numeric')!=int(native['Item ID']) or r.get('meta')!=int(native['Item meta'])
                    or r.get('has_nbt')!=(native['Has NBT'].lower()=='true') or r.get('snbt','').strip()!=snbt):
                    raise ValueError('Native itempanel identity differs from normalized row')
                count+=1
                if count>250_000 or r.get('ordinal')!=count:raise ValueError('Invalid item ordinal')
                icon=r.get('icon');_verify_icon(icon,files)
                asset=r.get('asset')
                if asset is not None and (type(asset) is not int or not 0<=asset<assets_count):raise ValueError('Bad asset reference')
                db.execute('INSERT INTO items VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',(
                    count,r['id'],r['name'],r.get('meta'),r.get('numeric'),r.get('snbt'),r.get('variant_key'),
                    asset,json.dumps(icon),r.get('model_kind'),(r['name']+' '+r['id']+' '+str(r.get('meta',''))).casefold(),0))
            if next(csv_rows,None) is not None or next(snbts,None) is not None:raise ValueError('Native itempanel contains extra rows')
        if count!=manifest.get('native_rows') or count==0:raise ValueError('Incomplete native itempanel')
        if db.execute('SELECT 1 FROM items WHERE asset IS NOT NULL AND (asset<0 OR asset>=?) LIMIT 1',(assets_count,)).fetchone():
            raise ValueError('Invalid structure asset reference')
        for path,entry in files.items():
            if path.startswith(RESOURCE_PREFIXES):
                db.execute('INSERT INTO resources VALUES(?,?)',(path,entry['sha256']))
        db.commit()
        return {'items':count,'assets':assets_count,'structures':db.execute('SELECT count(*) FROM items WHERE structure=1').fetchone()[0],
                'with_model':db.execute('SELECT count(*) FROM items WHERE structure=0 AND asset IS NOT NULL').fetchone()[0]}
    finally:
        db.close()


class Nei3DBundleStore:
    def __init__(self, root: Path):
        self.root = root
        self.uploads = root/'uploads'
        self.versions = root/'versions'

    def _upload_path(self, uid):
        if not HEX32.fullmatch(uid):raise KeyError('Upload not found')
        return self.uploads/uid

    def _version_path(self, version):
        if not HEX24.fullmatch(version):raise KeyError('Version not found')
        p=self.versions/version
        if not (p/'ready.json').is_file():raise KeyError('Version not found')
        return p

    def start(self, owner, filename, size):
        if not filename.lower().endswith('.zip') or not 0<size<=MAX_BUNDLE:raise ValueError('ZIP must be 1–384 MB')
        self.uploads.mkdir(parents=True,exist_ok=True)
        if shutil.disk_usage(self.uploads).free<size+64*1024*1024:raise ValueError('Not enough storage')
        uid=uuid.uuid4().hex;path=self._upload_path(uid);path.mkdir()
        state={'id':uid,'owner':owner,'filename':Path(filename.replace('\\','/')).name[:160],'size':size,'received':0,'status':'uploading','created':time.time()}
        _json_atomic(path/'state.json',state)
        return self.status(uid,owner)

    def _state(self, uid, owner):
        p=self._upload_path(uid);s=_read(p/'state.json')
        if s['owner']!=owner:raise KeyError('Upload not found')
        return p,s

    def status(self, uid, owner):
        p,s=self._state(uid,owner)
        return {k:v for k,v in s.items() if k!='owner'}|{'chunk_size':CHUNK_BYTES}

    def append(self, uid, owner, index, body):
        with _LOCK:
            p,s=self._state(uid,owner)
            if s['status']!='uploading':raise ValueError('Upload not writable')
            received=s['received'];offset=index*CHUNK_BYTES
            expected=min(CHUNK_BYTES,s['size']-offset)
            if offset<0 or expected<=0 or len(body)!=expected:raise ValueError('Wrong chunk size')
            if offset<received:
                # A retry of a committed chunk is idempotent.
                with (p/'bundle.part').open('rb') as f:
                    f.seek(offset)
                    if f.read(expected)!=body:raise ValueError('Chunk differs from previously uploaded bytes')
                return self.status(uid,owner)
            if offset!=received:raise ValueError('Unexpected chunk offset')
            with (p/'bundle.part').open('r+b' if (p/'bundle.part').exists() else 'wb') as f:
                f.seek(received);f.write(body);f.truncate(received+len(body));f.flush();os.fsync(f.fileno())
            s['received']=received+len(body);_json_atomic(p/'state.json',s)
            return self.status(uid,owner)

    def finish(self,uid,owner):
        with _LOCK:
            p,s=self._state(uid,owner)
            if s['status']=='ready':return self.status(uid,owner)
            if s['received']!=s['size']:raise ValueError('Upload incomplete')
            key=str(p)
            if key not in _WORKERS:
                _WORKERS.add(key);s['status']='validating';s.pop('error',None);_json_atomic(p/'state.json',s)
                threading.Thread(target=self._validate,args=(p,s,key),daemon=True).start()
            return self.status(uid,owner)

    def _validate(self,p,s,key):
        try:
            part=p/'bundle.part'
            with zipfile.ZipFile(part) as z:
                m=validate_inventory(z);version=hashlib.sha256(z.read('manifest.json')).hexdigest()[:24]
                for i,(name,meta) in enumerate(m['files'].items(),1):
                    h=hashlib.sha256()
                    with z.open(name) as f:
                        while data:=f.read(256*1024):h.update(data)
                    if h.hexdigest()!=meta['sha256']:raise ValueError('Checksum mismatch')
                    if i%5000==0:
                        s['verified_files']=i;s['total_files']=len(m['files']);_json_atomic(p/'state.json',s)
                tmp=p/'index.sqlite'
                if tmp.exists():tmp.unlink()
                counts=build_index(z,m,tmp,None)
            self.versions.mkdir(parents=True,exist_ok=True)
            dest=self.versions/version
            with _LOCK:
                if not (dest/'ready.json').is_file():
                    dest.mkdir(exist_ok=True)
                    os.replace(part,dest/'bundle.zip');os.replace(tmp,dest/'index.sqlite')
                    ready={'version':version,'pack':str(m.get('pack',''))[:100],
                           'created_at':str(m.get('created_at',''))[:64],'size':s['size'],**counts,'visibility':'admin_preview'}
                    _json_atomic(dest/'ready.json',ready)
                else:
                    # Only redundant, fully verified temporary files owned by this upload.
                    part.unlink(missing_ok=True);tmp.unlink(missing_ok=True)
                s['status']='ready';s['version']=version;_json_atomic(p/'state.json',s)
        except Exception as exc:
            s['status']='error';s['error']=str(exc)[:240] if isinstance(exc,ValueError) else 'Invalid archive or import failed'
            _json_atomic(p/'state.json',s)
        finally:
            with _LOCK:_WORKERS.discard(key)

    def active_version(self):
        """The only release visible to normal users; never select latest implicitly."""
        try:
            state = _read(self.root/'active.json')
            version = state.get('version') if isinstance(state,dict) else None
            if not isinstance(version, str) or not HEX24.fullmatch(version):
                return None
            path = self._version_path(version)
            if not (path/'published-index.json').is_file():
                return None
            return version
        except (KeyError, OSError):
            return None

    def set_active(self, version, expected_active, actor):
        """Explicit owner publication. The pointer changes only after the index is ready."""
        with _LOCK, release_write_guard(self.root):
            current = self.active_version()
            if current != expected_active:
                raise ValueError('Active release changed; reload versions')
            if version is not None:
                path = self._version_path(version)
                index = self.icon_index(version)
                if not index['rows']:
                    raise ValueError('No verified 3D icons to publish')
                _json_atomic(path/'published-index.json', index)
                tmp=path/'published-index.json.gz.tmp'
                tmp.write_bytes(gzip.compress((path/'published-index.json').read_bytes(),compresslevel=5))
                os.replace(tmp,path/'published-index.json.gz')
            self.root.mkdir(parents=True, exist_ok=True)
            _json_atomic(self.root/'active.json', {'version':version,'previous':current,'published_at':time.time(),'actor':str(actor)[:160]})
            return {'active_version':version,'mode':'3d' if version else 'legacy'}

    def delete_version(self, version, expected_active):
        """Remove only a closed release in this server, never the active pointer."""
        if not isinstance(version,str) or not HEX24.fullmatch(version):
            raise KeyError('Version not found')
        with _LOCK, release_write_guard(self.root):
            pointer=self.root/'active.json'
            if pointer.is_symlink():raise ValueError('Active release state unreadable; deletion refused')
            if pointer.exists():
                try:state=_read(pointer)
                except KeyError:raise ValueError('Active release state unreadable; deletion refused') from None
                if not isinstance(state,dict) or 'version' not in state:
                    raise ValueError('Active release state unreadable; deletion refused')
                current=state['version']
                if current is not None and (not isinstance(current,str) or not HEX24.fullmatch(current)):
                    raise ValueError('Active release state unreadable; deletion refused')
            else:current=None
            if current!=expected_active or current!=self.active_version():
                raise ValueError('Active release changed; reload versions')
            if current==version:
                raise ValueError('The active release cannot be deleted')
            root=self.versions.resolve()
            path=self.versions/version
            if _VERSION_READERS[str(path.resolve())]:
                raise ValueError('Release preview is being generated; retry deletion')
            tomb=self.versions/('.deleting-'+version)
            # A prior interrupted removal can be retried, but never confuse it
            # with a newly uploaded release of the same identity.
            if path.exists() and tomb.exists():
                raise ValueError('Previous cleanup incomplete; reload versions')
            target=path if path.exists() else tomb
            if not target.is_dir():raise KeyError('Version not found')
            if target.is_symlink() or target.resolve().parent!=root or target.resolve().name!=target.name:
                raise ValueError('Unexpected release storage path')
            size=0
            if target==path:
                ready=_read(path/'ready.json')
                if not isinstance(ready,dict) or ready.get('version')!=version:raise ValueError('Release metadata mismatch')
                size=int(ready.get('size',0))
                handle=_ZIPS.pop(str(path/'bundle.zip'),None)
                if handle:handle.close()
                # Atomically remove from the visible release set before physical
                # cleanup. The same lock serializes publication/upload commits.
                try:path.rename(tomb)
                except OSError:raise ValueError('Release is busy; retry deletion') from None
            try:shutil.rmtree(tomb)
            except OSError:raise ValueError('Release cleanup incomplete; retry deletion') from None
            return {'deleted_version':version,'archive_bytes':size,'active_version':current}

    def require_active(self, version):
        if not version or version != self.active_version():
            raise KeyError('Active release not found')
        return self._version_path(version)

    def published_index(self, version):
        path = self.require_active(version)
        index = _read(path/'published-index.json')
        if index.get('version') != version:
            raise KeyError('Active release not found')
        return index

    def published_index_gzip(self, version):
        path=self.require_active(version)/'published-index.json.gz'
        return path.read_bytes() if path.is_file() else None

    def published_item(self, version, key):
        self.require_active(version)
        if key < 1:
            raise KeyError('Item not found')
        row = self.item(version,key)
        if row.get('structure') or row.get('model') is None or row.get('icon') is None:
            raise KeyError('Item not found')
        return {'name':row['name'],'model':row['model']}

    def published_resource(self, version, path):
        self.require_active(version)
        return self.resource(version,path)

    def versions_list(self):
        with _LOCK:
            if not self.versions.is_dir():return []
            result=[]
            for p in self.versions.iterdir():
                if p.is_dir() and HEX24.fullmatch(p.name) and (p/'ready.json').is_file():
                    result.append(_read(p/'ready.json'))
            active = self.active_version()
            return sorted([r | {'visibility':'active' if r.get('version')==active else 'admin_preview'} for r in result],key=lambda r:r.get('created_at',''),reverse=True)

    def _connect(self, version):
        path=self._version_path(version)/'index.sqlite'
        try:conn=sqlite3.connect(path.resolve().as_uri()+'?mode=ro',uri=True)
        except sqlite3.OperationalError:
            if not path.is_file():raise KeyError('Version not found') from None
            raise
        conn.row_factory=sqlite3.Row
        return conn

    def items(self,version,q,page,limit,structures):
        db=self._connect(version)
        try:
            pattern='%'+q.casefold().replace('\\','\\\\').replace('%','\\%').replace('_','\\_')+'%'
            args=(int(structures),pattern)
            total=db.execute("SELECT count(*) FROM items WHERE structure=? AND search LIKE ? ESCAPE '\\'",args).fetchone()[0]
            rows=db.execute("SELECT key,id,name,meta,numeric,asset,icon,model_kind FROM items WHERE structure=? AND search LIKE ? ESCAPE '\\' ORDER BY key LIMIT ? OFFSET ?",(*args,limit,(page-1)*limit))
            return {'total':total,'page':page,'items':[dict(r)|{'icon':json.loads(r['icon'])} for r in rows]}
        finally:db.close()

    def icon_index(self, version):
        # Do not let deletion race with a preview manifest being generated.
        with _LOCK:
            path = self._version_path(version)
            lease = str(path.resolve())
            _VERSION_READERS[lease] += 1
        try:
            cached = path/DERIVED_DIR/'index.json'
            if cached.is_file():
                data = _read(cached)
                if data.get('version') == version:
                    return data
            return normalized_index(path,self._raw_icon_index(version))
        finally:
            with _LOCK:
                _VERSION_READERS[lease] -= 1
                if not _VERSION_READERS[lease]:
                    del _VERSION_READERS[lease]

    def _raw_icon_index(self, version):
        """Compact exact-stack preview sprite manifest; no mesh bytes or global publication."""
        path = self._version_path(version)
        db = self._connect(version)
        pages, rows, page_ids = [], [], {}
        try:
            with zipfile.ZipFile(path/'bundle.zip') as archive:
                for row in db.execute('SELECT key,id,meta,snbt,icon,asset FROM items WHERE structure=0 AND asset IS NOT NULL AND icon IS NOT NULL ORDER BY key'):
                    icon = json.loads(row['icon'])
                    if not icon or not row['id'] or row['meta'] is None or row['meta'] < 0:
                        continue
                    filename, x, y, tile = icon
                    if filename not in page_ids:
                        try:
                            with archive.open(filename) as image:
                                header = image.read(24)
                            if header[:8] != b'\x89PNG\r\n\x1a\n' or header[12:16] != b'IHDR':
                                raise ValueError('Not PNG')
                            width, height = struct.unpack('>II', header[16:24])
                            if not (0 < width <= 8192 and 0 < height <= 8192):
                                raise ValueError('Invalid PNG dimensions')
                            page_ids[filename] = len(pages)
                            pages.append([filename, width, height])
                        except (KeyError, OSError, ValueError, struct.error):
                            page_ids[filename] = -1
                    page = page_ids[filename]
                    if page < 0 or x + tile > pages[page][1] or y + tile > pages[page][2]:
                        continue
                    tag = extract_tag_snbt(row['snbt'] or '')
                    raw = build_item_raw(row['id'], row['meta'], tag)
                    rows.append([raw, row['key'], page, x, y, tile, row['asset']])
        finally:
            db.close()
        return {'version': version, 'pages': pages, 'rows': rows}

    def item(self,version,key):
        db=self._connect(version)
        try:
            row=db.execute('SELECT * FROM items WHERE key=?',(key,)).fetchone()
            if row is None:raise KeyError('Item not found')
            r=dict(row);r.pop('search',None);r['icon']=json.loads(r['icon'])
            if r['asset'] is not None:
                a=db.execute('SELECT payload FROM assets WHERE idx=?',(r['asset'],)).fetchone()
                r['model']=json.loads(a['payload']) if a else None
            else:r['model']=None
            return r
        finally:db.close()

    def resource(self,version,path):
        if not safe_member(path) or not path.startswith(RESOURCE_PREFIXES):raise KeyError('Resource not found')
        if DERIVED_ICON.fullmatch(path):
            candidate=self._version_path(version)/DERIVED_DIR/Path(path).name
            if candidate.is_file():return candidate.read_bytes()
            raise KeyError('Resource not found')
        db=self._connect(version)
        try:
            if not db.execute('SELECT 1 FROM resources WHERE path=?',(path,)).fetchone():raise KeyError('Resource not found')
        finally:db.close()
        with _LOCK:
            zpath=str(self._version_path(version)/'bundle.zip')
            if zpath not in _ZIPS:_ZIPS[zpath]=zipfile.ZipFile(zpath)
            _ZIPS.move_to_end(zpath)
            while len(_ZIPS)>2:_ZIPS.popitem(last=False)[1].close()
            return _ZIPS[zpath].read(path)
