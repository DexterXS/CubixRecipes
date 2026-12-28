"""Owner-reviewed migration of human-approved historical bot bindings and ledger.

A candidate's nick alone never creates a link. The exact server must also have
one current site-verified Google identity, nonconflicting staff binding, and
root must explicitly approve the hash of the resolved preview. Imported history
only marks prior jobs/protected days; it never pays, punishes or edits staff data.
"""
from datetime import datetime, date, timedelta, timezone
from zoneinfo import ZoneInfo
import json
import re
from . import store as domain, bindings, source
from .telegram_bridge import validate_telegram, SERVER_IDS, SERVER_NAMES, setmeta, state_read, state_write, now_ts, ZONE

def day(value):
    if not isinstance(value,str):raise ValueError('Некорректная дата в истории')
    return date.fromisoformat(value).isoformat()
def boolish(v):
    if type(v) is bool:return v
    if type(v) is int and v in (0,1):return bool(v)
    raise ValueError('Некорректный флаг истории')
def integer(v,*,maxv=10**14):
    if type(v) is not int or not 0<=v<=maxv:raise ValueError('Некорректное число истории')
    return v
def history_normalized(raw):
    if raw is None:raw={}
    if not isinstance(raw,dict):raise ValueError('Некорректная история')
    allowed={'payroll','attendance','bonuses','exempt_ranges','pending_problem','observations','pending_requests','discipline'}
    if set(raw)-allowed:raise ValueError('Неизвестный вид истории')
    output={}
    for key,cap in [('payroll',400),('attendance',1200),('bonuses',400),('exempt_ranges',200),('observations',200),('pending_requests',500),('discipline',400)]:
        rows=raw.get(key,[])
        if not isinstance(rows,list) or len(rows)>cap:raise ValueError('Слишком большой пакет истории')
        converted=[]
        for r in rows:
            if not isinstance(r,dict):raise ValueError('Некорректная строка истории')
            if key=='payroll':
                first=day(r.get('week_start'))
                if date.fromisoformat(first).weekday():raise ValueError('Некорректная неделя зарплаты')
                item={'week_start':first}
            elif key=='attendance':
                when=day(r.get('day'));position=day(r.get('position_started'));role=r.get('role')
                if role not in source.ROLES[:5] or position>when:raise ValueError('Некорректный период должности')
                item={'day':when,'position_started':position,'role':role,'online_ms':integer(r.get('online_ms')),
                      'exempt':boolish(r.get('exempt')),'shortfall':boolish(r.get('shortfall')),'oral':boolish(r.get('oral'))}
                if item['shortfall']!=(not item['exempt'] and item['online_ms']<3*3_600_000) or item['oral'] and not item['shortfall']:
                    raise ValueError('Несогласованная запись посещаемости')
            elif key=='bonuses':
                first=day(r.get('week_start'))
                if date.fromisoformat(first).weekday():raise ValueError('Некорректная неделя бонуса')
                item={'week_start':first,'awarded':boolish(r.get('awarded'))}
            elif key=='observations':
                item={'day':day(r.get('day')),'online_ms':integer(r.get('online_ms')),'observed_at':integer(r.get('observed_at'),maxv=2**53-1)}
            elif key=='discipline':
                first=day(r.get('week_start'));kind=r.get('kind');status=r.get('status')
                if date.fromisoformat(first).weekday() or kind not in ('unoral','unstrict') or status not in ('approved','rejected','auto'):
                    raise ValueError('Некорректная история взысканий')
                item={'week_start':first,'kind':kind,'status':status}
            elif key=='pending_requests':
                rid=integer(r.get('legacy_report_id'),maxv=2**53-1);kind=r.get('kind')
                description=r.get('description')
                if rid<=0 or kind not in domain.REQUEST_KINDS or not isinstance(description,str) or not description.strip() or len(description.strip())>4000:
                    raise ValueError('Некорректная историческая заявка')
                created=datetime.fromisoformat(str(r.get('created')).replace('Z','+00:00'))
                if created.tzinfo is None:created=created.replace(tzinfo=timezone.utc)
                if created>datetime.now(timezone.utc)+timedelta(days=1):raise ValueError('Заявка из будущего')
                details=domain.request_details(kind,{'details':r.get('details',{})})
                item={'legacy_report_id':rid,'kind':kind,'description':description.strip(),'details':details,'created':created.isoformat(timespec='seconds')}
            else:
                first,last=day(r.get('first')),day(r.get('last'))
                if first>last:raise ValueError('Некорректный период иммунитета')
                item={'first':first,'last':last}
            converted.append(item)
        if key=='pending_requests' and len({r['legacy_report_id'] for r in converted})!=len(converted):raise ValueError('Повтор исторической заявки')
        output[key]=converted
    output['pending_problem']=boolish(raw.get('pending_problem',False))
    return output

