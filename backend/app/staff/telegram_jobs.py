"""Constrained existing staff bot automation rules, not a generic system actor.

The bot supplies job period/target only; site reads authoritative online totals,
checks current site roster and exemptions, computes exact action, atomically
records one job per period. No privilege to call arbitrary personnel actions.
"""
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo
import json
import os

from . import store as domain, source
from .telegram_bridge import (
    ATTENDANCE_LIMITS, ZONE, clean_server, meta, setmeta, state_read, state_write, now_ts,
)

ACTOR={'email':'system:staff-telegram-automation','permissions':[]}
DAY_MS=3_600_000

def day(value):
    if not isinstance(value,str):raise ValueError('Укажите дату')
    try:return date.fromisoformat(value)
    except ValueError:raise ValueError('Некорректная дата') from None

def exact_week(first,last):
    if first.weekday()!=0 or last!=first+timedelta(days=6):raise ValueError('Период должен быть понедельник–воскресенье')

def result_for(c,kind,member_id,period):
    r=c.execute('SELECT result FROM staff_tg_jobs WHERE kind=? AND member_id=? AND period=?',(kind,member_id,period)).fetchone()
    return json.loads(r['result']) if r else None

def mark(c,kind,member_id,period,result,now):
    c.execute('INSERT INTO staff_tg_jobs VALUES(?,?,?,?,?)',(kind,member_id,period,json.dumps(result,ensure_ascii=False),now))

def enabled():
    return os.environ.get('STAFF_TELEGRAM_AUTOMATION_ENABLED','').casefold()=='true'

def record_event(s,p,kind,description,before,after):
    eid=domain.add_event(s,p,ACTOR,kind,description,before=before,after=after,source='site')
    s['audit'][-1]['channel']='telegram_automation'
    return eid

def person_lookup(s,member_id,server):
    p=s['members'].get(member_id)
    if not p or not p.get('active') or p.get('server')!=server or p.get('role') not in ATTENDANCE_LIMITS:
        raise domain.Denied('Сотрудник не участвует в автоматизации')
    return p

def exemptions(c,s,member_id,check_day):
    """Known approved protections are always honoured. Ambiguous active leave
    periods freeze penalties rather than interpret potentially unsafe text."""
    if meta(c,'pending_problem:'+member_id,'0')=='1':return True
    when=check_day.isoformat()
    raw=meta(c,'exempt_ranges:'+member_id,'[]')
    try:ranges=json.loads(raw)
    except (ValueError,TypeError):return True
    for r in ranges:
        if r['first']<=when<=r['last']:return True
    for r in s['requests'].values():
        if r.get('member_id')!=member_id:continue
        if r.get('kind')=='problem' and r.get('status')=='pending':return True
        if r.get('kind')=='leave' and r.get('status')=='approved':
            details=r.get('details',{})
            first,last=details.get('period_start'),details.get('period_end')
            if first and last:
                if first<=when<=last:return True
            elif (r.get('reviewed') or r.get('created') or '')[:10]>=when:
                # A legacy approval without dates cannot safely justify penalty.
                return True
    return False

def first_allowed(c,member_id,link,now,kind):
    raw=meta(c,'automation_start:'+member_id+':'+kind) or meta(c,'automation_start:'+member_id)
    if raw:return day(raw)
    # A new secure link never licenses retroactive punishment or payment.
    # Migration explicitly imports historical paid/attendance keys.
    cut=datetime.fromtimestamp(link['linked_at'],ZoneInfo(ZONE)).date()+timedelta(days=1)
    return cut

def position_key(c,p,first,payload,cut):
    key='position:'+p['id'];current=meta(c,key)
    role=p['role'];site_started=p.get('started') or ''
    if current:
        raw=json.loads(current)
        if raw.get('role')==role and raw.get('site_started')==site_started:
            start=day(raw['key'].rsplit('|',1)[-1])
            if first<start:raise domain.Denied('Дата раньше текущей должности')
            return raw['key']
    site_floor=day(site_started) if site_started else cut
    requested=day(payload['position_started']) if payload.get('position_started') else max(cut,site_floor)
    if requested<site_floor or requested>first:raise ValueError('Период не совпадает с текущей должностью')
    start=max(requested,cut)
    if first<start:raise domain.Denied('Дата раньше запуска автоматизации')
    result={'role':role,'site_started':site_started,'key':role+'|'+start.isoformat()}
    setmeta(c,key,json.dumps(result,ensure_ascii=False))
    return result['key']

def salary_eligible(s,p):
    return not any(x.get('active') and str(x.get('nick','')).casefold()==str(p['nick']).casefold() and x.get('role') in domain.MANAGER_ROLES
                   for x in s['members'].values())

