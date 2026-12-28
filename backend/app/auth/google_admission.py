"""Optional, owner-reviewed Google Drive ACL admission gate.

Only exact configured staff spreadsheet, explicit named user permissions;
no group, domain, anyone/link grants, no role derivation, no raw ACL email
storage or presentation, no Drive writes. Existing manual policy/default
unchanged. Valid bounded snapshots expire; a failed/partial refresh denies
non-owner until a complete list is read again. No resident polling worker.
"""
from __future__ import annotations
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from threading import RLock
import hashlib,hmac,json,os,re,secrets,sqlite3,time
from urllib.parse import quote
from .permissions import normalize_email
from app.staff.credential_transfer import config as reader_config

TTL=300
RETRY=30
MAX_PAGES=100
READ_BUDGET=45
EMAIL=re.compile(r'[^\s@]+@[^\s@]+\.[^\s@]+')
ROLES={'owner','organizer','fileOrganizer','writer','commenter','reader'}
DRIVE_SCOPE='https://www.googleapis.com/auth/drive.metadata.readonly'
ERROR_MSG='Не удалось подтвердить полный список прямых прав доступа к таблице.'
DENIED_MSG='У вас нет доступа к таблице персонала.'
UNAVAILABLE_MSG='Проверка доступа к таблице персонала временно недоступна.'
SCHEMA="""
CREATE TABLE IF NOT EXISTS admission_mode(id INTEGER PRIMARY KEY CHECK(id=1),mode TEXT NOT NULL);
INSERT OR IGNORE INTO admission_mode VALUES(1,'manual');
CREATE TABLE IF NOT EXISTS admission_snapshot(kind TEXT PRIMARY KEY,body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS admission_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
"""
class AdmissionUnavailable(ValueError):
    def __init__(self,message=ERROR_MSG,code='incomplete_acl'):
        super().__init__(message);self.code=code
SAFE_MESSAGES={
    'drive_api_disabled':'Google Drive API не включён в проекте служебного аккаунта.',
    'acl_visibility':'Служебный аккаунт не может прочитать полный список прав таблицы.',
    'direct_unverified':'Google не подтвердил, что адресные разрешения добавлены непосредственно к таблице.',
    'incomplete_acl':ERROR_MSG,
}
def now_ts():return int(time.time())
def _secret():
    v=os.environ.get('STAFF_SHEET_ENCRYPTION_SECRET') or os.environ.get('AUTH_SESSION_SECRET')
    if not v:raise AdmissionUnavailable('Защищённое хранение списка недоступно')
    return v.encode('utf-8')
def _digest(label,value):
    return hmac.new(_secret(),(label+'\0'+value).encode(),hashlib.sha256).hexdigest()
def _canonical(v):return json.dumps(v,ensure_ascii=False,sort_keys=True,separators=(',',':'))
def _fingerprint(info,sheet):
    if not isinstance(sheet,str) or not re.fullmatch(r'[A-Za-z0-9_-]{20,128}',sheet):raise AdmissionUnavailable('Источник не настроен')
    if not isinstance(info,dict) or info.get('type')!='service_account' or info.get('token_uri')!='https://oauth2.googleapis.com/token' or info.get('universe_domain','googleapis.com')!='googleapis.com':
        raise AdmissionUnavailable('Источник не настроен')
    if not isinstance(info.get('client_email'),str) or not isinstance(info.get('private_key_id'),str):raise AdmissionUnavailable('Источник не настроен')
    return _digest('source',_canonical([sheet,info['client_email'],info['private_key_id']]))