def _user_id(auth,email):
    # Query the exact verified account only. The list_users path is useful for
    # injected small fixtures/compatibility, not needed by production AuthService.
    if hasattr(auth,'_require_session_factory'):
        from app.auth.database import UserRecord
        with auth._require_session_factory()() as session:
            row=session.query(UserRecord.id).filter(UserRecord.email==email).one_or_none()
            return row[0] if row else None
    for u in auth.list_users():
        d=u.as_dict() if hasattr(u,'as_dict') else dict(u)
        if str(d.get('email','')).casefold()==email:return d['id']
    return None

def _preview(database,auth,claims,payload):
    candidates=payload.get('links')
    if not isinstance(candidates,list) or not 1<=len(candidates)<=500:raise ValueError('Некорректный список привязок')
    with database.reader() as c:
        s=state_read(c)
        links={r['telegram_id']:r['user_id'] for r in c.execute('SELECT telegram_id,user_id FROM staff_tg_links')}
    index=bindings.BindingIndex(s,claims);out=[];resolved=[];used_tid=set();used_uid=set();record_count=0
    for raw in candidates:
        try:
            if not isinstance(raw,dict):raise ValueError('Некорректный кандидат')
            tid=validate_telegram(raw.get('telegram_id'));nick=str(raw.get('nick') or '').strip()
            server=SERVER_NAMES.get(raw.get('server'),raw.get('server'))
            if server not in SERVER_IDS or not source.NICK.fullmatch(nick):raise ValueError('Некорректный ник или сервер')
            approval=str(raw.get('approval_ref') or '').strip()
            approved_by=validate_telegram(raw.get('approved_by'))
            if not approval or len(approval)>200 or approved_by==tid:raise ValueError('Нет независимого подтверждения прежней привязки')
            found=[p for p in s['members'].values() if p.get('active') and p['server']==server and p['nick'].casefold()==nick.casefold()]
            if len(found)!=1:raise domain.Denied('Нет однозначной активной записи состава')
            member=found[0]
            direct=[q for q in claims if q.get('server')==SERVER_IDS[server] and str(q.get('nickname','')).casefold()==nick.casefold()]
            emails={bindings.email(q['email']) for q in direct if q.get('email')}
            if len(emails)!=1:raise domain.Denied('Нет единственного подтверждённого аккаунта на этом сервере')
            email=next(iter(emails));effective,origin=index.effective(member)
            if index.conflict(member) or effective!=email:raise domain.Denied('Конфликт или нет действующей привязки аккаунта')
            uid=_user_id(auth,email)
            if type(uid) is not int:raise domain.Denied('Аккаунт сайта не найден')
            if tid in used_tid or uid in used_uid:raise domain.Conflict('Повтор аккаунта в пакете')
            if tid in links and links[tid]!=uid or any(x==uid and t!=tid for t,x in links.items()):
                raise domain.Conflict('У одного из аккаунтов другая Telegram-привязка')
            history=history_normalized(raw.get('history'))
            now=datetime.now(ZoneInfo(ZONE)).date().isoformat()
            if any(r['day']>=now for r in history['attendance']) or any(r['week_start']>=now for r in history['payroll']+history['bonuses']+history['discipline']):
                raise ValueError('В истории есть будущие операции')
            record_count+=sum(len(v) for v in history.values() if isinstance(v,list))
            if record_count>20_000:raise ValueError('Разбейте слишком большой пакет на части')
            enabled=raw.get('notifications_enabled',False)
            if type(enabled) is not bool:raise ValueError('Некорректная настройка уведомлений')
            item={'telegram_id':tid,'user_id':uid,'member_id':member['id'],'nick':member['nick'],'server':server,
                  'approval_ref':approval,'approved_by':approved_by,'history':history,'notifications_enabled':enabled}
            resolved.append(item);used_tid.add(tid);used_uid.add(uid)
            out.append({k:v for k,v in item.items() if k!='history'}|{'account_email':email,'status':'ready','history_counts':{k:len(v) for k,v in history.items() if isinstance(v,list)},
                'pending_requests':[{'legacy_report_id':q['legacy_report_id'],'kind':q['kind'],'created':q['created'],'importable':q['kind']!='purchase'} for q in history['pending_requests']],
                'blocked_purchase_requests':sum(q['kind']=='purchase' for q in history['pending_requests']),
                'warning':'Старые покупки требуют нового выбора из каталога; списания не будет.' if any(q['kind']=='purchase' for q in history['pending_requests']) else None})
        except (ValueError,TypeError,KeyError) as e:
            out.append({'telegram_id':raw.get('telegram_id') if isinstance(raw,dict) else None,'status':'blocked','reason':str(e)})
    return s['revision'],out,resolved

