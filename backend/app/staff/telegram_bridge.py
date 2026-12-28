"""Private, site-owned staff Telegram bridge persistence and hourly sync.

No Telegram or Google writes are performed here. The bot cron wakes the site
once per hour, then drains a durable, leased outbox. All staff state and outbox
bookkeeping share the personnel SQLite transaction; no separate process.
"""
from __future__ import annotations

from contextlib import contextmanager
from datetime import datetime, date, time as dtime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
import hashlib
import heapq
import json
import re
import secrets
import sqlite3
import time
from typing import Any, Callable

from . import store as domain, bindings, source

SERVER_NAMES={'hitech':'HiTech','hitech-mobile':'HiTech-Mobile'}
SERVER_IDS={v:k for k,v in SERVER_NAMES.items()}
FIELD_NAMES={'role':'Должность','started':'Дата назначения','warnings':'Выговоры','oral':'Устники',
             'plus':'+Дни','minus':'−Дни','balance':'Dark Coin','active':'В составе'}
SYNC_FIELDS=tuple(FIELD_NAMES)
MAX_BATCH=50
CODE_TTL=600
SYSTEM_ACTOR={'email':'system:staff-telegram-sync','permissions':[]}
ATTENDANCE_LIMITS=dict(zip(source.ROLES[:5],(5,7,14,20,11)))
ZONE='Europe/Berlin'

SCHEMA="""
CREATE TABLE IF NOT EXISTS staff_tg_links (
 telegram_id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL UNIQUE,
 linked_at INTEGER NOT NULL, notifications_enabled INTEGER NOT NULL DEFAULT 0,
 zone TEXT NOT NULL DEFAULT 'Europe/Berlin', quiet_start TEXT NOT NULL DEFAULT '',
 quiet_end TEXT NOT NULL DEFAULT '', origin TEXT NOT NULL DEFAULT 'site-code');
CREATE TABLE IF NOT EXISTS staff_tg_codes (
 code_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL,
 notifications_enabled INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS staff_tg_code_expiry ON staff_tg_codes(expires);
CREATE TABLE IF NOT EXISTS staff_tg_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS staff_tg_seen (event_id TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS staff_tg_seen_requests (request_id TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS staff_tg_migration_batches (
 batch_key TEXT PRIMARY KEY, digest TEXT NOT NULL, payload TEXT NOT NULL,
 candidate_count INTEGER NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS staff_tg_migration_expiry ON staff_tg_migration_batches(expires_at);
CREATE TABLE IF NOT EXISTS staff_tg_legacy_reports (
 telegram_id INTEGER NOT NULL, member_id TEXT NOT NULL, legacy_report_id INTEGER NOT NULL,
 site_request_id TEXT NOT NULL UNIQUE, PRIMARY KEY(telegram_id,member_id,legacy_report_id));
CREATE TABLE IF NOT EXISTS staff_tg_source_members (member_id TEXT PRIMARY KEY, fields TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS staff_tg_source_logs (event_id TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS staff_tg_report_numbers(
 request_id TEXT PRIMARY KEY, number INTEGER NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS staff_tg_request_evidence(
 request_id TEXT PRIMARY KEY, member_id TEXT NOT NULL, sealed TEXT NOT NULL, count INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS staff_tg_mutations (
 actor TEXT NOT NULL, idem TEXT NOT NULL, digest TEXT NOT NULL, revision INTEGER NOT NULL,
 result_id TEXT, created_at INTEGER NOT NULL, PRIMARY KEY(actor,idem));
CREATE TABLE IF NOT EXISTS staff_tg_outbox (
 id INTEGER PRIMARY KEY AUTOINCREMENT, event_id TEXT NOT NULL, member_id TEXT NOT NULL,
 telegram_id INTEGER NOT NULL, user_id INTEGER NOT NULL, payload TEXT NOT NULL,
 available_at INTEGER NOT NULL, lease_token TEXT, lease_until INTEGER,
 attempts INTEGER NOT NULL DEFAULT 0, delivered_at INTEGER, cancelled_at INTEGER,
 UNIQUE(event_id,telegram_id,user_id));
CREATE INDEX IF NOT EXISTS staff_tg_ready ON staff_tg_outbox(delivered_at,cancelled_at,available_at,lease_until,id);
CREATE INDEX IF NOT EXISTS staff_tg_recipient ON staff_tg_outbox(telegram_id,user_id,delivered_at,cancelled_at);
CREATE TABLE IF NOT EXISTS staff_tg_jobs (
 kind TEXT NOT NULL, member_id TEXT NOT NULL, period TEXT NOT NULL,
 result TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY(kind,member_id,period));
CREATE TABLE IF NOT EXISTS staff_business_tasks(
 id TEXT PRIMARY KEY, kind TEXT NOT NULL, member_id TEXT NOT NULL, week_start TEXT NOT NULL,
 week_end TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', version INTEGER NOT NULL DEFAULT 0,
 online_ms INTEGER,suggested_dc INTEGER,amount_dc INTEGER,edit_reason TEXT NOT NULL DEFAULT '',
 created_at INTEGER NOT NULL,completed_at INTEGER,reviewed_by TEXT,
 UNIQUE(kind,member_id,week_start));
CREATE INDEX IF NOT EXISTS staff_business_tasks_status ON staff_business_tasks(kind,status,week_start,member_id);
CREATE TABLE IF NOT EXISTS staff_business_top(
 end_day TEXT PRIMARY KEY,body TEXT NOT NULL,computed_at INTEGER NOT NULL,roster_digest TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS staff_business_dedup(event_key TEXT NOT NULL,telegram_id INTEGER NOT NULL,PRIMARY KEY(event_key,telegram_id));
CREATE TABLE IF NOT EXISTS staff_tg_observations (
 member_id TEXT NOT NULL, day TEXT NOT NULL, online_ms INTEGER NOT NULL, observed_at INTEGER NOT NULL,
 PRIMARY KEY(member_id,day));
CREATE TABLE IF NOT EXISTS staff_tg_attendance (
 member_id TEXT NOT NULL, day TEXT NOT NULL, position TEXT NOT NULL, role TEXT NOT NULL,
 online_ms INTEGER NOT NULL, exempt INTEGER NOT NULL, shortfall INTEGER NOT NULL, oral INTEGER NOT NULL,
 PRIMARY KEY(member_id,day));
CREATE INDEX IF NOT EXISTS staff_tg_attendance_position ON staff_tg_attendance(member_id,position,day);
"""

