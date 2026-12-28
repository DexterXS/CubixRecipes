"""Immutable, full SQLite export archive. No payload is applied to live personnel.

A canonical manifest commits every table and ordered row. Chunk retries are
exact, offsets cannot skip rows, sealing independently rehashes stored rows,
and root must confirm the verified digest before the receipt permits cleanup.
Operational/unattributed tables remain root-only. Staff read only currently
authorized exact server history; no historical nickname alone grants access.
"""
from __future__ import annotations
from contextlib import contextmanager
import base64
import hashlib
import json
import os
import re
import sqlite3
import time
from datetime import date
from pathlib import Path
from . import store as domain

MAX_ROWS = 100
MAX_BYTES = 1024 * 1024
MAX_PAGE_BYTES = 2 * 1024 * 1024
KEY = re.compile(r'[A-Za-z0-9._:-]{1,160}')
NAME = re.compile(r'[^\x00-\x1f\x7f]{1,128}')
SHA = re.compile(r'[0-9a-f]{64}')
SERVERS = {'HiTech','HiTech-Mobile'}
# Root-only operational tables, cache without exact server, drafts and
# historical identity/settings remain preserved but never visible to ordinary staff.
VISIBLE = frozenset({'report','report_archive','staff_problem','staff_immunity',
    'staff_leave','staff_purchase','bridge_purchase','bridge_report','staff_payroll',
    'staff_admin_wallet_reset','salary_task','attendance_position','attendance_day',
    'attendance_observation','attendance_bonus','discipline_task','discipline_notice','audit'})
ROOT_HISTORY=frozenset({'member','legacy_member_snapshot','site_team','sheet_staff_snapshot','sheet_wallet_snapshot','sheet_log_cache','sheet_log_outbox','join_request','automation_settings','notification_sent','bridge_job_result','staff_payroll','bridge_verified'})
# Unknown/internal content is encrypted and included in digest/receipt, but no
# raw UI exposure. Sensitive opaque application settings are summary-only.
SAFE_FIELDS={
 'report': {'id','user','nick','server','kind','status','coins','created','target_nick','rule','description','files'},
 'report_archive':{'report_id','next_item','complete'}, 'staff_problem':{'report_id','user_id','server','opened_day','decision_day','decision'},
 'staff_immunity':{'id','user_id','server','first_day','last_day','actor','reason','report_id'},'staff_leave':{'report_id','user_id','first_day','last_day'},
 'staff_purchase':{'report_id','cubix','dc'},'bridge_purchase':{'report_id','item_id','quantity'},'bridge_report':{'report_id','site_id'},
 'staff_payroll':{'user_id','server','week_start'},'staff_admin_wallet_reset':{'user_id','server','cycle','old_balance','actor','source','created'},
 'salary_task':{'id','user_id','nick','server','week_start','week_end','online_ms','suggested_dc','amount_dc','edit_reason','status','version','actor','created','completed'},
 'attendance_position':{'id','user_id','nick','server','role','start_day','end_day','next_day','state','last_attempt'},
 'attendance_day':{'user_id','server','day','position_id','role','online_ms','exempt','shortfall','oral'},
 'attendance_observation':{'user_id','server','day','online_ms','observed_at'},'attendance_bonus':{'user_id','server','week_start','position_id','awarded','reason'},
 'discipline_task':{'id','user_id','nick','server','position_id','week_start','week_end','kind','event_version','status','actor','created','completed'},
 'discipline_notice':{'task_id','user_id','delivered','last_attempt'},'audit':{'id','actor','target','event','created','details'},
 'member':{'id','nick','server','role','started','plus','minus','warnings','active'},
 'legacy_member_snapshot':{'id','nick','server','role','started','plus','minus','warnings','active'},
 'site_team':{'nick','server','role','synced'},'sheet_staff_snapshot':{'server','nick'},'sheet_wallet_snapshot':{'server','nick','balance'},
 'sheet_log_cache':{'row_num','number','log_date','iso_date','nick','kind','description','admin'},'sheet_log_outbox':{'created','nick','category','description','admin'},
 'join_request':{'id','user_id','nick','status','created'},'automation_settings':{'name'},'notification_sent':{'event_key'},'bridge_job_result':{'member_id','job_kind','period'},
 'bridge_verified':{'telegram_id','member_id','active'}
}
REPORT_TABLES = frozenset({'report_archive','staff_problem','staff_leave','staff_purchase','bridge_purchase','bridge_report'})
SCHEMA = """
CREATE TABLE IF NOT EXISTS archive_batches(
 archive_id TEXT PRIMARY KEY, manifest TEXT NOT NULL, manifest_sha256 TEXT NOT NULL,
 source_sha256 TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('receiving','sealed','accepted')),
 created_at INTEGER NOT NULL,sealed_at INTEGER,accepted_at INTEGER,accepted_by INTEGER,attachment_refs_count INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS archive_tables(
 archive_id TEXT NOT NULL, table_name TEXT NOT NULL, count INTEGER NOT NULL,
 sha256 TEXT NOT NULL, columns_json TEXT NOT NULL, received INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(archive_id,table_name), FOREIGN KEY(archive_id) REFERENCES archive_batches(archive_id));
CREATE TABLE IF NOT EXISTS archive_rows(
 archive_id TEXT NOT NULL, table_name TEXT NOT NULL, idx INTEGER NOT NULL,
 body TEXT NOT NULL, row_sha256 TEXT NOT NULL,
 tid INTEGER, server TEXT, nick TEXT, report_id INTEGER, task_id INTEGER, legacy_member_id TEXT,
 PRIMARY KEY(archive_id,table_name,idx),
 FOREIGN KEY(archive_id,table_name) REFERENCES archive_tables(archive_id,table_name));
CREATE INDEX IF NOT EXISTS archive_rows_scope ON archive_rows(archive_id,table_name,server,tid,idx);
CREATE INDEX IF NOT EXISTS archive_rows_report ON archive_rows(archive_id,table_name,report_id);
CREATE INDEX IF NOT EXISTS archive_rows_task ON archive_rows(archive_id,table_name,task_id);
"""