def preview_migration(database,auth,claims,payload):
    revision,out,resolved=_preview(database,auth,claims,payload)
    return {'revision':revision,'rows':out,'ready':len(resolved),'blocked':len(out)-len(resolved),'preview_hash':domain.digest([revision,resolved])}

def apply_migration(database,auth,claims,payload):
    if payload.get('confirm') is not True:raise domain.Denied('Требуется отдельное подтверждение владельца')
    revision,out,resolved=_preview(database,auth,claims,payload)
    if len(resolved)!=len(out):raise domain.Conflict('Уберите заблокированные записи из подтверждаемого пакета')
    if payload.get('preview_hash')!=domain.digest([revision,resolved]):raise domain.Conflict('Данные изменились; повторите предпросмотр')
    now=now_ts();today=datetime.fromtimestamp(now,ZoneInfo(ZONE)).date();previous_monday=today-timedelta(days=today.weekday()+7)
    with database.transaction() as c:
        s=state_read(c)
        if s['revision']!=revision:raise domain.Conflict('Досье изменилось; повторите предпросмотр')
        database.event_baseline(c,s);count=records=imported_requests=blocked_purchases=0
        for r in resolved:
            tid,uid,mid=r['telegram_id'],r['user_id'],r['member_id']
            row=c.execute('SELECT * FROM staff_tg_links WHERE telegram_id=? OR user_id=?',(tid,uid)).fetchall()
            if any(x['telegram_id']!=tid or x['user_id']!=uid for x in row):raise domain.Conflict('Telegram-привязка изменилась')
            if not row:
                c.execute('INSERT INTO staff_tg_links(telegram_id,user_id,linked_at,notifications_enabled,origin) VALUES(?,?,?,?,?)',
                          (tid,uid,now,int(r['notifications_enabled']),'legacy-owner-approved'));count+=1
            h=r['history'];p=s['members'][mid]
            for payroll in h['payroll']:
                records+=c.execute('INSERT OR IGNORE INTO staff_tg_jobs VALUES(?,?,?,?,?)',
                    ('salary',mid,payroll['week_start'],json.dumps({'status':'imported','amount':None}),now)).rowcount
            for b in h['bonuses']:
                records+=c.execute('INSERT OR IGNORE INTO staff_tg_jobs VALUES(?,?,?,?,?)',
                    ('attendance_bonus',mid,b['week_start'],json.dumps({'status':'imported','awarded':int(b['awarded'])}),now)).rowcount
            for a in h['attendance']:
                k=a['role']+'|'+a['position_started']
                records+=c.execute('INSERT OR IGNORE INTO staff_tg_attendance VALUES(?,?,?,?,?,?,?,?)',
                                  (mid,a['day'],k,a['role'],a['online_ms'],int(a['exempt']),int(a['shortfall']),int(a['oral']))).rowcount
                c.execute('INSERT OR IGNORE INTO staff_tg_jobs VALUES(?,?,?,?,?)',('attendance_day',mid,a['day'],json.dumps({'status':'imported','plus':int(a['shortfall']),'oral':int(a['oral'])}),now))
            for d in h['discipline']:
                # Completed/rejected legacy decisions are not replayed. A
                # reprimand proposal in the same week also blocks oral auto-removal.
                records+=c.execute('INSERT OR IGNORE INTO staff_tg_jobs VALUES(?,?,?,?,?)',
                    ('discipline_oral',mid,d['week_start'],json.dumps({'status':'imported','decision':d['status'],'kind':d['kind']}),now)).rowcount
            imported_problem=False
            for q in h['pending_requests']:
                if q['kind']=='purchase':
                    blocked_purchases+=1
                    continue
                rid='legacy-tg:'+domain.digest([tid,mid,q['legacy_report_id']])[:32]
                old=c.execute('SELECT site_request_id FROM staff_tg_legacy_reports WHERE telegram_id=? AND member_id=? AND legacy_report_id=?',(tid,mid,q['legacy_report_id'])).fetchone()
                if old and old['site_request_id']!=rid:raise domain.Conflict('Историческая заявка уже сопоставлена')
                imported_problem|=q['kind']=='problem'
                if rid in s['requests']:continue
                entry={'id':rid,'member_id':mid,'kind':q['kind'],'description':q['description'],'status':'pending',
                       'created':q['created'],'decision':'','legacy_report_id':q['legacy_report_id']}
                if q['details']:entry['details']=q['details']
                s['requests'][rid]=entry
                s['audit'].append({'event':rid,'by':'system:owner-approved-legacy-migration','at':datetime.fromtimestamp(now,timezone.utc).isoformat(),
                                   'operation':'import_pending_request','member_id':mid,'legacy_report_id':q['legacy_report_id']})
                c.execute('INSERT OR IGNORE INTO staff_tg_legacy_reports VALUES(?,?,?,?)',(tid,mid,q['legacy_report_id'],rid))
                # Historical pending requests have already been announced by the
                # old bot; suppress a duplicate migration notification.
                c.execute('INSERT OR IGNORE INTO staff_tg_seen_requests VALUES(?)',(rid,))
                imported_requests+=1
            for o in h['observations']:
                if o['observed_at']<=now:
                    records+=c.execute('INSERT OR IGNORE INTO staff_tg_observations VALUES(?,?,?,?)',(mid,o['day'],o['online_ms'],o['observed_at'])).rowcount
            setmeta(c,'exempt_ranges:'+mid,json.dumps(h['exempt_ranges']))
            setmeta(c,'pending_problem:'+mid,int(h['pending_problem'] and not imported_problem))
            # Paid markers avoid replay; only the current, independently verified
            # position's legacy attendance counts carry forward.
            setmeta(c,'automation_start:'+mid+':salary',previous_monday.isoformat())
            current=[a for a in h['attendance'] if a['role']==p['role']]
            if current:
                latest=max(current,key=lambda x:x['day']);start=latest['position_started']
                if not p.get('started') or start>=p['started']:
                    setmeta(c,'position:'+mid,json.dumps({'role':p['role'],'site_started':p.get('started') or '','key':p['role']+'|'+start}))
                    setmeta(c,'automation_start:'+mid+':attendance_day',start)
                    setmeta(c,'automation_start:'+mid+':attendance_bonus',start)
                    setmeta(c,'automation_start:'+mid+':discipline_oral',start)
            else:
                setmeta(c,'automation_start:'+mid+':attendance_day',(today+timedelta(days=1)).isoformat())
                setmeta(c,'automation_start:'+mid+':attendance_bonus',(today+timedelta(days=1)).isoformat())
                setmeta(c,'automation_start:'+mid+':discipline_oral',(today+timedelta(days=1)).isoformat())
            setmeta(c,'migration_evidence:'+mid,domain.digest([r['approval_ref'],r['approved_by'],tid,uid]))
        if imported_requests:
            s['revision']+=1;state_write(c,s)
        return {'linked':count,'ledger_records':records,'existing':len(resolved)-count,
                'imported_requests':imported_requests,'blocked_purchase_requests':blocked_purchases}