def read_acl(info,sheet,now=None):
    """Drive metadata only, exact resource, all pages, explicit direct users.
    Missing attribution on a named user (except MyDrive owner) is not proof of
    direct sharing: fail closed rather than silently accepting an inherited ACL.
    A reader service account/disabled Drive API may not have visibility; preview
    then remains invalid and manual admission stays untouched.
    """
    now=now_ts() if now is None else now
    fingerprint=_fingerprint(info,sheet)
    deadline=time.monotonic()+READ_BUDGET
    try:
        from google.oauth2.service_account import Credentials
        from google.auth.transport.requests import AuthorizedSession
        credentials=Credentials.from_service_account_info(info,scopes=[DRIVE_SCOPE])
        url='https://www.googleapis.com/drive/v3/files/'+quote(sheet,safe='')
        hashes=set();seen=set();tokens=set();ignored=0;expiry=now+TTL;owner_seen=False;page_token=None
        with AuthorizedSession(credentials) as session:
            def read(u,params):
                remaining=deadline-time.monotonic()
                if remaining<=0:raise AdmissionUnavailable(ERROR_MSG)
                r=session.get(u,params=params,timeout=min(12,remaining),max_allowed_time=remaining,allow_redirects=False)
                if time.monotonic()>=deadline:raise AdmissionUnavailable(ERROR_MSG)
                if r.status_code!=200:
                    code='acl_visibility' if r.status_code in (401,403,404) else 'incomplete_acl'
                    try:
                        err=r.json().get('error',{})
                        reasons={e.get('reason') for e in err.get('errors',[]) if isinstance(e,dict)}
                        reasons.update(e.get('reason') for e in err.get('details',[]) if isinstance(e,dict))
                        if reasons&{'accessNotConfigured','SERVICE_DISABLED','serviceDisabled'}:code='drive_api_disabled'
                    except Exception:pass
                    raise AdmissionUnavailable(SAFE_MESSAGES[code],code)
                d=r.json()
                if not isinstance(d,dict):raise AdmissionUnavailable(ERROR_MSG)
                return d
            file=read(url,{'fields':'id,mimeType,trashed,driveId','supportsAllDrives':'true'})
            if file.get('id')!=sheet or file.get('mimeType')!='application/vnd.google-apps.spreadsheet' or file.get('trashed') is not False:
                raise AdmissionUnavailable(ERROR_MSG)
            for _ in range(MAX_PAGES):
                params={'pageSize':100,'supportsAllDrives':'true',
                    'fields':'nextPageToken,permissions(id,type,emailAddress,role,deleted,pendingOwner,expirationTime,view,permissionDetails(permissionType,role,inherited))'}
                if page_token:params['pageToken']=page_token
                page=read(url+'/permissions',params)
                entries=page.get('permissions')
                if not isinstance(entries,list):raise AdmissionUnavailable(ERROR_MSG)
                for p in entries:
                    if not isinstance(p,dict) or not isinstance(p.get('id'),str) or not p['id'] or p['id'] in seen:
                        raise AdmissionUnavailable(ERROR_MSG)
                    seen.add(p['id'])
                    typ=p.get('type')
                    if typ not in ('user','group','domain','anyone'):raise AdmissionUnavailable(ERROR_MSG)
                    if typ!='user' or p.get('deleted') is True or p.get('pendingOwner') is True or p.get('view'):
                        ignored+=1;continue
                    role=p.get('role')
                    if role not in ROLES:raise AdmissionUnavailable(ERROR_MSG)
                    email=normalize_email(p.get('emailAddress','') if isinstance(p.get('emailAddress'),str) else '')
                    if not EMAIL.fullmatch(email) or len(email)>320:raise AdmissionUnavailable(ERROR_MSG)
                    if email==normalize_email(info['client_email']):
                        if role=='owner':owner_seen=True
                        ignored+=1;continue
                    # Explicitly inherited-only entries never grant admission.
                    # MyDrive owner is a directly attributable user even if
                    # Google omits shared-drive permissionDetails.
                    details=p.get('permissionDetails')
                    if details is None and role=='owner' and not file.get('driveId'):owner_seen=True
                    elif not isinstance(details,list) or not details or not all(isinstance(d,dict) and type(d.get('inherited')) is bool and d.get('permissionType') in ('file','member') and d.get('role') in ROLES for d in details):
                        raise AdmissionUnavailable(SAFE_MESSAGES['direct_unverified'],'direct_unverified')
                    elif not any(d['inherited'] is False and d.get('permissionType')=='file' and d.get('role') in ROLES for d in details):
                        ignored+=1;continue
                    elif role=='owner':owner_seen=True
                    if p.get('expirationTime'):
                        stamp=datetime.fromisoformat(p['expirationTime'].replace('Z','+00:00'))
                        if stamp.tzinfo is None:raise AdmissionUnavailable(ERROR_MSG)
                        until=int(stamp.timestamp())
                        if until<=now:ignored+=1;continue
                        expiry=min(expiry,until)
                    # Service account itself is not a human Google signin account.
                    if email==normalize_email(info['client_email']):ignored+=1;continue
                    hashes.add(_digest('email',email))
                next_token=page.get('nextPageToken')
                if next_token is None:break
                if not isinstance(next_token,str) or not next_token or next_token in tokens:raise AdmissionUnavailable(ERROR_MSG)
                tokens.add(next_token);page_token=next_token
            else:raise AdmissionUnavailable(ERROR_MSG)
        if time.monotonic()>=deadline or not file.get('driveId') and not owner_seen:raise AdmissionUnavailable(ERROR_MSG)
        body={'source':fingerprint,'emails':sorted(hashes),'allowed_count':len(hashes),'ignored_count':ignored,
              'checked_at':now,'expires_at':expiry,'status':'valid'}
        return {**body,'preview_hash':_digest('preview',_canonical(body))}
    except AdmissionUnavailable:raise
    except Exception:raise AdmissionUnavailable(ERROR_MSG) from None

