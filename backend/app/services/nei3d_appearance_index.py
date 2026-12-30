"""Version-local, resumable physical appearance observations for active NEI only.

One bounded background worker per process; no model analysis on HTTP or startup.
SQLite keeps six-face detail out of the in-memory resource search projection.
"""
from __future__ import annotations

import collections
import hashlib
import json
import sqlite3
import shutil
import threading
import time
import zipfile
import zlib
from pathlib import Path

from app.services.nei3d_appearance import analyze,Textures
from app.services.nei3d_bundle import Nei3DBundleStore
from app.services.derived_recipe_prices import item_token

CACHE='appearance-v3.sqlite'
_LOCK=threading.RLock()
_SLOT=threading.Semaphore(1)
_STATES=collections.OrderedDict()
_SUMMARY_FIELDS={'source','scope','palette','other_share','geometry_type','model_kind','dimensions','coverage','translucent_share','sample_resolution'}


def _identity_rows(path):
    published=json.loads((path/'published-index.json').read_text(encoding='utf-8'))
    identity={};ambiguous=set()
    for raw,_,_,_,_,_,asset in published['rows']:
        token=item_token(raw)
        if token is None or ':*>' in token:continue
        if token in identity and identity[token]!=asset:ambiguous.add(token)
        identity[token]=asset
    return {k:v for k,v in identity.items() if k not in ambiguous}


def _connect(path):
    db=sqlite3.connect(path/CACHE,timeout=10)
    db.execute('CREATE TABLE IF NOT EXISTS observation (asset INTEGER PRIMARY KEY, digest TEXT NOT NULL, summary BLOB NOT NULL, detail BLOB NOT NULL)')
    db.execute('CREATE INDEX IF NOT EXISTS appearance_digest ON observation(digest)')
    return db


def _signature(asset):
    relevant={k:v for k,v in asset.items() if k in ('kind','model','texture','faces','texmap','height','boxes','layers','axis','method','uvClip','depth','top','tint')}
    return hashlib.sha256(json.dumps(relevant,sort_keys=True,separators=(',',':')).encode()).hexdigest()


def _pack(value):
    return zlib.compress(json.dumps(value,separators=(',',':')).encode('utf-8'),level=3)


def _unpack(value):
    return json.loads(zlib.decompress(value))


def _summary(row):
    data={k:v for k,v in row.items() if k in _SUMMARY_FIELDS}
    # Compact per-direction signatures for visual comparison and filters;
    # complete per-face palette retrieved on demand from the SQLite record.
    data['face_count']=len(row.get('faces',{}))
    data['face_hues']={name:{h:round(sum(p['share'] for p in f['palette'] if p['color']==h),3) for h in {p['color'] for p in f['palette']}} for name,f in row.get('faces',{}).items()}
    return data


def _state_meta(state,**values):
    with _LOCK:state['meta'].update(values)


def build(store,version,state):
    try:
        with _SLOT:
            path=store.require_active(version);identity=_identity_rows(path)
            if not (path/CACHE).exists() and shutil.disk_usage(path).free<128*1024*1024:
                raise OSError('Insufficient space for model observations')
            ids=set(identity.values());counts=collections.Counter(identity.values())
            _state_meta(state,total=len(identity),status='running')
            index=sqlite3.connect(path/'index.sqlite');db=_connect(path)
            try:
                done={r[0] for r in db.execute('SELECT asset FROM observation')}&ids
                processed=sum(counts[x] for x in done)
                _state_meta(state,processed=processed)
                with zipfile.ZipFile(path/'bundle.zip') as archive:
                    textures=Textures(archive.read)
                    for n,(asset,payload) in enumerate(index.execute('SELECT idx,payload FROM assets ORDER BY idx') if ids-done else ()):
                        if asset not in ids or asset in done:continue
                        if n%128==0 and store.active_version()!=version:
                            _state_meta(state,status='error',error='active_version_changed');return
                        model=json.loads(payload);digest=_signature(model)
                        prior=db.execute('SELECT summary,detail FROM observation WHERE digest=? LIMIT 1',(digest,)).fetchone()
                        if prior is None:
                            try:detail=analyze(model,archive.read,textures)
                            except (OSError,ValueError,TypeError,KeyError,IndexError,OverflowError,ZeroDivisionError):
                                detail={'source':'nei3d_exact','model_kind':model.get('kind','unknown'),'geometry_type':'unknown','faces':{},'reason':'unreadable_geometry_or_texture'}
                            prior=(_pack(_summary(detail)),_pack(detail))
                        db.execute('INSERT INTO observation VALUES(?,?,?,?)',(asset,digest,*prior));processed+=counts[asset]
                        if n%64==0:db.commit();_state_meta(state,processed=processed)
                    db.commit()
                if store.active_version()!=version:
                    _state_meta(state,status='error',error='active_version_changed');return
                summaries={};shared={}
                for a,digest,s in db.execute('SELECT asset,digest,summary FROM observation'):
                    if a in ids:
                        if digest not in shared:shared[digest]=_unpack(s)
                        summaries[a]=shared[digest]
                records={raw:summaries[a] for raw,a in identity.items() if a in summaries}
                observed=sum(bool(x.get('palette')) for x in records.values())
                six=sum(x.get('face_count')==6 for x in records.values())
                with _LOCK:
                    state.update(records=records,identity=identity,db_path=path/CACHE)
                    state['meta'].update(status='complete',processed=len(identity),observed=observed,six_faces=six,unobserved=len(identity)-observed)
            finally:index.close();db.close()
    except Exception as exc:
        _state_meta(state,status='error',error=type(exc).__name__);state['retry_after']=time.monotonic()+60


def active_appearance(context):
    """Return None for legacy servers. New active revision never reuses old data."""
    store=Nei3DBundleStore(Path(context.admin_data_dir)/'nei3d');version=store.active_version()
    if not version:return None
    key=(str(store.root.resolve()),version)
    with _LOCK:
        state=_STATES.get(key)
        if state is None or (state['meta']['status']=='error' and time.monotonic()>state.get('retry_after',0)):
            state={'records':{},'identity':{},'meta':{'status':'pending','processed':0,'total':0,'observed':0,'source':'nei3d','atlas_revision':version}}
            _STATES[key]=state
            threading.Thread(target=build,args=(store,version,state),name='nei3d-appearance',daemon=True).start()
        _STATES.move_to_end(key)
        for old in list(_STATES):
            if old!=key and (old[0]==key[0] or len(_STATES)>2) and _STATES[old]['meta']['status'] in {'error','complete'}:_STATES.pop(old)
        return state['records'],dict(state['meta']),state


def get_detail(state,raw):
    if not state or not state.get('db_path'):return None
    token=item_token(raw);asset=state['identity'].get(token)
    if asset is None:return None
    try:
        db=sqlite3.connect(state['db_path'],timeout=3)
        try:row=db.execute('SELECT detail FROM observation WHERE asset=?',(asset,)).fetchone()
        finally:db.close()
        return _unpack(row[0]) if row else None
    except (OSError,sqlite3.Error,ValueError,zlib.error):return None