# Service-to-site staging: private short-lived batch, no account lookup or
# personnel modifications. Only root-reviewed staged apply can consume it.
STAGE_TTL=72*3600
MAX_STAGE_BYTES=4*1024*1024

def _batch_key(v):
    if not isinstance(v,str) or not re.fullmatch(r'[A-Za-z0-9._:\-]{8,160}',v):raise ValueError('Некорректный ключ пакета')
    return v

def stage_batch(database,payload):
    batch_key=_batch_key(payload.get('batch_key'));links=payload.get('links')
    if not isinstance(links,list) or not 1<=len(links)<=500:raise ValueError('Некорректный список кандидатов')
    if len(json.dumps(payload,ensure_ascii=False).encode())>MAX_STAGE_BYTES:raise ValueError('Разбейте слишком большой пакет на части')
    normalized=[];records=0
    for raw in links:
        if not isinstance(raw,dict) or set(raw)-{'telegram_id','nick','server','approval_ref','approved_by','history','notifications_enabled'}:
            raise ValueError('Некорректная строка кандидата')
        tid=validate_telegram(raw.get('telegram_id'));nick=str(raw.get('nick') or '').strip()
        server=SERVER_NAMES.get(raw.get('server'),raw.get('server'))
        approval=str(raw.get('approval_ref') or '').strip();approved_by=validate_telegram(raw.get('approved_by'))
        if server not in SERVER_IDS or not source.NICK.fullmatch(nick) or not approval or len(approval)>200 or approved_by==tid:
            raise ValueError('Нет независимого подтверждения или некорректный профиль')
        h=history_normalized(raw.get('history'))
        records+=sum(len(v) for v in h.values() if isinstance(v,list))
        if records>20_000:raise ValueError('Разбейте слишком большой пакет на части')
        enabled=raw.get('notifications_enabled',False)
        if type(enabled) is not bool:raise ValueError('Некорректная настройка уведомлений')
        normalized.append({'telegram_id':tid,'nick':nick,'server':server,'approval_ref':approval,'approved_by':approved_by,
                           'history':h,'notifications_enabled':enabled})
    digest=domain.digest(normalized);now=now_ts()
    with database.transaction() as c:
        c.execute('DELETE FROM staff_tg_migration_batches WHERE expires_at<=?',(now,))
        row=c.execute('SELECT digest,candidate_count,expires_at FROM staff_tg_migration_batches WHERE batch_key=?',(batch_key,)).fetchone()
        if row:
            if row['digest']!=digest:raise domain.Conflict('Ключ уже использован для другого пакета')
            return {'batch_key':batch_key,'candidates':row['candidate_count'],'expires_at':row['expires_at'],'duplicate':True}
        if c.execute('SELECT COUNT(*) FROM staff_tg_migration_batches').fetchone()[0]>=20:raise domain.Conflict('Слишком много ожидающих пакетов')
        c.execute('INSERT INTO staff_tg_migration_batches VALUES(?,?,?,?,?,?)',(batch_key,digest,json.dumps(normalized,ensure_ascii=False),len(normalized),now,now+STAGE_TTL))
    return {'batch_key':batch_key,'candidates':len(normalized),'expires_at':now+STAGE_TTL,'duplicate':False}