class AuthDatabaseMode:
    """Independent durable mode. No row means the feature has never been
    configured; an unreadable DB/invalid row is never equivalent to manual."""
    def __init__(self,auth_service):self.auth_service=auth_service
    def load(self):
        from app.auth.database import AdmissionModeRecord
        self.auth_service.ensure_connected()
        with self.auth_service._require_session_factory()() as db:
            row=db.get(AdmissionModeRecord,1)
            if row is None:return None
            if row.mode not in ('manual','google_sheet'):raise AdmissionUnavailable('Некорректный режим допуска')
            return row.mode
    def set(self,mode):
        if mode not in ('manual','google_sheet'):raise ValueError('Некорректный режим')
        from app.auth.database import AdmissionModeRecord
        from sqlalchemy.exc import IntegrityError
        self.auth_service.ensure_connected()
        # Row-lock existing record; a concurrent first insert cannot bypass
        # a change. The losing owner request must re-preview/retry.
        with self.auth_service._require_session_factory()() as db:
            row=db.get(AdmissionModeRecord,1,with_for_update=True)
            if row is None:db.add(AdmissionModeRecord(id=1,mode=mode))
            else:row.mode=mode
            try:db.commit()
            except IntegrityError:raise AdmissionUnavailable('Режим допуска изменился; повторите проверку') from None