def canonical(value):
    return json.dumps(value,ensure_ascii=False,sort_keys=True,separators=(',',':'),allow_nan=False).encode('utf-8')
def sha(value):return hashlib.sha256(value).hexdigest()
def valid_key(v):
    if not isinstance(v,str) or not KEY.fullmatch(v):raise ValueError('Некорректный архив')
    return v
def integer(v,maximum=2**53-1):
    if type(v) is not int or not 0<=v<=maximum:raise ValueError('Некорректное число архива')
    return v
def name(v):
    if not isinstance(v,str) or not NAME.fullmatch(v):raise ValueError('Некорректное имя таблицы/поля')
    return v
def digest(v):
    if not isinstance(v,str) or not SHA.fullmatch(v):raise ValueError('Некорректная контрольная сумма')
    return v
def archive_cipher():
    # Separate cryptographic domain from NickSync, credential transfer and auth.
    from cryptography.fernet import Fernet
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.kdf.hkdf import HKDF
    material=os.environ.get('STAFF_ARCHIVE_ENCRYPTION_SECRET')
    if not material and not any(os.environ.get(k) for k in ('RAILWAY_PROJECT_ID','RAILWAY_SERVICE_ID','RAILWAY_ENVIRONMENT')):
        material=os.environ.get('AUTH_SESSION_SECRET')
    if not material:raise RuntimeError('Archive encryption unavailable')
    key=HKDF(algorithm=hashes.SHA256(),length=32,salt=b'CubixRecipes.StaffArchive.v1',info=b'private-archive-rows').derive(material.encode())
    return Fernet(base64.urlsafe_b64encode(key))