def now_ts():return int(time.time())
def state_read(c):
    return json.loads(c.execute('SELECT body FROM personnel_state WHERE id=1').fetchone()[0])
def state_write(c,s):
    c.execute('UPDATE personnel_state SET body=? WHERE id=1',(json.dumps(s,ensure_ascii=False,separators=(',',':')),))
def meta(c,k,default=None):
    row=c.execute('SELECT value FROM staff_tg_meta WHERE key=?',(k,)).fetchone()
    return row[0] if row else default
def setmeta(c,k,v):
    c.execute('INSERT INTO staff_tg_meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',(k,str(v)))
def code_hash(code):return hashlib.sha256(code.encode()).hexdigest()

def validate_telegram(value):
    # Telegram real private-user IDs are positive integers; usernames/chat IDs are never identities.
    if type(value) is not int or not 1<=value<=2**53-1:raise ValueError('Некорректный Telegram ID')
    return value

def clean_server(server_id):
    if server_id not in SERVER_NAMES:raise ValueError('Укажите точный сервер')
    return SERVER_NAMES[server_id]

def validate_idempotency(value):
    if not isinstance(value,str) or not re.fullmatch(r'[A-Za-z0-9._:\-]{1,160}',value):
        raise ValueError('Требуется стабильный ключ операции')
    return value

def utc_time(value):
    try:
        dt=datetime.fromisoformat(str(value))
        if dt.tzinfo is None:return None
        return int(dt.timestamp())
    except (ValueError,TypeError,OverflowError):return None

def validate_quiet(zone,start,end):
    try:ZoneInfo(zone)
    except (ZoneInfoNotFoundError,TypeError,ValueError):raise ValueError('Некорректный часовой пояс') from None
    if start==end=='':return (zone,'','')
    if not all(isinstance(v,str) and re.fullmatch(r'(?:[01]\d|2[0-3]):[0-5]\d',v) for v in (start,end)) or start==end:
        raise ValueError('Укажите различающиеся часы покоя ЧЧ:ММ или пустые поля')
    return zone,start,end

def quiet_until(link,now):
    if not link['quiet_start'] or not link['quiet_end']:return now
    zone=ZoneInfo(link['zone']);local=datetime.fromtimestamp(now,zone)
    start=dtime.fromisoformat(link['quiet_start']);end=dtime.fromisoformat(link['quiet_end'])
    today=local.date();clock=local.time().replace(tzinfo=None)
    if start<end:
        if not start<=clock<end:return now
        target=today
    else:
        if clock>=start:target=today+timedelta(days=1)
        elif clock<end:target=today
        else:return now
    return max(now,int(datetime.combine(target,end,tzinfo=zone).timestamp()))

def normalize_evidence(value):
    if value is None:return []
    if not isinstance(value,list) or len(value)>200:raise ValueError('Не более 200 вложений')
    out=[]
    for item in value:
        if not isinstance(item,dict) or set(item)-{'kind','file_id','caption'}:raise ValueError('Некорректное вложение')
        kind=item.get('kind');file_id=item.get('file_id');caption=item.get('caption','')
        if kind not in ('photo','video','document','link') or not isinstance(caption,str) or len(caption)>4096 or not isinstance(file_id,str) or not 1<=len(file_id)<=2048:
            raise ValueError('Некорректное вложение')
        if kind=='link':
            from urllib.parse import urlparse
            u=urlparse(file_id)
            if u.scheme!='https' or not u.hostname or u.username or u.password:raise ValueError('Вложение-ссылка должно быть HTTPS')
        elif not re.fullmatch(r'[A-Za-z0-9_\-]+',file_id):raise ValueError('Некорректная ссылка Telegram')
        out.append({'kind':kind,'file_id':file_id,'caption':caption})
    return out