def recent_discipline(s,p,first):
    for e in s['events'].values():
        if e.get('member_id')!=p['id']:continue
        try:d=day(e.get('day'))
        except ValueError:continue
        kind=str(e.get('kind') or '').casefold();desc=str(e.get('description') or '').casefold()
        if 'снятие' in kind and ('устник' in kind or 'выговор' in kind):
            if first<d+timedelta(days=7):return True
            continue
        if d>=first and (kind in ('устник','выговор','варн','строгий') or
            kind in ('изменение таблицы','корректировка досье','сверка с таблицей') and ('устник' in desc or 'выговор' in desc)):
            # Local direct edit or source conflict may obscure exact polarity;
            # do not auto remove discipline in that ambiguous recent week.
            return True
    return False

def discipline_cooldown(c,member_id,first):
    period=first.isoformat()
    for old in c.execute("SELECT kind,period,result FROM staff_tg_jobs WHERE kind IN ('discipline_oral','discipline_review') AND member_id=? AND period<? AND period>=?",(member_id,period,(first-timedelta(days=7)).isoformat())):
        old_result=json.loads(old['result'])
        if (old['kind']=='discipline_review' and old_result.get('decision')!='rejected') or old_result.get('awarded') or old_result.get('status')=='imported' and old_result.get('decision') in ('approved','auto'):
            return True
    return False

def prepare_discipline_review(database,user,server,payload,*,now=None,online=None):
    # Fetch authoritative data outside lock; final state/rank and sanction
    # history are checked again by the atomic mutation.
    now=now_ts() if now is None else now
    online=online or source.online
    first,last=day(payload.get('period_start')),day(payload.get('period_end'));exact_week(first,last)
    today=datetime.fromtimestamp(now,ZoneInfo(ZONE)).date()
    if last>=today or (today-first).days>93:raise ValueError('Период не завершён или слишком старый')
    value=payload.get('value') or {}
    if payload.get('op')!='action' or value.get('kind')!='unwarn':raise domain.Denied('Недоступная проверка взыскания')
    with database.reader() as c:
        s=state_read(c);p=person_lookup(s,value.get('member_id'),server)
        if not domain.can_manage(s,user,p):raise domain.Denied('Нет доступа')
        nick,role,started=p['nick'],p['role'],p.get('started')
        if started and first<day(started):raise domain.Denied('Неделя раньше текущей должности')
    rows=online(nick,server,first.isoformat(),last.isoformat())
    actual={r['day']:r['ms'] for r in rows}
    expected={(first+timedelta(days=i)).isoformat() for i in range(7)}
    if len(rows)!=7 or set(actual)!=expected or any(type(ms) is not int or ms<5*DAY_MS for ms in actual.values()):
        raise domain.Denied('Для снятия выговора требуется 5 часов онлайна каждый день недели')
    return {'nick':nick,'role':role,'started':started,'first':first,'last':last,'today':today,'actual':actual}

def validate_discipline_review(c,s,p,evidence):
    if not evidence or p['nick']!=evidence['nick'] or p['role']!=evidence['role'] or p.get('started')!=evidence['started']:
        raise domain.Conflict('Досье изменилось; повторите проверку')
    first=evidence['first'];period=first.isoformat()
    if p.get('warnings',0)<=0 or recent_discipline(s,p,first) or discipline_cooldown(c,p['id'],first):
        raise domain.Denied('Нет основания для снятия выговора: взыскание изменилось или действует перерыв')
    if exemptions(c,s,p['id'],evidence['today']) or any(exemptions(c,s,p['id'],day(d)) for d in evidence['actual']):
        raise domain.Denied('Период включает иммунитет или нерешённую проблему')
    if result_for(c,'discipline_review',p['id'],period):
        raise domain.Conflict('Эта неделя уже обработана')
    oral=result_for(c,'discipline_oral',p['id'],period)
    if oral and (oral.get('awarded') or oral.get('status')=='imported'):
        raise domain.Conflict('Эта неделя уже обработана')
    return period