def validate_manifest(raw):
    if not isinstance(raw,dict) or set(raw)-{'version','tables','source_sha256','schema_objects','user_version','application_id'} or raw.get('version')!=1:
        raise ValueError('Неизвестный формат архива')
    tables=raw.get('tables')
    if not isinstance(tables,dict) or not 1<=len(tables)<=256:raise ValueError('Некорректный список таблиц')
    out={}
    for table,spec in tables.items():
        name(table)
        if not isinstance(spec,dict) or set(spec)-{'columns','count','sha256','schema_sql'}:raise ValueError('Некорректная таблица')
        columns=spec.get('columns')
        if not isinstance(columns,list) or not 1<=len(columns)<=512 or len(set(map(name,columns)))!=len(columns):
            raise ValueError('Некорректные поля таблицы')
        out[table]={'columns':columns,'count':integer(spec.get('count')),'sha256':digest(spec.get('sha256'))}
        if 'schema_sql' in spec:
            sql=spec['schema_sql']
            if sql is not None and (not isinstance(sql,str) or len(sql)>65536):raise ValueError('Некорректная схема')
            out[table]['schema_sql']=sql  # Provenance only; never executed as SQL.
    manifest={'version':1,'tables':out,'source_sha256':digest(raw.get('source_sha256'))}
    for v in ('user_version','application_id'):
        if v in raw:
            if type(raw[v]) is not int or not -(2**31)<=raw[v]<2**31:raise ValueError('Некорректная версия SQLite')
            manifest[v]=raw[v]
    if 'schema_objects' in raw:
        items=raw['schema_objects']
        if not isinstance(items,list) or len(items)>1024:raise ValueError('Некорректная схема SQLite')
        for item in items:
            if not isinstance(item,dict) or set(item)!={'type','name','table','sql'} or item['type'] not in ('table','index','view','trigger'):raise ValueError('Некорректный объект SQLite')
            name(item['name']);name(item['table'])
            if item['sql'] is not None and (not isinstance(item['sql'],str) or len(item['sql'])>65536):raise ValueError('Некорректная схема SQLite')
        manifest['schema_objects']=items
    if len(canonical(manifest))>MAX_BYTES:raise ValueError('Манифест слишком большой')
    return manifest

def row_body(row,columns):
    if not isinstance(row,dict) or set(row)!=set(columns):raise ValueError('Строка не соответствует схеме архива')
    for cell in row.values():
        if isinstance(cell,dict):
            if set(cell)!={'$blob'} or not isinstance(cell['$blob'],str):raise ValueError('Некорректное двоичное поле')
            try:
                encoded=cell['$blob']; raw=base64.b64decode(encoded,validate=True)
                if base64.b64encode(raw).decode('ascii')!=encoded:raise ValueError()
            except Exception:raise ValueError('Некорректное двоичное поле') from None
        elif cell is not None and type(cell) not in (str,int,float):raise ValueError('Неизвестный тип SQLite')
    try:return canonical(row).decode('utf-8')
    except (ValueError,TypeError,UnicodeError):raise ValueError('Некорректная строка архива') from None

def attachment_refs(table,data):
    if table=='upload':return int(bool(data.get('file')))
    try:
        files=json.loads(data.get('files') or '[]')
        return len(files) if isinstance(files,list) else 0
    except (ValueError,TypeError):return 0

def safe_row(table,data,is_root,*,service=False):
    out={k:v for k,v in data.items() if k in SAFE_FIELDS.get(table,set())}
    if table=='report':
        out['attachment_refs_count']=attachment_refs(table,data)
        if not service:
            out.pop('files',None)
    if table=='audit':
        # The old details JSON can carry opaque operation keys and raw values.
        # Retain exact original encrypted, expose only known human history.
        try:
            d=json.loads(out.get('details') or '{}')
            out['details']=json.dumps({k:v for k,v in d.items() if k in {'nick','server','kind','amount','reason','description','status','delta','week_start','week_end','report_id'} and type(v) in (str,int,float,bool,type(None))},ensure_ascii=False) if isinstance(d,dict) else '{}'
        except (ValueError,TypeError):out['details']='{}'
    return out