def list_batches(database):
    now=now_ts()
    with database.transaction() as c:
        c.execute('DELETE FROM staff_tg_migration_batches WHERE expires_at<=?',(now,))
        return [dict(row) for row in c.execute('SELECT batch_key,candidate_count AS candidates,created_at,expires_at FROM staff_tg_migration_batches ORDER BY created_at DESC')]

def _staged_payload(database,payload):
    key=_batch_key(payload.get('batch_key'));now=now_ts()
    with database.reader() as c:
        row=c.execute('SELECT payload,expires_at FROM staff_tg_migration_batches WHERE batch_key=? AND expires_at>?',(key,now)).fetchone()
        if not row:raise domain.Denied('Пакет недоступен или просрочен')
        links=json.loads(row['payload'])
    indices=payload.get('include_indices',list(range(len(links))))
    if not isinstance(indices,list) or not indices or len(indices)>len(links) or any(type(i) is not int or not 0<=i<len(links) for i in indices) or len(set(indices))!=len(indices):
        raise ValueError('Некорректный выбор строк')
    return key,indices,{'links':[links[i] for i in indices],'confirm':payload.get('confirm'),'preview_hash':payload.get('preview_hash')}

def preview_staged(database,auth,claims,payload):
    key,indices,p=_staged_payload(database,payload)
    result=preview_migration(database,auth,claims,p)
    for index,row in zip(indices,result['rows']):row['index']=index
    return {**result,'batch_key':key,'include_indices':indices}

def apply_staged(database,auth,claims,payload):
    key,indices,p=_staged_payload(database,payload)
    result=apply_migration(database,auth,claims,p)
    return {**result,'batch_key':key,'include_indices':indices}
