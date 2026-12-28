"""Owner-reviewed migration of human-approved historical bot bindings and ledger.

A candidate's nick alone never creates a link. The exact server must also have
one current site-verified Google identity, nonconflicting staff binding, and
root must explicitly approve the hash of the resolved preview. Imported history
only marks prior jobs/protected days; it never pays, punishes or edits staff data.
"""
from datetime import datetime, date, timedelta
from zoneinfo import ZoneInfo
import json
from . import store as domain, bindings, source
from .telegram_bridge import validate_telegram, SERVER_IDS, SERVER_NAMES, setmeta, state_read, now_ts, ZONE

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
    allowed={'payroll','attendance','bonuses','exempt_ranges','pending_problem','observations'}
    if set(raw)-allowed:raise ValueError('Неизвестный вид истории')
    output={}
    for key,cap in [('payroll',400),('attendance',1200),('bonuses',400),('exempt_ranges',200),('observations',200)]:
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
            else:
                first,last=day(r.get('first')),day(r.get('last'))
                if first>last:raise ValueError('Некорректный период иммунитета')
                item={'first':first,'last':last}
            converted.append(item)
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
            if any(r['day']>=now for r in history['attendance']) or any(r['week_start']>=now for r in history['payroll']+history['bonuses']):
                raise ValueError('В истории есть будущие операции')
            record_count+=sum(len(v) for v in history.values() if isinstance(v,list))
            if record_count>20_000:raise ValueError('Разбейте слишком большой пакет на части')
            enabled=raw.get('notifications_enabled',False)
            if type(enabled) is not bool:raise ValueError('Некорректная настройка уведомлений')
            item={'telegram_id':tid,'user_id':uid,'member_id':member['id'],'nick':member['nick'],'server':server,
                  'approval_ref':approval,'approved_by':approved_by,'history':history,'notifications_enabled':enabled}
            resolved.append(item);used_tid.add(tid);used_uid.add(uid)
            out.append({k:v for k,v in item.items() if k!='history'}|{'account_email':email,'status':'ready','history_counts':{k:len(v) for k,v in history.items() if isinstance(v,list)}})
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
        database.event_baseline(c,s);count=records=0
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
            for o in h['observations']:
                if o['observed_at']<=now:
                    records+=c.execute('INSERT OR IGNORE INTO staff_tg_observations VALUES(?,?,?,?)',(mid,o['day'],o['online_ms'],o['observed_at'])).rowcount
            setmeta(c,'exempt_ranges:'+mid,json.dumps(h['exempt_ranges']))
            setmeta(c,'pending_problem:'+mid,int(h['pending_problem']))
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
            else:
                setmeta(c,'automation_start:'+mid+':attendance_day',(today+timedelta(days=1)).isoformat())
                setmeta(c,'automation_start:'+mid+':attendance_bonus',(today+timedelta(days=1)).isoformat())
            setmeta(c,'migration_evidence:'+mid,domain.digest([r['approval_ref'],r['approved_by'],tid,uid]))
        return {'linked':count,'ledger_records':records,'existing':len(resolved)-count}