def read_filters(p):
    filters={}
    for k in ('kind','status','target_nick','nick','rule','first','last'):
        v=p.get(k)
        if v is not None:
            if not isinstance(v,str) or len(v)>200:raise ValueError('Некорректный фильтр архива')
            if k in ('first','last'):
                try:
                    if date.fromisoformat(v).isoformat()!=v:raise ValueError()
                except ValueError:raise ValueError('Некорректная дата архива') from None
            filters[k]=v.casefold().strip()
    return filters

def match_filters(d,filters):
    for k,v in filters.items():
        value=str(d.get(k) or '').casefold().strip()
        if k in ('first','last'):
            first=str(d.get('day') or d.get('iso_date') or d.get('week_start') or d.get('start_day') or d.get('first_day') or d.get('opened_day') or d.get('created') or d.get('synced') or d.get('log_date') or '')[:10]
            last=str(d.get('week_end') or d.get('end_day') or d.get('last_day') or d.get('decision_day') or first)[:10]
            if not first or (last<v if k=='first' else first>v):return False
        elif k=='rule':
            if not re.search(r'(?<![\d.])'+re.escape(v)+r'(?![\d.])',value):return False
        elif value!=v:return False
    return True

def posint(v):return v if type(v) is int and 0<v<=2**53-1 else None
def ident(v):return v.strip().casefold() if isinstance(v,str) and 0<len(v.strip())<=64 else None
def server(v):return v if isinstance(v,str) and v in SERVERS else None
def metadata(table,row):
    """Only explicit subject fields; never infer access from audit actor/nickname."""
    tid=posint(row.get('user_id')); srv=server(row.get('server')); nick=ident(row.get('nick'))
    report=posint(row.get('report_id')); task=posint(row.get('task_id')); member_id=None
    if table=='report':
        tid=posint(row.get('user'));report=posint(row.get('id'))
    elif table=='discipline_task':task=posint(row.get('id'))
    elif table=='audit':
        tid=posint(row.get('target'))
        try:
            details=json.loads(row.get('details') or '{}')
            if isinstance(details,dict):
                srv=server(details.get('server'));nick=ident(details.get('nick'))
        except (ValueError,TypeError):pass
    if table in ('member','legacy_member_snapshot'):tid=posint(row.get('id'))
    if table not in VISIBLE and table not in ROOT_HISTORY:return (None,None,None,None,None,None)
    # A missing subject is different from a malformed explicitly provided
    # subject. A child with a malformed explicit value must never inherit
    # access from an unrelated report merely because normalization yielded None.
    if table in REPORT_TABLES or table=='discipline_notice':
        supplied=(('user_id',tid),('server',srv),('nick',nick))
        if any(row.get(k) not in (None,'') and val is None for k,val in supplied):
            return (None,None,None,report,task,'invalid-subject')
    return (tid,srv,nick,report,task,member_id)