def read_evidence(database,user,server,request_id):
    from .telegram_archive import archive_cipher
    if not isinstance(request_id,str) or not re.fullmatch(r'[A-Za-z0-9:_-]{1,160}',request_id):raise ValueError('Некорректная заявка')
    with database.reader() as c:
        s=state_read(c);req=s['requests'].get(request_id)
        p=s['members'].get(req.get('member_id')) if req else None
        own,managed=domain.scope(s,user)
        if not p or p['server']!=server or not (domain.root(user) or p['id'] in own or (server in managed and domain.permitted(user,'staff:review'))):
            raise domain.Denied('Нет доступа к вложениям')
        row=c.execute('SELECT * FROM staff_tg_request_evidence WHERE request_id=? AND member_id=?',(request_id,p['id'])).fetchone()
        attachments=json.loads(archive_cipher().decrypt(row['sealed'].encode())) if row else []
        return {'request_id':request_id,'attachments':attachments,'count':len(attachments)}

def member_adjust(s,user,value):
    if not domain.root(user):raise domain.Denied('Только владелец сайта может корректировать досье вручную')
    p=s['members'].get(value.get('member_id'))
    fields=value.get('fields');reason=str(value.get('reason') or '').strip()
    allowed={'role','started','plus','minus','warnings','oral'}
    if not p or not p.get('active') or not isinstance(fields,dict) or not fields or set(fields)-allowed or not reason or len(reason)>2000:
        raise ValueError('Укажите допустимые поля и причину корректировки')
    for key,v in fields.items():
        if key=='role':
            if v not in domain.ROLES:raise ValueError('Некорректная должность')
        elif key=='started':
            if not isinstance(v,str) or (v and (date.fromisoformat(v).isoformat()!=v or date.fromisoformat(v)>datetime.now(ZoneInfo(ZONE)).date())):
                raise ValueError('Некорректная дата назначения')
        elif key in ('plus','minus'):
            if v is not None and (type(v) is not int or not 0<=v<=1_000_000):raise ValueError('Некорректное количество дней')
        elif type(v) is not int or not 0<=v<=(2 if key=='oral' else 1_000_000):
            raise ValueError('Некорректное взыскание')
    before={k:p.get(k) for k in (*sorted(fields),'balance')}
    old_role=p.get('role');p.update(fields)
    if old_role!=p.get('role') and p['role']=='Админ':
        p['balance']=0
    after={k:p.get(k) for k in before}
    if before==after:raise ValueError('Нет изменений')
    description='; '.join(f"{FIELD_NAMES.get(k,k)}: {before[k]} → {after[k]}" for k in before if before[k]!=after[k])
    domain.add_event(s,p,user,'Корректировка досье',f'{description} · {reason}',before=before,after=after)