class GoogleAdmissionStore:
    def __init__(self,path:Path,credential_path:Path,*,reader=None,clock=None,mode_store=None):
        self.path=Path(path);self.credential_path=Path(credential_path);self.reader=reader or read_acl;self.clock=clock or now_ts;self.lock=RLock()
        self.mode_store=mode_store
    def volume_ok(self):
        if not any(os.environ.get(k) for k in ('RAILWAY_PROJECT_ID','RAILWAY_SERVICE_ID','RAILWAY_ENVIRONMENT')):return True
        volume=Path(os.environ.get('RAILWAY_VOLUME_MOUNT_PATH') or '/data').resolve()
        return volume.is_dir() and self.path.resolve().is_relative_to(volume)
    @contextmanager
    def connect(self,write=False):
        if not self.volume_ok():raise AdmissionUnavailable('Диск настроек недоступен')
        self.path.parent.mkdir(parents=True,exist_ok=True)
        c=sqlite3.connect(self.path,timeout=15);c.row_factory=sqlite3.Row
        try:
            c.execute('PRAGMA journal_mode=WAL');c.execute('PRAGMA synchronous=FULL');c.executescript(SCHEMA)
            if write:c.execute('BEGIN IMMEDIATE')
            yield c
            if write:c.commit()
        except BaseException:
            if write:c.rollback()
            raise
        finally:c.close()
    def _mode_state(self):
        # Distinguish an actual Google mode from a fail-closed sentinel;
        # never use a still-valid cache when the authority cannot be read.
        if not self.volume_ok():return 'google_sheet',False
        if self.mode_store is not None:
            try:authority=self.mode_store.load()
            except Exception:return 'google_sheet',False
            if authority is not None:return authority,True
        if not self.path.is_file():return 'manual',True # true first-time setup
        try:
            with self.connect() as c:
                v=c.execute('SELECT mode FROM admission_mode WHERE id=1').fetchone()[0]
                if v not in ('manual','google_sheet'):return 'google_sheet',False
                # A local Google marker without an auth DB record may be an
                # interrupted activation or a lost authority. Only the owner
                # may explicitly select manual and verify a new mode.
                if v=='google_sheet' and self.mode_store is not None:return v,False
                return v,True
        except Exception:return 'google_sheet',False
    def mode(self):return self._mode_state()[0]
    def _config(self):
        cfg=reader_config(self.credential_path)
        if not cfg:raise AdmissionUnavailable('Источник Google не подключён')
        info,sheet=cfg;return info,sheet,_fingerprint(info,sheet)
    def _get(self,c,kind):
        r=c.execute('SELECT body FROM admission_snapshot WHERE kind=?',(kind,)).fetchone()
        return json.loads(r[0]) if r else None
    def _put(self,c,kind,body):
        c.execute('INSERT INTO admission_snapshot VALUES(?,?) ON CONFLICT(kind) DO UPDATE SET body=excluded.body',(kind,_canonical(body)))
    def _meta(self,c,key,default):
        r=c.execute('SELECT value FROM admission_meta WHERE key=?',(key,)).fetchone()
        return r[0] if r else default
    def _set(self,c,key,value):
        c.execute('INSERT INTO admission_meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',(key,str(value)))
    def _state(self,body,fingerprint,now):
        if not fingerprint:return 'unconfigured'
        if not body:return 'unchecked'
        if not isinstance(body,dict) or body.get('status')!='valid' or type(body.get('expires_at')) is not int:return 'error'
        if body.get('source')!=fingerprint or now>=body['expires_at']:return 'expired'
        return 'valid'
    def status(self):
        now=self.clock();mode,verified=self._mode_state();fingerprint=None
        try:_,_,fingerprint=self._config()
        except Exception:pass
        body=None
        if self.path.is_file():
            try:
                with self.connect() as c:body=self._get(c,'active' if mode=='google_sheet' else 'preview')
            except Exception:body={'status':'error'}
        status=self._state(body,fingerprint,self.clock()) if verified else 'error'
        result={'configured':bool(fingerprint),'valid':status=='valid','status':status,
                'checked_at':(body or {}).get('checked_at'),'expires_at':(body or {}).get('expires_at'),
                'allowed_count':(body or {}).get('allowed_count') if status=='valid' else None,
                'ignored_count':(body or {}).get('ignored_count') if status=='valid' else None}
        if status in ('error','unconfigured','expired'):
            code=(body or {}).get('error_code','incomplete_acl')
            result['message']=SAFE_MESSAGES.get(code,ERROR_MSG)
            if status=='error':result['error_code']=code if code in SAFE_MESSAGES else 'incomplete_acl'
        return {'mode':mode,'google':result}
    def _fresh_fingerprint(self):
        try:return self._config()[2]
        except Exception:return None
    def _valid_body(self,body,fingerprint,now):
        if not isinstance(body,dict) or self._state(body,fingerprint,now)!='valid':return False
        emails=body.get('emails')
        return (isinstance(emails,list) and all(isinstance(h,str) and re.fullmatch(r'[0-9a-f]{64}',h) for h in emails)
                and len(set(emails))==len(emails)==body.get('allowed_count')
                and type(body.get('checked_at')) is int and type(body.get('expires_at')) is int
                and body['checked_at']<=now<body['expires_at']<=body['checked_at']+TTL
                and isinstance(body.get('preview_hash'),str)
                and hmac.compare_digest(body['preview_hash'],_digest('preview',_canonical({k:v for k,v in body.items() if k!='preview_hash'}))))
    def _refresh(self,kind,*,force=False):
        with self.lock:
            # Both wall clock and configured source must be acquired AFTER
            # waiting for a competing refresh. No caller-supplied timestamp.
            now=self.clock()
            try:info,sheet,fingerprint=self._config()
            except Exception:info=sheet=fingerprint=None
            with self.connect(True) as c:
                current=self._get(c,kind)
                now=self.clock()
                if not force and self._valid_body(current,fingerprint,now):
                    if fingerprint!=self._fresh_fingerprint():raise AdmissionUnavailable(UNAVAILABLE_MSG)
                    return current
                if not force and (now<int(self._meta(c,'retry:'+kind,'0')) or now<int(self._meta(c,'lease:'+kind,'0'))):
                    raise AdmissionUnavailable(UNAVAILABLE_MSG)
                lease=secrets.token_hex(16)
                if now<int(self._meta(c,'lease:'+kind,'0')):raise AdmissionUnavailable(UNAVAILABLE_MSG)
                self._set(c,'lease:'+kind,now+READ_BUDGET+30);self._set(c,'token:'+kind,lease)
            started=time.monotonic()
            try:
                if not fingerprint:raise AdmissionUnavailable(ERROR_MSG)
                body=self.reader(info,sheet,now)
                completed=self.clock()
                if time.monotonic()-started>READ_BUDGET or completed-now>READ_BUDGET or fingerprint!=self._fresh_fingerprint() or not self._valid_body(body,fingerprint,completed):
                    raise AdmissionUnavailable(ERROR_MSG)
            except Exception as exc:
                completed=self.clock();code=getattr(exc,'code','incomplete_acl')
                body={'source':fingerprint,'status':'error','checked_at':completed,'expires_at':completed,'error_code':code if code in SAFE_MESSAGES else 'incomplete_acl'}
            # Recheck source/mode and actual expiry after the network call and
            # after reacquiring the cache write lock. Expired permissions are
            # never briefly accepted on the originating request.
            active_ok=kind!='active' or self._mode_state()==('google_sheet',True)
            with self.connect(True) as c:
                if self._meta(c,'token:'+kind,'')!=lease:raise AdmissionUnavailable(UNAVAILABLE_MSG)
                completed=self.clock()
                if body['status']=='valid' and (not active_ok or not self._valid_body(body,self._fresh_fingerprint(),completed)):
                    body={'source':fingerprint,'status':'error','checked_at':completed,'expires_at':completed,'error_code':'incomplete_acl'}
                self._put(c,kind,body);self._set(c,'lease:'+kind,0);self._set(c,'retry:'+kind,completed+RETRY if body['status']!='valid' else 0)
            if body['status']!='valid' or not self._valid_body(body,self._fresh_fingerprint(),self.clock()):
                raise AdmissionUnavailable(ERROR_MSG)
            return body
    def preview(self):
        kind='active' if self.mode()=='google_sheet' else 'preview'
        try:body=self._refresh(kind,force=True)
        except AdmissionUnavailable:return {**self.status(),'preview_hash':None}
        status=self.status()
        return {**status,'preview_hash':body['preview_hash'] if status['google']['valid'] else None}
    def apply(self,payload):
        if payload.get('mode')=='manual':
            if set(payload)-{'mode'}:raise ValueError('Некорректный режим')
            with self.lock:
                # The durable authority is the last/explicit change. Even
                # if the volume/cache disappeared, owner can restore manual.
                if self.mode_store is not None:self.mode_store.set('manual')
                if self.volume_ok():
                    try:
                        with self.connect(True) as c:
                            c.execute("UPDATE admission_mode SET mode='manual' WHERE id=1")
                            self._set(c,'token:active','');self._set(c,'lease:active',0);self._set(c,'retry:active',0)
                    except Exception:
                        if self.mode_store is None:raise
                elif self.mode_store is None:raise AdmissionUnavailable(ERROR_MSG)
            return self.status()
        if set(payload)-{'mode','preview_hash','confirm'} or payload.get('mode')!='google_sheet' or payload.get('confirm') is not True or not isinstance(payload.get('preview_hash'),str):
            raise ValueError('Сначала подтвердите список Google')
        with self.lock:
            current_mode=self.mode()
            kind='active' if current_mode=='google_sheet' else 'preview'
            with self.connect() as c:old=self._get(c,kind)
            now=self.clock()
            try:info,sheet,fingerprint=self._config()
            except Exception:raise AdmissionUnavailable(ERROR_MSG) from None
            if not self._valid_body(old,fingerprint,now) or not hmac.compare_digest(str(old.get('preview_hash','')),payload['preview_hash']):
                raise AdmissionUnavailable('Предпросмотр устарел; повторите проверку')
            started=time.monotonic()
            try:fresh=self.reader(info,sheet,now)
            except Exception:raise AdmissionUnavailable(ERROR_MSG) from None
            completed=self.clock()
            if time.monotonic()-started>READ_BUDGET or completed-now>READ_BUDGET or self._fresh_fingerprint()!=fingerprint or not self._valid_body(old,fingerprint,completed) or not self._valid_body(fresh,fingerprint,completed) or old['emails']!=fresh['emails'] or old['ignored_count']!=fresh['ignored_count']:
                raise AdmissionUnavailable('Список доступа изменился или устарел; повторите проверку')
            with self.connect(True) as c:
                latest=self._get(c,kind)
                checked=self.clock()
                if not latest or latest.get('preview_hash')!=old['preview_hash'] or checked<int(self._meta(c,'lease:active','0')) or self._fresh_fingerprint()!=fingerprint or not self._valid_body(old,fingerprint,checked) or not self._valid_body(fresh,fingerprint,checked):
                    raise AdmissionUnavailable('Предпросмотр изменился')
                self._put(c,'active',fresh)
                # No authority grant before the full cache is persisted.
                c.execute("UPDATE admission_mode SET mode='google_sheet' WHERE id=1") # redundant cache copy; auth DB is authority
            if self.mode_store is not None:
                if not self._valid_body(fresh,self._fresh_fingerprint(),self.clock()):raise AdmissionUnavailable('Предпросмотр устарел')
                self.mode_store.set('google_sheet')
        return self.status()
    def refresh_if_due(self):
        mode,verified=self._mode_state()
        if not verified:return 'unavailable'
        if mode!='google_sheet':return 'manual'
        try:self._refresh('active');return 'valid'
        except Exception:return 'unavailable'
    def decision(self,user):
        # Caller passes a server-authenticated Google account, not request data.
        if user.get('is_root_admin'):return True,None
        mode,verified=self._mode_state()
        if not verified:return False,'personnel_sheet_unavailable'
        if mode!='google_sheet':return None,None
        email=normalize_email(str(user.get('email') or ''))
        if not EMAIL.fullmatch(email):return False,'not_in_personnel_sheet'
        try:
            body=self._refresh('active')
            # Final check on current real time/source and authoritative mode;
            # even a lock/network delay after refresh cannot grant stale rights.
            if self._mode_state()!=('google_sheet',True) or not self._valid_body(body,self._fresh_fingerprint(),self.clock()):
                return False,'personnel_sheet_unavailable'
            allowed=_digest('email',email) in body['emails']
            if allowed and self.clock()>=body['expires_at']:return False,'personnel_sheet_unavailable'
        except Exception:return False,'personnel_sheet_unavailable'
        # A concurrent owner switch to manual is handled by AccessControlStore
        # on the following request; never grant based on an expired Google list.
        return allowed,None if allowed else 'not_in_personnel_sheet'