class ArchiveStore:
    def __init__(self,path:Path):self.path=Path(path)
    @contextmanager
    def connect(self,write=False):
        self.path.parent.mkdir(parents=True,exist_ok=True)
        c=sqlite3.connect(self.path,timeout=20)
        c.row_factory=sqlite3.Row
        try:
            c.execute('PRAGMA foreign_keys=ON')
            c.execute('PRAGMA journal_mode=WAL')
            c.execute('PRAGMA synchronous=FULL')
            c.executescript(SCHEMA)
            if write:c.execute('BEGIN IMMEDIATE')
            yield c
            if write:c.commit()
        except BaseException:
            if write:c.rollback()
            raise
        finally:c.close()
    def _batch(self,c,key):
        row=c.execute('SELECT * FROM archive_batches WHERE archive_id=?',(valid_key(key),)).fetchone()
        if not row:raise ValueError('Архив не найден')
        return row
    def _status(self,c,b):
        tables={}
        for t in c.execute('SELECT * FROM archive_tables WHERE archive_id=? ORDER BY table_name',(b['archive_id'],)):
            tables[t['table_name']]={'columns':json.loads(t['columns_json']),'count':t['count'],'sha256':t['sha256'],'received':t['received']}
        return {k:b[k] for k in ('archive_id','state','manifest_sha256','source_sha256','created_at','sealed_at','accepted_at','attachment_refs_count')}|{'tables':tables}
    def begin(self,payload):
        key=valid_key(payload.get('archive_id')); manifest=validate_manifest(payload.get('manifest')); body=canonical(manifest); h=sha(body); cipher=archive_cipher()
        with self.connect(True) as c:
            old=c.execute('SELECT * FROM archive_batches WHERE archive_id=?',(key,)).fetchone()
            if old:
                if old['manifest_sha256']!=h:raise domain.Conflict('Архив с этим идентификатором уже существует')
                return self._status(c,old)
            c.execute('INSERT INTO archive_batches VALUES(?,?,?,?,?,?,NULL,NULL,NULL,0)',(key,cipher.encrypt(body).decode(),h,manifest['source_sha256'],'receiving',int(time.time())))
            c.executemany('INSERT INTO archive_tables(archive_id,table_name,count,sha256,columns_json) VALUES(?,?,?,?,?)',
                ((key,t,s['count'],s['sha256'],json.dumps(s['columns'],ensure_ascii=False)) for t,s in manifest['tables'].items()))
            return self._status(c,self._batch(c,key))
    def chunk(self,payload):
        key=valid_key(payload.get('archive_id')); table=name(payload.get('table')); offset=integer(payload.get('offset'))
        rows=payload.get('rows');cipher=archive_cipher()
        if not isinstance(rows,list) or not 1<=len(rows)<=MAX_ROWS:raise ValueError('Некорректный размер части архива')
        with self.connect(True) as c:
            b=self._batch(c,key)
            t=c.execute('SELECT * FROM archive_tables WHERE archive_id=? AND table_name=?',(key,table)).fetchone()
            if not t:raise ValueError('Таблица отсутствует в манифесте')
            columns=json.loads(t['columns_json']); encoded=[]; size=0
            for row in rows:
                body=row_body(row,columns); binary=body.encode();size+=len(binary)+1
                if size>MAX_BYTES:raise ValueError('Часть архива больше 1 MiB')
                encoded.append((body,sha(binary),metadata(table,row)))
            received=t['received'];end=offset+len(rows)
            if end<=received:
                old=[r[0] for r in c.execute('SELECT row_sha256 FROM archive_rows WHERE archive_id=? AND table_name=? AND idx>=? AND idx<? ORDER BY idx',(key,table,offset,end))]
                if old!=[r[1] for r in encoded]:raise domain.Conflict('Повторная часть архива отличается')
                return {'archive_id':key,'table':table,'received':received,'duplicate':True}
            if b['state']!='receiving' or offset!=received or end>t['count']:raise domain.Conflict('Нарушена последовательность частей архива')
            c.executemany('INSERT INTO archive_rows VALUES(?,?,?,?,?,?,?,?,?,?,?)',
                ((key,table,offset+i,cipher.encrypt(body.encode()).decode(),h,*meta) for i,(body,h,meta) in enumerate(encoded)))
            c.execute('UPDATE archive_tables SET received=? WHERE archive_id=? AND table_name=?',(end,key,table))
            return {'archive_id':key,'table':table,'received':end,'duplicate':False}
    def _verify(self,c,b):
        key=b['archive_id'];cipher=archive_cipher();manifest=validate_manifest(json.loads(cipher.decrypt(b['manifest'].encode()))); refs=0
        if sha(canonical(manifest))!=b['manifest_sha256'] or manifest['source_sha256']!=b['source_sha256']:raise domain.Conflict('Манифест повреждён')
        for t in c.execute('SELECT * FROM archive_tables WHERE archive_id=? ORDER BY table_name',(key,)):
            expected=manifest['tables'].get(t['table_name'])
            if not expected or t['count']!=expected['count'] or t['sha256']!=expected['sha256'] or json.loads(t['columns_json'])!=expected['columns'] or t['received']!=t['count']:
                raise domain.Conflict('Не все таблицы переданы')
            h=hashlib.sha256();count=0
            for r in c.execute('SELECT idx,body,row_sha256,tid,server,nick,report_id,task_id,legacy_member_id FROM archive_rows WHERE archive_id=? AND table_name=? ORDER BY idx',(key,t['table_name'])):
                body=cipher.decrypt(r['body'].encode())
                if r['idx']!=count or sha(body)!=r['row_sha256']:raise domain.Conflict('Повреждена строка архива')
                data=json.loads(body)
                if row_body(data,expected['columns']).encode()!=body:raise domain.Conflict('Строка не соответствует манифесту')
                expected_meta=metadata(t['table_name'],data)
                if b['state']=='accepted':expected_meta=self._effective_meta(c,key,t['table_name'],expected_meta)
                if tuple(r[k] for k in ('tid','server','nick','report_id','task_id','legacy_member_id'))!=expected_meta:
                    raise domain.Conflict('Повреждены правила доступа к строке архива')
                h.update(body+b'\n');count+=1
                if t['table_name'] in ('report','upload'):refs+=attachment_refs(t['table_name'],data)
            if count!=t['count'] or h.hexdigest()!=t['sha256']:raise domain.Conflict('Контрольная сумма таблицы не совпала')
        if {r[0] for r in c.execute('SELECT table_name FROM archive_tables WHERE archive_id=?',(key,))}!=set(manifest['tables']):
            raise domain.Conflict('Неполный список таблиц')
        return refs
    def seal(self,key):
        with self.connect(True) as c:
            b=self._batch(c,key)
            refs=self._verify(c,b)
            if b['state']=='receiving':
                c.execute("UPDATE archive_batches SET state='sealed',sealed_at=?,attachment_refs_count=? WHERE archive_id=?",(int(time.time()),refs,key))
            return self._status(c,self._batch(c,key))
    def _effective_meta(self,c,key,table,meta):
        tid,srv,nick,rid,task,member_id=meta
        if table in REPORT_TABLES:parent,field,ref='report','report_id',rid
        elif table=='discipline_notice':parent,field,ref='discipline_task','task_id',task
        else:return meta
        if ref is None or member_id=='invalid-subject':return (None,None,None,rid,task,member_id)
        matches=c.execute(f'SELECT tid,server,nick,body,report_id,task_id,legacy_member_id FROM archive_rows WHERE archive_id=? AND table_name=? AND {field}=? LIMIT 2',(key,parent,ref)).fetchall()
        if len(matches)!=1:return (None,None,None,rid,task,member_id)
        p=matches[0]
        parent_meta=metadata(parent,json.loads(archive_cipher().decrypt(p['body'].encode())))
        if tuple(p[k] for k in ('tid','server','nick','report_id','task_id','legacy_member_id'))!=parent_meta:
            raise domain.Conflict('Повреждена связанная строка архива')
        if (tid is not None and tid!=p['tid']) or (srv is not None and srv!=p['server']) or (nick is not None and nick!=p['nick']):
            return (None,None,None,rid,task,member_id)
        return (p['tid'],p['server'],p['nick'],rid,task,member_id)
    def _scope_relations(self,c,key):
        cipher=archive_cipher()
        for table in sorted(REPORT_TABLES|{'discipline_notice'}):
            for r in c.execute('SELECT idx,body FROM archive_rows WHERE archive_id=? AND table_name=? ORDER BY idx',(key,table)):
                meta=metadata(table,json.loads(cipher.decrypt(r['body'].encode())))
                resolved=self._effective_meta(c,key,table,meta)
                c.execute('UPDATE archive_rows SET tid=?,server=?,nick=?,report_id=?,task_id=?,legacy_member_id=? WHERE archive_id=? AND table_name=? AND idx=?',(*resolved,key,table,r['idx']))
    def accept(self,key,h,user_id,confirm):
        if confirm is not True:raise ValueError('Требуется явное подтверждение архива')
        with self.connect(True) as c:
            b=self._batch(c,key)
            if b['manifest_sha256']!=digest(h) or b['state']=='receiving':raise domain.Conflict('Архив не прошёл контрольную проверку')
            refs=self._verify(c,b)
            if refs!=b['attachment_refs_count']:raise domain.Conflict('Количество ссылок на вложения не совпало')
            if b['state']!='accepted':
                self._scope_relations(c,key)
                c.execute("UPDATE archive_batches SET state='accepted',accepted_at=?,accepted_by=? WHERE archive_id=?",(int(time.time()),user_id,key))
            return self._status(c,self._batch(c,key))
    def receipt(self,key,*,accepted_only=False):
        with self.connect() as c:
            b=self._batch(c,key)
            if accepted_only and b['state']!='accepted':raise domain.Denied('Архив не принят')
            info=self._status(c,b)
            if b['state']=='accepted' and self._verify(c,b)!=b['attachment_refs_count']:raise domain.Conflict('Количество ссылок не совпало')
            return {'archive_id':key,'accepted':b['state']=='accepted','state':b['state'],
                'manifest_sha256':b['manifest_sha256'],'source_sha256':b['source_sha256'],
                'counts':{t:v['received'] for t,v in info['tables'].items()},'accepted_at':b['accepted_at'],
                'attachment_refs_count':b['attachment_refs_count'],'media_binaries_copied':False}
    def status(self,is_root=False):
        with self.connect() as c:
            query='SELECT * FROM archive_batches'+("" if is_root else " WHERE state='accepted'")+' ORDER BY created_at DESC,archive_id DESC LIMIT 100'
            if is_root:return [self._status(c,b) for b in c.execute(query)]
            return [{'archive_id':b['archive_id'],'state':'accepted','tables':sorted(set(VISIBLE)&{r[0] for r in c.execute('SELECT table_name FROM archive_tables WHERE archive_id=?',(b['archive_id'],))})} for b in c.execute(query)]
    def latest_accepted_id(self):
        with self.connect() as c:
            r=c.execute("SELECT archive_id FROM archive_batches WHERE state='accepted' ORDER BY accepted_at DESC,archive_id DESC LIMIT 1").fetchone()
            return r[0] if r else None
    def legacy_notification_keys(self):
        # Internal-only history bridge. Never returns raw history via an API.
        with self.connect() as c:
            batch=c.execute("SELECT archive_id FROM archive_batches WHERE state='accepted' ORDER BY accepted_at DESC,archive_id DESC LIMIT 1").fetchone()
            if not batch:return
            cipher=archive_cipher()
            for row in c.execute("SELECT body,row_sha256 FROM archive_rows WHERE archive_id=? AND table_name='notification_sent' ORDER BY idx",(batch[0],)):
                binary=cipher.decrypt(row['body'].encode())
                if sha(binary)!=row['row_sha256']:raise domain.Conflict('Повреждён журнал исторических уведомлений')
                value=json.loads(binary)
                yield value.get('event_key'),value.get('recipient')
    def max_report_id(self):
        with self.connect() as c:
            r=c.execute("SELECT MAX(r.report_id) FROM archive_rows r JOIN archive_batches b ON b.archive_id=r.archive_id WHERE r.table_name='report' AND b.state='accepted'").fetchone()
            return r[0] or 0
    def read(self,payload,*,is_root=False,tid=None,own=(),managed=(),managed_subjects=(),service=False,skip_report_ids=()):
        with self.connect() as c:
            key=payload.get('archive_id')
            if not key:
                b=c.execute("SELECT * FROM archive_batches WHERE state='accepted' ORDER BY accepted_at DESC,archive_id DESC LIMIT 1").fetchone()
                if not b:return {'archive_id':None,'table':payload.get('table'),'rows':[],'next_after':None,'tables':[]}
            else:b=self._batch(c,key)
            if b['state']!='accepted':raise domain.Denied('Архив ещё не принят')
            key=b['archive_id'];table=name(payload.get('table'))
            tables={r[0] for r in c.execute('SELECT table_name FROM archive_tables WHERE archive_id=?',(key,))}
            tables &= VISIBLE | (ROOT_HISTORY if is_root else frozenset())
            if table not in tables:raise domain.Denied('Раздел архива недоступен')
            limit=integer(payload.get('limit',25),100)
            if limit==0:raise ValueError('Некорректный лимит')
            after=payload.get('after')
            order=payload.get('order','asc')
            if order not in ('asc','desc'):raise ValueError('Некорректный порядок')
            after=(-1 if order=='asc' else 2**63-1) if after is None else integer(after,2**63-1)
            conditions=['archive_id=?','table_name=?','idx'+('>' if order=='asc' else '<')+'?'];args=[key,table,after]
            if not is_root:
                authorized=[]
                for subject_tid,subject_server,subject_nick in managed_subjects:
                    if subject_server in managed:
                        authorized.append('(tid=? AND server=? AND (nick=? OR nick IS NULL))')
                        args.extend([subject_tid,subject_server,subject_nick])
                if tid:
                    for member_server,member_nick in own:
                        # An exact verified Telegram ID and current verified profile
                        # are both required; blank historical nick allowed only
                        # with explicit server subject ID, never nickname alone.
                        authorized.append('(tid=? AND server=? AND (nick=? OR nick IS NULL))')
                        args.extend([tid,member_server,member_nick])
                if not authorized:return {'archive_id':key,'table':table,'rows':[],'next_after':None,'tables':sorted(tables)}
                conditions.append('('+' OR '.join(authorized)+')')
            requested_server=payload.get('server')
            if requested_server is not None:
                if requested_server=='unmapped' and is_root:conditions.append('server IS NULL')
                elif requested_server in SERVERS:conditions.append('server=?');args.append(requested_server)
                else:raise ValueError('Некорректный сервер архива')
            if payload.get('report_id') is not None:
                conditions.append('report_id=?');args.append(integer(payload['report_id']))
            if payload.get('member_telegram_id') is not None:
                conditions.append('tid=?');args.append(integer(payload['member_telegram_id']))
            query=payload.get('query','')
            if not isinstance(query,str) or len(query)>200:raise ValueError('Некорректный поиск')
            filters=read_filters(payload)
            cipher=archive_cipher();terms=query.casefold().split()
            # Payload is always encrypted, including operational tables. Filter
            # after decryption in bounded cursor batches, never persist raw text.
            sql='SELECT idx,body,row_sha256,tid,server,nick,report_id,task_id,legacy_member_id FROM archive_rows WHERE '+' AND '.join(conditions)+' ORDER BY idx '+order.upper()+' LIMIT 5001'
            rows=[];more=False;size=0;last=after;scanned=0
            for r in c.execute(sql,args):
                if scanned>=5000:more=True;break
                binary=cipher.decrypt(r['body'].encode())
                if sha(binary)!=r['row_sha256']:raise domain.Conflict('Повреждена строка архива')
                data=json.loads(binary);scanned+=1
                expected=self._effective_meta(c,key,table,metadata(table,data))
                if tuple(r[k] for k in ('tid','server','nick','report_id','task_id','legacy_member_id'))!=expected:
                    raise domain.Conflict('Повреждены правила доступа к строке архива')
                if table=='report' and data.get('id') in skip_report_ids:last=r['idx'];continue
                safe=safe_row(table,data,is_root,service=service)
                text=canonical(safe).decode().casefold()
                if not match_filters(data,filters) or any(t not in text for t in terms):
                    last=r['idx'];continue
                rb=len(canonical(safe))
                if len(rows)>=limit or (rows and size+rb>MAX_PAGE_BYTES):more=True;break
                rows.append({'index':r['idx'],'data':safe});size+=rb;last=r['idx']
            return {'archive_id':key,'table':table,'rows':rows,'next_after':last if more else None,'tables':sorted(tables)}