class BridgeStore:
    def __init__(self,path:Path):
        self.path=Path(path);self.personnel=domain.Store(self.path)
    def connect(self):
        c=self.personnel.connect()
        c.row_factory=sqlite3.Row
        c.executescript(SCHEMA)
        return c
    @contextmanager
    def transaction(self):
        c=self.connect()
        try:
            c.execute('BEGIN IMMEDIATE')
            yield c
            c.commit()
        except BaseException:
            c.rollback();raise
        finally:c.close()
    @contextmanager
    def reader(self):
        c=self.connect()
        try:yield c
        finally:c.close()
    def event_baseline(self,c,s):
        if meta(c,'notification_baseline') is None:
            c.executemany('INSERT OR IGNORE INTO staff_tg_seen(event_id) VALUES(?)',((eid,) for eid in s['events']))
            setmeta(c,'notification_baseline','1')
        if meta(c,'request_notification_baseline') is None:
            c.executemany('INSERT OR IGNORE INTO staff_tg_seen_requests VALUES(?)',((rid,) for rid in s['requests']))
            setmeta(c,'request_notification_baseline','1')
    def start_link(self,user_id,notifications,now=None):
        now=now_ts() if now is None else now
        token=secrets.token_urlsafe(24)
        with self.transaction() as c:
            self.event_baseline(c,state_read(c))
            if c.execute('SELECT 1 FROM staff_tg_links WHERE user_id=?',(user_id,)).fetchone():
                raise domain.Conflict('Аккаунт уже связан с Telegram; сначала отвяжите его')
            c.execute('DELETE FROM staff_tg_codes WHERE expires<=? OR user_id=?',(now,user_id))
            c.execute('INSERT INTO staff_tg_codes VALUES(?,?,?,?)',(code_hash(token),user_id,now+CODE_TTL,int(notifications)))
        return {'code':token,'expires_at':now+CODE_TTL}
    def peek_code(self,code,now=None):
        now=now_ts() if now is None else now
        if not isinstance(code,str) or len(code)>80 or len(code)<20:raise ValueError('Код недействителен')
        with self.reader() as c:
            r=c.execute('SELECT user_id FROM staff_tg_codes WHERE code_hash=? AND expires>?',(code_hash(code),now)).fetchone()
            if not r:raise domain.Denied('Код просрочен или недействителен')
            return r['user_id']
    def consume_code(self,telegram_id,code,user_id,now=None):
        now=now_ts() if now is None else now
        with self.transaction() as c:
            row=c.execute('SELECT * FROM staff_tg_codes WHERE code_hash=? AND expires>?',(code_hash(code),now)).fetchone()
            if not row or row['user_id']!=user_id:raise domain.Denied('Код просрочен или недействителен')
            if c.execute('SELECT 1 FROM staff_tg_links WHERE user_id=? OR telegram_id=?',(user_id,telegram_id)).fetchone():
                raise domain.Conflict('Один из аккаунтов уже связан; сначала отвяжите его')
            c.execute('INSERT INTO staff_tg_links(telegram_id,user_id,linked_at,notifications_enabled) VALUES(?,?,?,?)',
                      (telegram_id,user_id,now,row['notifications_enabled']))
            c.execute('DELETE FROM staff_tg_codes WHERE user_id=?',(user_id,))
            self.event_baseline(c,state_read(c))
        return self.link_for_telegram(telegram_id)
    def link_for_telegram(self,telegram_id):
        with self.reader() as c:
            return dict(r) if (r:=c.execute('SELECT * FROM staff_tg_links WHERE telegram_id=?',(telegram_id,)).fetchone()) else None
    def link_for_user(self,user_id):
        with self.reader() as c:
            return dict(r) if (r:=c.execute('SELECT * FROM staff_tg_links WHERE user_id=?',(user_id,)).fetchone()) else None
    def unlink(self,*,user_id,telegram_id=None,now=None):
        now=now_ts() if now is None else now
        with self.transaction() as c:
            row=c.execute('SELECT telegram_id FROM staff_tg_links WHERE user_id=?',(user_id,)).fetchone()
            if row and (telegram_id is None or telegram_id==row['telegram_id']):
                c.execute('DELETE FROM staff_tg_links WHERE user_id=?',(user_id,))
                c.execute('UPDATE staff_tg_outbox SET cancelled_at=? WHERE user_id=? AND delivered_at IS NULL AND cancelled_at IS NULL',(now,user_id))
            c.execute('DELETE FROM staff_tg_codes WHERE user_id=?',(user_id,))
    def settings(self,telegram_id,user_id,changes):
        now=now_ts()
        with self.transaction() as c:
            row=c.execute('SELECT * FROM staff_tg_links WHERE telegram_id=? AND user_id=?',(telegram_id,user_id)).fetchone()
            if not row:raise domain.Denied('Нет привязки')
            enabled=changes.get('notifications_enabled',bool(row['notifications_enabled']))
            if type(enabled) is not bool:raise ValueError('Некорректная настройка уведомлений')
            zone,start,end=validate_quiet(changes.get('zone',row['zone']),changes.get('quiet_start',row['quiet_start']),changes.get('quiet_end',row['quiet_end']))
            c.execute('UPDATE staff_tg_links SET notifications_enabled=?,zone=?,quiet_start=?,quiet_end=? WHERE telegram_id=?',
                      (int(enabled),zone,start,end,telegram_id))
            if not enabled:
                c.execute('UPDATE staff_tg_outbox SET cancelled_at=? WHERE telegram_id=? AND user_id=? AND delivered_at IS NULL AND cancelled_at IS NULL',(now,telegram_id,user_id))
        return self.link_for_telegram(telegram_id)
    def links(self,enabled_only=False):
        with self.reader() as c:
            sql='SELECT * FROM staff_tg_links'+(' WHERE notifications_enabled=1' if enabled_only else '')
            return [dict(r) for r in c.execute(sql)]

    def mutate(self,telegram_id,user,server,payload,now=None,*,discipline_evidence=None):
        now=now_ts() if now is None else now
        idem=validate_idempotency(payload.get('idempotency_key'))
        op=payload.get('op');value=payload.get('value')
        actions={'action':domain.action,'log':domain.edit_log,'request':domain.add_request,'review':domain.review_request,'member_adjust':member_adjust}
        if op not in actions or not isinstance(value,dict):raise ValueError('Недоступная операция')
        if 'attachments' in value and op!='request':raise ValueError('Вложения доступны только для новой заявки')
        attachments=normalize_evidence(value.get('attachments')) if op=='request' else []
        checklist=None
        if op=='request' and value.get('kind') in ('shop','extra'):
            from .business import enabled,validate_checklist
            if enabled():
                checklist=validate_checklist(value.get('checklist'),attachments)
                detail=value.get('details') or {}
                key='shop_name' if value['kind']=='shop' else 'section_name'
                if not isinstance(detail,dict) or not isinstance(detail.get(key),str) or not detail[key].strip():
                    raise ValueError('Укажите магазин или проверяемый раздел')
        if attachments and value.get('kind') not in ('proof','shop','extra','weekly','problem','leave','resign','promotion'):
            raise ValueError('У этого типа заявки нет вложений')
        request_digest=domain.digest({'server':server,'op':op,'value':value,'job_kind':payload.get('job_kind'),'period_start':payload.get('period_start'),'period_end':payload.get('period_end')})
        actor=f'tg:{telegram_id}'
        with self.transaction() as c:
            if not c.execute('SELECT 1 FROM staff_tg_links WHERE telegram_id=? AND user_id=?',(telegram_id,user['id'])).fetchone():
                raise domain.Denied('Привязка изменена')
            s=state_read(c);self.event_baseline(c,s)
            old=c.execute('SELECT * FROM staff_tg_mutations WHERE actor=? AND idem=?',(actor,idem)).fetchone()
            if old:
                if old['digest']!=request_digest:raise domain.Conflict('Ключ уже использован для другой операции')
                return {'revision':s['revision'],'operation_revision':old['revision'],'result_id':old['result_id'],'duplicate':True}
            if type(payload.get('revision')) is not int or payload['revision']!=s['revision']:
                raise domain.Conflict('Данные изменились; обновите карточку')
            member_id=value.get('member_id')
            if op=='review':member_id=(s['requests'].get(value.get('id')) or {}).get('member_id')
            if op=='log':member_id=(s['events'].get(value.get('event_id')) or {}).get('member_id')
            p=s['members'].get(member_id)
            if not p or p['server']!=server:raise domain.Denied('Целевой сотрудник не в выбранном сервере')
            salary_period=discipline_period=None
            if payload.get('job_kind') is not None:
                if payload['job_kind']=='salary_review' and op=='action' and value.get('kind')=='credit':
                    from .telegram_jobs import day, exact_week, salary_eligible
                    first=day(payload.get('period_start'));last=day(payload.get('period_end'));exact_week(first,last)
                    today=datetime.fromtimestamp(now,ZoneInfo(ZONE)).date()
                    if last>=today or (today-first).days>93 or not salary_eligible(s,p):
                        raise domain.Denied('Период или роль недоступны для зарплаты')
                    salary_period=first.isoformat()
                    if c.execute("SELECT 1 FROM staff_tg_jobs WHERE kind='salary' AND member_id=? AND period=?",(member_id,salary_period)).fetchone():
                        raise domain.Conflict('Зарплата за этот период уже обработана')
                elif payload['job_kind']=='discipline_review' and op=='action' and value.get('kind')=='unwarn':
                    from .telegram_jobs import validate_discipline_review
                    discipline_period=validate_discipline_review(c,s,p,discipline_evidence)
                else:raise domain.Denied('Недоступная операция по кадровой проверке')
            reviewed=s['requests'].get(value.get('id')) if op=='review' else None
            if op=='review':
                if any(k in value for k in ('immunity_days','problem_decision')) and (not reviewed or reviewed.get('kind')!='problem'):
                    raise ValueError('Иммунитет относится только к заявке о проблеме')
                if reviewed and reviewed.get('kind')=='problem':
                    if value.get('status')=='approved':
                        days=value.get('immunity_days')
                        if type(days) is not int or not 1<=days<=365:raise ValueError('Укажите срок иммунитета 1–365 дней')
                        if 'problem_decision' in value:raise ValueError('Некорректное решение')
                    elif value.get('status')=='rejected':
                        if value.get('problem_decision') not in ('skip','recalc') or 'immunity_days' in value:raise ValueError('Выберите обработку дней ожидания')
            before=set(s['requests']) if op=='request' else None
            before_audit=len(s['audit'])
            actions[op](s,user,value)
            if reviewed and reviewed.get('kind')=='resign' and value.get('status')=='approved':
                # Same manual rank, self/peer and staff:promote guards. Failure
                # rolls back both the decision and the attempted dismissal.
                domain.action(s,user,{'member_id':member_id,'kind':'dismiss','amount':1,'reason':'ПСЖ · '+str(value.get('reason') or '')[:1994]})
            if reviewed and reviewed.get('kind')=='problem':
                today=datetime.fromtimestamp(now,ZoneInfo(ZONE)).date()
                opened_raw=(reviewed.get('details') or {}).get('incident_date') or str(reviewed.get('created') or '')[:10]
                try:opened=date.fromisoformat(opened_raw)
                except (ValueError,TypeError):opened=today
                opened=min(opened,today)
                protection=None
                if value.get('status')=='approved':
                    protection={'first':opened.isoformat(),'last':(today+timedelta(days=value['immunity_days']-1)).isoformat(),'decision':'approved'}
                elif value.get('problem_decision')=='skip':
                    protection={'first':opened.isoformat(),'last':today.isoformat(),'decision':'skip'}
                if protection:
                    ranges=json.loads(meta(c,'exempt_ranges:'+member_id,'[]'))
                    ranges.append({'first':protection['first'],'last':protection['last']})
                    setmeta(c,'exempt_ranges:'+member_id,json.dumps(ranges))
                    reviewed['protection']=protection
                else:reviewed['protection']={'decision':'recalc'}
                setmeta(c,'pending_problem:'+member_id,'0')
                # Include the actual decision in the same notification event.
                audit_events=[e for e in s['audit'][before_audit:] if e.get('event') in s['events']]
                if audit_events:
                    last_event=s['events'][audit_events[-1]['event']]
                    suffix=(' · иммунитет до '+protection['last']) if protection and protection['decision']=='approved' else (' · дни ожидания исключены' if protection else ' · дни ожидания пересчитать')
                    last_event['description']+=suffix
                s['audit'].append({'event':reviewed['id'],'by':domain.actor(user),'at':domain.now(),'protection':reviewed['protection'],'operation':'problem_review','member_id':member_id})
            result_id=next((rid for rid in s['requests'] if rid not in before),None) if before is not None else value.get('id')
            for entry in s['audit'][before_audit:]:
                entry['channel']='telegram';entry['telegram_actor_id']=telegram_id
            # add_request currently has no audit event; record creation without duplicating personnel logs.
            if op=='request':
                if checklist is not None:s['requests'][result_id]['checklist']=checklist
                if attachments:
                    from .telegram_archive import archive_cipher,canonical
                    sealed=archive_cipher().encrypt(canonical(attachments)).decode()
                    c.execute('INSERT INTO staff_tg_request_evidence VALUES(?,?,?,?)',(result_id,member_id,sealed,len(attachments)))
                    s['requests'][result_id]['attachment_count']=len(attachments)
                s['audit'].append({'event':result_id,'by':domain.actor(user),'at':domain.now(),'channel':'telegram','telegram_actor_id':telegram_id,'operation':'request','member_id':member_id})
            if discipline_period is not None:
                c.execute('INSERT INTO staff_tg_jobs VALUES(?,?,?,?,?)',('discipline_review',member_id,discipline_period,json.dumps({'status':'applied','awarded':1,'manual':True}),now))
            if salary_period is not None:
                salary_result={'status':'applied','amount':value.get('amount'),'manual':True}
                c.execute('INSERT INTO staff_tg_jobs VALUES(?,?,?,?,?)',('salary',member_id,salary_period,json.dumps(salary_result),now))
            s['revision']+=1;state_write(c,s)
            c.execute('INSERT INTO staff_tg_mutations VALUES(?,?,?,?,?,?)',(actor,idem,request_digest,s['revision'],result_id,now))
            return {'revision':s['revision'],'operation_revision':s['revision'],'result_id':result_id,'duplicate':False}

    def tick_lease(self,now):
        with self.transaction() as c:
            s=state_read(c);self.event_baseline(c,s)
            if s['settings']['mode']!='sheet_to_site':return None,'mode_disabled'
            if not source.direct_enabled() or not source.direct_configured():return None,'direct_reader_unavailable'
            if int(meta(c,'last_source_success','0'))>0 and now-int(meta(c,'last_source_success','0'))<3600:return None,'not_due'
            if now<int(meta(c,'source_lease_until','0')):return None,'in_progress'
            token=secrets.token_hex(16);setmeta(c,'source_lease_token',token);setmeta(c,'source_lease_until',now+120)
            return token,'leased'
    def release_tick(self,token):
        with self.transaction() as c:
            if meta(c,'source_lease_token')==token:setmeta(c,'source_lease_until',0)
    def apply_source(self,token,people,entries,now):
        """Three-way hourly pull: genuine external changes only; no local clobber."""
        with self.transaction() as c:
            if meta(c,'source_lease_token')!=token:raise domain.Conflict('Другой процесс выполняет сверку')
            s=state_read(c);self.event_baseline(c,s)
            if s['settings']['mode']!='sheet_to_site':
                setmeta(c,'source_lease_until',0);return {'status':'mode_changed','changed':0,'conflicts':0}
            initial=meta(c,'source_initialized') is None
            generation=int(meta(c,'source_generation','0'))+1
            changed=conflicts=new_logs=0
            def snapshot(p):return {f:p.get(f) for f in SYNC_FIELDS}
            def event(p,field,old,new,conflict=False):
                nonlocal changed,conflicts
                if conflict:conflicts+=1
                else:changed+=1
                eid='sheet-change:'+domain.digest([generation,p['id'],field,old,new])[:32]
                t=datetime.fromtimestamp(now,timezone.utc).isoformat(timespec='seconds')
                desc=f"{FIELD_NAMES.get(field,field)}: {old} → {new}"
                if conflict:desc+=' · значение на сайте отличается; локальная правка сохранена'
                s['events'][eid]={'id':eid,'member_id':p['id'],'nick':p['nick'],'day':t[:10],'date_label':t,'kind':'Изменение таблицы','description':desc,'actor':'Сверка с таблицей','source':'sync'}
                s['audit'].append({'event':eid,'by':'system:staff-hourly-sync','at':t,'before':old,'after':new,'conflict':conflict,'channel':'sheet_hourly'})
            if initial:
                # A pre-existing site can contain deliberate local changes. Do not
                # equate them with an external edit when taking the first baseline.
                if s['revision']==0 and not s['members']:
                    for id,p in people.items():
                        p.update(email='',manager=False,source_role=p['role']);s['members'][id]=p
                    s['events'].update(entries)
                    self.event_baseline(c,s)
                    c.executemany('INSERT OR IGNORE INTO staff_tg_seen(event_id) VALUES(?)',((eid,) for eid in s['events']))
                    s['revision']+=1;state_write(c,s)
                c.executemany('INSERT INTO staff_tg_source_members VALUES(?,?)',((id,json.dumps(snapshot(p),ensure_ascii=False)) for id,p in people.items()))
                c.executemany('INSERT OR IGNORE INTO staff_tg_source_logs VALUES(?)',((eid,) for eid in entries))
                setmeta(c,'source_initialized','1')
            else:
                prior={r['member_id']:json.loads(r['fields']) for r in c.execute('SELECT * FROM staff_tg_source_members')}
                for id,p in people.items():
                    old=prior.pop(id,None);new=snapshot(p);local=s['members'].get(id)
                    if old is None:
                        if local is None:
                            p.update(email='',manager=False,source_role=p['role']);s['members'][id]=p
                            event(p,'active',False,True)
                        # If manual sync already created the member, preserve current data.
                    elif local is not None:
                        # Keep warnings/oral coherent (one discipline field), and never
                        # accept changed external values over independent local edits.
                        discipline=('warnings','oral')
                        if any(old.get(f)!=new.get(f) for f in discipline):
                            before=tuple(old.get(f) for f in discipline);after=tuple(new.get(f) for f in discipline)
                            live=tuple(local.get(f) for f in discipline)
                            if live==before:
                                for f in discipline:local[f]=new[f]
                                for f in discipline:
                                    if old.get(f)!=new.get(f):event(local,f,old[f],new[f])
                            elif live!=after:
                                for f in discipline:
                                    if old.get(f)!=new.get(f):event(local,f,old[f],new[f],True)
                        for f in (field for field in SYNC_FIELDS if field not in discipline):
                            if old.get(f)==new.get(f):continue
                            if local.get(f)==new.get(f):
                                if f=='role' and local.get('source_role')!=new[f]:
                                    local['source_role']=new[f];changed+=1
                                continue
                            if local.get(f)==old.get(f):
                                local[f]=new[f]
                                if f=='role':local['source_role']=new[f]
                                event(local,f,old[f],new[f])
                            else:event(local,f,old[f],new[f],True)
                    c.execute('INSERT INTO staff_tg_source_members VALUES(?,?) ON CONFLICT(member_id) DO UPDATE SET fields=excluded.fields',
                              (id,json.dumps(new,ensure_ascii=False)))
                for id,old in prior.items():
                    p=s['members'].get(id)
                    if p and p.get('active') and old.get('active'):
                        p['active']=False;event(p,'active',True,False)
                    old['active']=False
                    c.execute('UPDATE staff_tg_source_members SET fields=? WHERE member_id=?',(json.dumps(old,ensure_ascii=False),id))
                for eid,entry in entries.items():
                    if not c.execute('INSERT OR IGNORE INTO staff_tg_source_logs VALUES(?)',(eid,)).rowcount:continue
                    if eid not in s['events']:
                        s['events'][eid]=entry;new_logs+=1
                if changed or conflicts or new_logs:
                    s['revision']+=1;s['sync']={'at':datetime.fromtimestamp(now,timezone.utc).isoformat(timespec='seconds'),'members':len(people),'logs':len(entries),'changes':changed,'conflicts':conflicts,'source':'hourly'}
                    state_write(c,s)
            setmeta(c,'source_generation',generation);setmeta(c,'last_source_success',now);setmeta(c,'source_lease_until',0)
            return {'status':'baseline' if initial else 'applied','changed':changed,'conflicts':conflicts,'new_logs':new_logs}

    def materialize(self,recipients,now,reviewers=None):
        """recipients maps exact authorized member ID to verified linked user(s).
        Event IDs are durable; initial baseline and pre-link events are not sent.
        """
        with self.transaction() as c:
            s=state_read(c);self.event_baseline(c,s);count=0
            for eid,e in s['events'].items():
                if not c.execute('INSERT OR IGNORE INTO staff_tg_seen VALUES(?)',(eid,)).rowcount:continue
                member_id=e.get('member_id')
                if not member_id or not recipients.get(member_id):continue
                # For historic sheet rows first discovered in later pulls, do not
                # notify about dates before the link. Undated rows are not sent.
                stamp=utc_time(e.get('date_label'))
                if stamp is None and e.get('source')=='sheet':
                    try:stamp=int(datetime.combine(date.fromisoformat(e['day']),dtime.max,tzinfo=ZoneInfo(ZONE)).timestamp())
                    except (ValueError,TypeError,KeyError):continue
                if stamp is None:continue
                for candidate in recipients[member_id]:
                    link=c.execute('SELECT * FROM staff_tg_links WHERE telegram_id=? AND user_id=? AND notifications_enabled=1',
                                   (candidate['telegram_id'],candidate['user_id'])).fetchone()
                    if not link or stamp<link['linked_at']:continue
                    p=s['members'].get(member_id,{})
                    payload={'event_id':eid,'member_id':member_id,'nick':e.get('nick'),'server':p.get('server'),'kind':e.get('kind'),
                             'description':e.get('description'),'created':e.get('date_label'),'source':e.get('source')}
                    count+=c.execute('INSERT OR IGNORE INTO staff_tg_outbox(event_id,member_id,telegram_id,user_id,payload,available_at) VALUES(?,?,?,?,?,?)',
                                     (eid,member_id,link['telegram_id'],link['user_id'],json.dumps(payload,ensure_ascii=False),quiet_until(link,now))).rowcount
            # Pending request notices: only currently scoped reviewers who
            # opted in, never their own request unless root has explicit override.
            if reviewers is not None:
                for rid,r in s['requests'].items():
                    if not c.execute('INSERT OR IGNORE INTO staff_tg_seen_requests VALUES(?)',(rid,)).rowcount:continue
                    if r.get('status')!='pending':continue
                    mid=r.get('member_id');p=s['members'].get(mid)
                    if not p or not p.get('active'):continue
                    stamp=utc_time(r.get('created'))
                    if stamp is None:continue
                    for candidate in reviewers.get(p['server'],[]):
                        if mid in candidate['own'] and not candidate['root']:continue
                        link=c.execute('SELECT * FROM staff_tg_links WHERE telegram_id=? AND user_id=? AND notifications_enabled=1',
                                       (candidate['telegram_id'],candidate['user_id'])).fetchone()
                        if not link or stamp<link['linked_at']:continue
                        eid='request:'+rid
                        payload={'event_id':eid,'request_id':rid,'request_kind':r.get('kind'),'member_id':mid,
                                 'nick':p['nick'],'server':p['server'],'kind':'Новая заявка',
                                 'description':'На рассмотрении: '+str(r.get('kind','')),'created':r.get('created'),'source':'site'}
                        count+=c.execute('INSERT OR IGNORE INTO staff_tg_outbox(event_id,member_id,telegram_id,user_id,payload,available_at) VALUES(?,?,?,?,?,?)',
                                         (eid,mid,link['telegram_id'],link['user_id'],json.dumps(payload,ensure_ascii=False),quiet_until(link,now))).rowcount
            return count

    def pull(self,recipient_valid:Callable[[dict],bool],limit=20,now=None):
        now=now_ts() if now is None else now
        if type(limit) is not int or not 1<=limit<=MAX_BATCH:raise ValueError('Некорректный размер пакета')
        # Validate permissions/identity outside write lock, then verify exact link again while claiming.
        with self.reader() as c:
            candidates=[dict(r) for r in c.execute('''SELECT * FROM staff_tg_outbox WHERE delivered_at IS NULL AND cancelled_at IS NULL
                AND available_at<=? AND (lease_until IS NULL OR lease_until<=?) ORDER BY id LIMIT ?''',(now,now,limit*2))]
        valid={r['id']:recipient_valid(r) for r in candidates}
        result=[]
        with self.transaction() as c:
            for candidate in candidates:
                if len(result)>=limit:break
                row=c.execute('SELECT * FROM staff_tg_outbox WHERE id=? AND delivered_at IS NULL AND cancelled_at IS NULL AND available_at<=? AND (lease_until IS NULL OR lease_until<=?)',
                              (candidate['id'],now,now)).fetchone()
                if not row:continue
                link=c.execute('SELECT * FROM staff_tg_links WHERE telegram_id=? AND user_id=? AND notifications_enabled=1',
                               (row['telegram_id'],row['user_id'])).fetchone()
                if not link or valid[row['id']] is False:
                    c.execute('UPDATE staff_tg_outbox SET cancelled_at=? WHERE id=?',(now,row['id']));continue
                if valid[row['id']] is None:
                    # A temporary auth/claim snapshot failure defers this notice
                    # without treating an unknown permission as revocation.
                    c.execute('UPDATE staff_tg_outbox SET available_at=? WHERE id=?',(now+30,row['id']));continue
                if not valid[row['id']]:
                    c.execute('UPDATE staff_tg_outbox SET cancelled_at=? WHERE id=?',(now,row['id']));continue
                defer=quiet_until(link,now)
                if defer>now:
                    c.execute('UPDATE staff_tg_outbox SET available_at=? WHERE id=?',(defer,row['id']));continue
                token=secrets.token_urlsafe(18)
                c.execute('UPDATE staff_tg_outbox SET lease_token=?,lease_until=?,attempts=attempts+1 WHERE id=?',(token,now+120,row['id']))
                result.append({'id':row['id'],'notification_id':row['id'],'telegram_id':row['telegram_id'],'recipient_telegram_id':row['telegram_id'],
                               'event_key':row['event_id'],'lease_token':token,'attempts':row['attempts']+1,'payload':json.loads(row['payload'])})
        return {'notifications':result,'items':result,'next_cursor':result[-1]['id'] if result else None}

    def ack(self,id,token,*,success=True,now=None):
        now=now_ts() if now is None else now
        if type(id) is not int or id<=0 or not isinstance(token,str) or len(token)>100:raise ValueError('Некорректное подтверждение')
        with self.transaction() as c:
            row=c.execute('SELECT * FROM staff_tg_outbox WHERE id=?',(id,)).fetchone()
            if not row or not secrets.compare_digest(row['lease_token'] or '',token):raise domain.Conflict('Пакет уже не принадлежит этой попытке')
            if row['delivered_at'] is not None:return {'ok':True,'duplicate':True}
            if row['cancelled_at'] is not None:raise domain.Conflict('Уведомление отменено')
            if success:
                if row['lease_until'] is None:raise domain.Conflict('Попытка уже завершена отказом')
                c.execute('UPDATE staff_tg_outbox SET delivered_at=?,lease_until=NULL WHERE id=?',(now,id))
            else:
                # A repeated NACK with same lease does not extend the retry indefinitely.
                if row['lease_until'] is None:return {'ok':True,'duplicate':True}
                delay=min(3600,30*2**min(7,max(0,row['attempts']-1)))
                c.execute('UPDATE staff_tg_outbox SET available_at=?,lease_until=NULL WHERE id=?',(now+delay,id))
            return {'ok':True,'duplicate':False}