def system_job(database,payload,link,*,now=None,online=None):
    if not enabled():raise domain.Denied('Автоматизация ещё не активирована')
    now=now_ts() if now is None else now
    online=online or source.online
    local=datetime.fromtimestamp(now,ZoneInfo(ZONE));today=local.date()
    kind=payload.get('job_kind')
    if kind not in ('salary','attendance_day','attendance_bonus','discipline_oral'):raise domain.Denied('Недоступная автоматическая операция')
    member_id=payload.get('member_id');server=clean_server(payload.get('server_id'))
    first=day(payload.get('period_start'));last=day(payload.get('period_end') or payload.get('period_start'))
    if last>=today or first>last or (today-first).days>93:raise ValueError('Период не завершён или слишком старый')
    if kind=='attendance_day' and first!=last:raise ValueError('Укажите ровно один день')
    if kind in ('salary','attendance_bonus','discipline_oral'):exact_week(first,last)
    if kind=='salary':
        monday=today-timedelta(days=today.weekday())
        if first!=monday-timedelta(days=7) or (today==monday and local.hour<9):
            raise domain.Denied('Зарплата доступна только за прошлую неделю с понедельника 09:00')
    period=first.isoformat()
    with database.reader() as c:
        s=state_read(c);p=person_lookup(s,member_id,server)
        if duplicate:=result_for(c,kind,member_id,period):return {**duplicate,'duplicate':True,'revision':s['revision']}
        cut=first_allowed(c,member_id,link,now,kind)
        if first<cut:raise domain.Denied('Дата до безопасного начала автоматизации')
        if kind=='salary' and not salary_eligible(s,p):raise domain.Denied('Для этой должности зарплата не начисляется')
        nick=p['nick'];role=p['role'];started=p.get('started')
    # Read actual site online data outside the write transaction.
    days=online(nick,server,first.isoformat(),last.isoformat())
    expected={(first+timedelta(days=i)).isoformat() for i in range((last-first).days+1)}
    by_day={r['day']:r['ms'] for r in days}
    if set(by_day)!=expected or len(days)!=len(expected) or any(type(ms) is not int or ms<0 for ms in by_day.values()):
        raise ValueError('Неполные данные онлайна')
    with database.transaction() as c:
        s=state_read(c);p=person_lookup(s,member_id,server);database.event_baseline(c,s)
        if p['nick']!=nick or p['role']!=role or p.get('started')!=started:raise domain.Conflict('Досье изменилось; повторите проверку')
        if duplicate:=result_for(c,kind,member_id,period):return {**duplicate,'duplicate':True,'revision':s['revision']}
        if not c.execute('SELECT 1 FROM staff_tg_links WHERE telegram_id=? AND user_id=?',(link['telegram_id'],link['user_id'])).fetchone():
            raise domain.Denied('Привязка изменена')
        if first<first_allowed(c,member_id,link,now,kind):raise domain.Denied('Дата до безопасного начала автоматизации')
        changes=0;events=[]
        if kind=='salary':
            if os.environ.get('STAFF_BUSINESS_AUTHORITY_ENABLED','').casefold()=='true':
                task=c.execute("SELECT edit_reason,status FROM staff_business_tasks WHERE kind='salary' AND member_id=? AND week_start=?",(member_id,period)).fetchone()
                if task and (task['edit_reason'] or task['status']!='pending'):
                    return {'status':'manual_review_required','revision':s['revision']}
            if not salary_eligible(s,p):raise domain.Denied('Для этой должности зарплата не начисляется')
            amount=(sum(by_day.values())//DAY_MS)*10
            if payload.get('amount') is not None and payload['amount']!=amount:raise domain.Conflict('Сумму рассчитает сайт по актуальному онлайну')
            before=p['balance'];p['balance']+=amount
            if amount:
                events.append(record_event(s,p,'Dark Coin',f'Зарплата: {first}–{last} · {amount//10} ч × 10 DC',before,p['balance']));changes+=1
            result={'status':'applied','amount':amount,'online_ms':sum(by_day.values()),'suggested_dc':amount}
        elif kind=='attendance_day':
            position=position_key(c,p,first,payload,cut)
            # Old bot may supply an additional protected day; it can only suppress
            # punishment, never bypass a known site protection.
            exempt=exemptions(c,s,member_id,first) or exemptions(c,s,member_id,today) or payload.get('exempt') is True
            ms=by_day[period];shortfall=not exempt and ms<3*DAY_MS
            if shortfall:
                if payload.get('online_ms') is not None and payload['online_ms']!=ms:raise domain.Conflict('Онлайн изменился; повторите проверку')
                obs=c.execute('SELECT * FROM staff_tg_observations WHERE member_id=? AND day=?',(member_id,period)).fetchone()
                if not obs or obs['online_ms']!=ms:
                    c.execute('INSERT INTO staff_tg_observations VALUES(?,?,?,?) ON CONFLICT(member_id,day) DO UPDATE SET online_ms=excluded.online_ms,observed_at=excluded.observed_at',(member_id,period,ms,now))
                    return {'status':'awaiting_observation','retry_after':now+3600,'revision':s['revision']}
                if now-obs['observed_at']<3600:return {'status':'awaiting_observation','retry_after':obs['observed_at']+3600,'revision':s['revision']}
            if role==source.ROLES[4]:
                previous=c.execute('SELECT COUNT(*) FROM staff_tg_attendance WHERE member_id=? AND role=? AND shortfall=1 AND day>=? AND day<?',(member_id,role,first.replace(day=1).isoformat(),period)).fetchone()[0]
            else:
                previous=c.execute('SELECT COUNT(*) FROM staff_tg_attendance WHERE member_id=? AND position=? AND shortfall=1 AND day<?',(member_id,position,period)).fetchone()[0]
            oral=bool(shortfall and previous+1>ATTENDANCE_LIMITS[role])
            if shortfall:
                if p.get('plus') is None:raise domain.Denied('Для этой должности дни не ограничены')
                before=p['plus'];p['plus']+=1
                events.append(record_event(s,p,'+Дни',f'Автоматически: {first:%d.%m.%Y} · онлайн {ms//60000} мин при норме 3 ч',before,p['plus']));changes+=1
                if oral:
                    before={'oral':p['oral'],'warnings':p['warnings']};w,p['oral']=divmod(p['oral']+1,3);p['warnings']+=w
                    events.append(record_event(s,p,'Устник',f'Превышен лимит пропусков: {previous+1} из {ATTENDANCE_LIMITS[role]}',before,{'oral':p['oral'],'warnings':p['warnings']}));changes+=1
            c.execute('INSERT INTO staff_tg_attendance VALUES(?,?,?,?,?,?,?,?)',
                      (member_id,period,position,role,ms,int(exempt),int(shortfall),int(oral)))
            result={'status':'applied','plus':int(shortfall),'oral':int(oral),'exempt':bool(exempt),'online_ms':ms}
        elif kind=='discipline_oral':
            position_key(c,p,first,payload,cut)
            qualified=all(ms>=3*DAY_MS and not exemptions(c,s,member_id,day(d)) for d,ms in by_day.items())
            qualified=qualified and not exemptions(c,s,member_id,today)
            higher=all(ms>=5*DAY_MS for ms in by_day.values())
            cooldown=discipline_cooldown(c,member_id,first)
            stable=qualified and not cooldown and not recent_discipline(s,p,first) and not result_for(c,'discipline_review',member_id,period)
            awarded=bool(stable and p['oral']>0 and not (higher and p['warnings']))
            if awarded:
                before=p['oral'];p['oral']-=1
                events.append(record_event(s,p,'Снятие устника',f'Автоматически: {first:%d.%m}–{last:%d.%m.%Y} · онлайн не менее 3 ч каждый день',before,p['oral']));changes+=1
            result={'status':'applied','awarded':int(awarded),'unoral':int(awarded),'manual_review_required':bool(stable and higher and p['warnings'])}
        else:
            if role not in (source.ROLES[1],source.ROLES[2]):raise domain.Denied('Бонус недоступен для этой должности')
            position_key(c,p,first,payload,cut)
            qualified=sum(ms>=5*DAY_MS and not exemptions(c,s,member_id,day(d)) for d,ms in by_day.items())
            old=c.execute("SELECT MAX(period) FROM staff_tg_jobs WHERE kind='attendance_bonus' AND member_id=? AND period<? AND json_extract(result,'$.awarded')=1",(member_id,period)).fetchone()[0]
            cooldown=bool(old and (first-day(old)).days<14)
            manual=False
            for event in s['events'].values():
                if event.get('member_id')==member_id and event.get('kind')=='−Дни' and 'Поощрение за онлайн' in str(event.get('description','')):
                    try:d=day(event['day'])
                    except (ValueError,KeyError):continue
                    if first-timedelta(days=7)<=d<first+timedelta(days=14):manual=True;break
            awarded=qualified>=5 and not p['warnings'] and not p['oral'] and not cooldown and not manual and not exemptions(c,s,member_id,today)
            if awarded:
                if p.get('minus') is None:raise domain.Denied('Для этой должности дни не ограничены')
                before=p['minus'];p['minus']+=5
                events.append(record_event(s,p,'−Дни',f'Автоматически: {first:%d.%m}–{last:%d.%m.%Y} · 5 дней по 5+ часов',before,p['minus']));changes+=1
            result={'status':'applied','awarded':int(awarded),'minus':5 if awarded else 0,'qualified':qualified}
        if changes:
            s['revision']+=1;state_write(c,s)
        mark(c,kind,member_id,period,{**result,'events':events},now)
        return {**result,'events':events,'duplicate':False,'revision':s['revision']}
