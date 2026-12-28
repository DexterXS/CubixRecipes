"""Site-owned staff business calculations, tasks, scheduler and notices.

Existing Telegram behavior is preserved. No game currency issuance; ranking
returns crystals *to issue*. Actual personnel mutations use current domain
authorization, verified link/cutover and the existing atomic job ledger.
No long-running worker; an authenticated hourly wake runs a bounded batch.
"""
from __future__ import annotations
from datetime import date, datetime, timedelta, timezone
from calendar import monthrange
from concurrent.futures import ThreadPoolExecutor
from zoneinfo import ZoneInfo
import json
import os
import re
import secrets
from . import store as domain, source, shop
from . import telegram_jobs as jobs
from .telegram_bridge import meta,setmeta,state_read,state_write,quiet_until,now_ts,SERVER_IDS,ZONE,validate_telegram

DAY=timedelta(days=1)
HOUR=3_600_000
TOP_MINUTES=21*60
TOP_PRIZES=(200,150,100)
ROLES=source.ROLES[:5]
TERMS=dict(zip(ROLES,(21,30,50,70)))
MAX_JOBS=24
SHOP_STEPS=(
 ("Заявка на форуме","Проверь, что на форуме есть заявка на проверку магазина. Без заявки проверка магазина не проводится."),
 ("Разрешение","Проверь разрешение на открытие. Администратор в владельцах привата обычно означает оплату; иначе уточни у администрации и проверь тему магазина на форуме."),
 ("Оформление и безопасность","Проверь оформление и безопасность: простая коробка без дизайна не допускается, не должно быть опасных дыр в полу и бесплатной зарядки."),
 ("Товары и цены","Проверь каждый товар: цена от минимальной до минимальной × 1,2. Если минимальная цена неизвестна, уточни её у администрации; при расчёте по рецепту используй установленные цены материалов.\n\nСитуация с рынком: если цена ниже минимума, предупреди игрока и сохрани скриншот. Если он игнорирует предупреждение, применяется п. 3.3."),
 ("Действия по результату","При двух и более неверных ценниках магазин можно закрыть. Предметы без установленной минимальной цены не входят в этот подсчёт. Об отклонённой проверке сообщи администрации."),
 ("Запись проверки","Запиши проверку экрана и зафиксируй товары и цены. По таблице видео нужно загрузить на YouTube, а ссылку отправить в лог-канал Telegram."),
 ("Табличка","После успешного одобрения на варпе ставится табличка: «ОДОБРЕНО», дата и твой ник. Если одобрения нет, этот пункт не относится."),
)
SHOP_ANSWERS={'ok':'✅ Выполнено','issue':'⚠️ Проблема','na':'➖ Не относится'}
def validate_checklist(value,attachments):
    if not isinstance(value,dict) or set(value)-{'answers','notes'}:raise ValueError('Заполните чек-лист проверки')
    answers=value.get('answers');notes=value.get('notes','')
    if not isinstance(answers,dict) or set(answers)!={str(i) for i in range(len(SHOP_STEPS))} or any(v not in SHOP_ANSWERS for v in answers.values()):
        raise ValueError('Заполните все пункты проверки')
    if not isinstance(notes,str) or len(notes)>4000 or ('issue' in answers.values() and not notes.strip()):
        raise ValueError('Опишите найденные проблемы')
    if not attachments:raise ValueError('Приложите доказательства проверки')
    return {'answers':answers,'notes':notes.strip()}
ZONE_OBJ=ZoneInfo(ZONE)
MOSCOW=ZoneInfo('Europe/Moscow')

def enabled():return os.environ.get('STAFF_BUSINESS_AUTHORITY_ENABLED','').casefold()=='true'
def ready(database):
    if not enabled() or os.environ.get('STAFF_BUSINESS_BOOTSTRAP_ENABLED','').casefold()=='true':return False
    with database.reader() as c:return meta(c,'business_bootstrap_done')=='1'
def local_time(now):return datetime.fromtimestamp(now,ZONE_OBJ)
def salary_week(today):
    monday=today-today.weekday()*DAY
    return monday-7*DAY,monday-DAY
def day(v):
    if not isinstance(v,str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}',v):raise ValueError('Укажите дату ГГГГ-ММ-ДД')
    return date.fromisoformat(v)
def period(first,last):return {(first+i*DAY).isoformat() for i in range((last-first).days+1)}
def checked_online(p,first,last,online=None):
    rows=(online or source.online)(p['nick'],p['server'],str(first),str(last))
    by={r['day']:r['ms'] for r in rows}
    if set(by)!=period(first,last) or len(by)!=len(rows) or any(type(ms) is not int or ms<0 for ms in by.values()):
        raise source.SourceError('Неполные данные онлайна')
    return dict(sorted(by.items()))
def eligible(s,p):
    return p.get('active') and p.get('role') in ROLES and jobs.salary_eligible(s,p)
def promotion_data(s,p,today):
    term=TERMS.get(p['role']);deadline=None
    next_role=source.ROLES[source.ROLES.index(p['role'])+1] if p['role'] in source.ROLES[:-1] else None
    if p['role']=='Мл.Админ':status,text='manual','Повышение по решению управляющего'
    elif term is None:status,text='not_applicable','Для этой должности дата не рассчитывается'
    elif not p.get('started'):status,text='missing_date','Дата назначения пока не указана'
    else:
        deadline=day(p['started'])+timedelta(days=term+(p.get('plus') or 0)-(p.get('minus') or 0))
        remaining=max(0,(deadline-today).days);status='overdue' if deadline<today else 'due' if deadline==today else 'waiting'
        text=f'Расчётная дата {deadline:%d.%m.%Y}\nОсталось дней {remaining}'
    pending=any(r['member_id']==p['id'] and r['kind']=='promotion' and r['status']=='pending' for r in s['requests'].values())
    return {'member_id':p['id'],'text':text,'status':status,'deadline':str(deadline) if deadline else None,
            'remaining':max(0,(deadline-today).days) if deadline else None,'next_role':next_role,
            'can_request':bool(p.get('active') and deadline and deadline<today and not pending),'pending':pending,
            'salary_eligible':bool(eligible(s,p)),'oral':p.get('oral',0),'warnings':p.get('warnings',0)}
def request_kinds(s,p,today):
    kinds=list(domain.REQUEST_KINDS)
    if p.get('role')==ROLES[0]:kinds=[k for k in kinds if k not in ('shop','extra')]
    if p.get('role') in domain.MANAGER_ROLES:kinds.remove('purchase')
    if not promotion_data(s,p,today)['can_request']:kinds.remove('promotion')
    return kinds
def assert_promotion_request(s,p,today):
    if not promotion_data(s,p,today)['can_request']:raise domain.Denied('Срок повышения не наступил или заявка уже на рассмотрении')
def rank_rows(s,first,last,online=None):
    candidates=[p for p in s['members'].values() if eligible(s,p)]
    if not any(p.get('active') for p in s['members'].values()):raise source.SourceError('Состав недоступен')
    def score(p):
        values=checked_online(p,first,last,online)
        return {'member_id':p['id'],'nick':p['nick'],'server':p['server'],'minutes':sum(ms//60000 for ms in values.values())}
    # Legacy concurrency 6, all-or-nothing. No partial winners on transient outage.
    with ThreadPoolExecutor(max_workers=6) as pool:
        values=list(pool.map(score,candidates))
    values.sort(key=lambda r:(-r['minutes'],r['nick'].casefold(),r['server']))
    seen=set();rows=[]
    for r in values:
        nick=r['nick'].casefold()
        if nick in seen:continue
        seen.add(nick);rows.append({**r,'rank':len(rows)+1})
    return rows
def weekly_top(database,end,*,save=False,now=None,online=None):
    now=now_ts() if now is None else now
    first=end-7*DAY
    with database.reader() as c:
        stored=c.execute('SELECT * FROM staff_business_top WHERE end_day=?',(str(end),)).fetchone()
        if stored:return {**json.loads(stored['body']),'saved':True,'computed_at':stored['computed_at']}
        s=state_read(c)
    digest=domain.digest(sorted((p['id'],p['nick'],p['server'],p['role'],p.get('active')) for p in s['members'].values()))
    qualified=[x for x in rank_rows(s,first,end,online) if x['minutes']>=TOP_MINUTES][:3]
    start=3-len(qualified)
    winners=[{**r,'rank':start+i+1,'prize':TOP_PRIZES[start+i]} for i,r in enumerate(qualified)]
    result={'first':str(first),'end':str(end),'winners':winners,'status':'complete' if winners else 'no_winners',
            'minimum_minutes':TOP_MINUTES,'prizes':list(TOP_PRIZES),'rules':{'days':8,'minimum_minutes':TOP_MINUTES,
            'prizes':list(TOP_PRIZES),'excluded_roles':list(source.ROLES[5:]),'global_rank':True,'dedupe_nick':True,'shortfall_rank':'right_aligned'},'saved':False,'computed_at':now,'issuance':'manual_list_only'}
    if save:
        with database.transaction() as c:
            current=state_read(c)
            if domain.digest(sorted((p['id'],p['nick'],p['server'],p['role'],p.get('active')) for p in current['members'].values()))!=digest:
                raise domain.Conflict('Состав изменился; повторите расчёт')
            c.execute('INSERT OR IGNORE INTO staff_business_top VALUES(?,?,?,?)',(str(end),json.dumps(result,ensure_ascii=False),now,digest))
            stored=c.execute('SELECT * FROM staff_business_top WHERE end_day=?',(str(end),)).fetchone()
            return {**json.loads(stored['body']),'saved':True,'computed_at':stored['computed_at']}
    return result
def historical_week(today,selected=None):
    oldest=today-29*DAY;earliest=oldest-oldest.weekday()*DAY;current=today-today.weekday()*DAY
    week=selected or current-7*DAY
    if week.weekday()!=0 or not earliest<=week<=current:raise ValueError('Неделя вне последних 30 дней')
    return week,max(week,oldest),min(week+6*DAY,today),earliest,current
def three_months_ago(today):
    year,month=divmod(today.year*12+today.month-4,12)
    return date(year,month+1,min(today.day,monthrange(year,month+1)[1]))
def online_summary(p,today,payload,online=None):
    oldest=three_months_ago(today);current=today.replace(day=1);month=payload.get('month')
    prev=nxt=None
    if month:
        if not isinstance(month,str) or not re.fullmatch(r'\d{4}-\d{2}',month):raise ValueError('Укажите месяц')
        selected=day(month+'-01')
        if not oldest.replace(day=1)<=selected<=current:raise ValueError('Онлайн доступен за последние три месяца')
        last_month=selected.replace(day=monthrange(selected.year,selected.month)[1])
        first,last=max(selected,oldest),min(last_month,today)
        prev=(selected-DAY).strftime('%Y-%m') if selected>oldest.replace(day=1) else None
        nxt=(last_month+DAY).strftime('%Y-%m') if selected<current else None
    elif payload.get('scope')=='quarter':first,last=oldest,today
    elif payload.get('first') or payload.get('last'):
        first,last=day(payload.get('first')),day(payload.get('last'))
        if not oldest<=first<=last<=today or (last-first).days>92:raise ValueError('Период вне последних трёх месяцев')
    else:first,last=today-7*DAY,today
    values=checked_online(p,first,last,online);total=sum(values.values());active=sum(x>0 for x in values.values())
    best_day,best_ms=max(values.items(),key=lambda x:x[1]) if active else (None,0)
    monthly={}
    for d,ms in values.items():monthly[d[:7]]=monthly.get(d[:7],0)+ms
    return {'member_id':p['id'],'first':str(first),'end':str(last),'days':[{'day':d,'ms':v} for d,v in values.items()],
            'total_ms':total,'active_days':active,'average_active_ms':total//active if active else 0,'best_day':best_day,'best_ms':best_ms,
            'monthly':[{'month':m,'ms':v} for m,v in monthly.items()],'earliest_month':oldest.strftime('%Y-%m'),'current_month':current.strftime('%Y-%m'),'prev_month':prev,'next_month':nxt}
def task_id(kind,mid,first):return 'bt:'+domain.digest([kind,mid,str(first)])[:32]
def create_task(c,kind,p,first,now):
    last=first+6*DAY;ident=task_id(kind,p['id'],first)
    c.execute('INSERT OR IGNORE INTO staff_business_tasks(id,kind,member_id,week_start,week_end,created_at) VALUES(?,?,?,?,?,?)',(ident,kind,p['id'],str(first),str(last),now))
    return ident
def sync_tasks(database,s,links,now):
    if not enabled():return
    first,last=salary_week(local_time(now).date())
    with database.transaction() as c:
        for mid,link in links.items():
            p=s['members'].get(mid)
            if not p or not p.get('active'):continue
            if eligible(s,p) and first>=jobs.first_allowed(c,mid,link,now,'salary'):
                ident=create_task(c,'salary',p,first,now)
                c.execute("UPDATE staff_business_tasks SET status='pending',version=version+1,completed_at=NULL WHERE id=? AND status='excluded'",(ident,))
            # Current and historical job ledger is authority, not the bot cache.
            for row in c.execute("SELECT period,result FROM staff_tg_jobs WHERE member_id=? AND kind='discipline_oral' AND period>=?",(mid,str(first-86*DAY))):
                result=json.loads(row['result'])
                if result.get('manual_review_required') and not jobs.result_for(c,'discipline_review',mid,row['period']):
                    create_task(c,'discipline',p,day(row['period']),now)
        for row in c.execute("SELECT key FROM staff_tg_meta WHERE key LIKE 'position:%'"):
            mid=row['key'][len('position:'):];p=s['members'].get(mid)
            if p:pending_period(c,p,day('1970-01-01'),local_time(now).date(),now)
        for t in c.execute("SELECT * FROM staff_business_tasks WHERE status='pending'"):
            p=s['members'].get(t['member_id'])
            ledger=jobs.result_for(c,'salary' if t['kind']=='salary' else 'discipline_review',t['member_id'],t['week_start'])
            if ledger:
                status='rejected' if ledger.get('decision')=='rejected' else 'approved'
                c.execute("UPDATE staff_business_tasks SET status=?,amount_dc=COALESCE(?,amount_dc),online_ms=COALESCE(?,online_ms),suggested_dc=COALESCE(?,suggested_dc),completed_at=?,version=version+1 WHERE id=?",(status,ledger.get('amount'),ledger.get('online_ms'),ledger.get('suggested_dc'),now,t['id']))
            elif not p or not p.get('active') or t['kind']=='salary' and not eligible(s,p):
                c.execute("UPDATE staff_business_tasks SET status='excluded',completed_at=?,version=version+1 WHERE id=?",(now,t['id']))
def refresh_salary_quote(database,ident,online=None):
    with database.reader() as c:
        t=c.execute('SELECT * FROM staff_business_tasks WHERE id=?',(ident,)).fetchone();s=state_read(c)
        if not t or t['kind']!='salary' or t['status']!='pending' or t['suggested_dc'] is not None:return
        p=s['members'].get(t['member_id'])
        if not p or not eligible(s,p):return
    total=sum(checked_online(p,day(t['week_start']),day(t['week_end']),online).values());amount=(total//HOUR)*10
    with database.transaction() as c:
        latest=state_read(c);current=latest['members'].get(p['id'])
        if not current or not eligible(latest,current) or any(current[k]!=p[k] for k in ('nick','server','role')):raise domain.Conflict('Состав изменился')
        c.execute("UPDATE staff_business_tasks SET online_ms=?,suggested_dc=?,amount_dc=CASE WHEN edit_reason='' THEN ? ELSE amount_dc END WHERE id=? AND status='pending' AND suggested_dc IS NULL",(total,amount,amount,ident))
def task_rows(database,s,user,server,payload,links,*,now,online=None):
    mid_filter=payload.get('member_id');kind='salary' if payload['section']=='salary_tasks' else 'discipline'
    right='staff:balance' if kind=='salary' else 'staff:discipline'
    own,managed=domain.scope(s,user)
    if not domain.root(user) and (server not in managed or not domain.permitted(user,right,server)):raise domain.Denied('Нет доступа к задачам')
    sync_tasks(database,s,links,now)
    exact=payload.get('task_id');offset=payload.get('offset',0);limit=payload.get('limit',20)
    if type(offset) is not int or offset<0 or type(limit) is not int or not 1<=limit<=100:raise ValueError('Некорректная страница')
    if exact:
        with database.reader() as c:
            target=c.execute('SELECT * FROM staff_business_tasks WHERE id=? AND kind=?',(exact,kind)).fetchone()
            if not target or s['members'].get(target['member_id'],{}).get('server')!=server or (not domain.root(user) and (target['member_id'] in own or s['members'].get(target['member_id'],{}).get('source_role') in domain.MANAGER_ROLES)):
                raise domain.Denied('Нет доступа к задаче')
        if kind=='salary':
            try:refresh_salary_quote(database,exact,online)
            except source.SourceError:pass
    with database.reader() as c:
        candidates=[]
        for t in c.execute("SELECT * FROM staff_business_tasks WHERE kind=? ORDER BY week_start DESC,id",(kind,)):
            p=s['members'].get(t['member_id'])
            if not p or p['server']!=server or (mid_filter and p['id']!=mid_filter) or (exact and t['id']!=exact):continue
            if not exact and payload.get('status','pending')!='all' and t['status']!=payload.get('status','pending'):continue
            if not domain.root(user) and (p['id'] in own or p.get('source_role') in domain.MANAGER_ROLES):continue
            result={**dict(t),'nick':p['nick'],'server':p['server']}
            # Account identifiers are not returned across the domain boundary.
            result.pop('reviewed_by',None)
            if exact and kind=='discipline':
                try:
                    ev=jobs.prepare_discipline_review(database,user,server,{'op':'action','value':{'kind':'unwarn','member_id':p['id']},'period_start':t['week_start'],'period_end':t['week_end']},now=now,online=online)
                    jobs.validate_discipline_review(c,s,p,ev)
                    result['can_accept']=True;result['days']=[{'day':d,'ms':v} for d,v in sorted(ev['actual'].items())]
                except (ValueError,source.SourceError):
                    result['can_accept']=False;result['days']=[]
            candidates.append(result)
    return {'rows':candidates[offset:offset+limit],'total':len(candidates),'next_offset':offset+limit if len(candidates)>offset+limit else None,'revision':s['revision']}
def change_task(database,user,server,payload,*,now,online=None):
    op=payload.get('op');ident=payload.get('task_id');version=payload.get('version')
    if op not in ('salary_edit','salary_approve','discipline_accept','discipline_decline') or not isinstance(ident,str) or type(version) is not int:raise ValueError('Некорректная задача')
    kind='salary' if op.startswith('salary') else 'discipline';right='staff:balance' if kind=='salary' else 'staff:discipline'
    with database.reader() as c:
        t=c.execute('SELECT * FROM staff_business_tasks WHERE id=? AND kind=?',(ident,kind)).fetchone();s=state_read(c)
        p=s['members'].get(t['member_id']) if t else None
        if not p or p['server']!=server or not domain.can_manage(s,user,p) or not domain.permitted(user,right,server) or not p['active']:
            raise domain.Denied('Нет доступа к задаче')
        if not domain.root(user) and (p['id'] in domain.scope(s,user)[0] or p.get('source_role') in domain.MANAGER_ROLES):raise domain.Denied('Нет доступа к своему/равному досье')
    if t['status']!='pending':
        return {'task':{**dict(t),'nick':p['nick'],'server':p['server'],'reviewed_by':None},'revision':s['revision'],'duplicate':True}
    if kind=='salary':refresh_salary_quote(database,ident,online)
    evidence=None
    if op=='discipline_accept':
        evidence=jobs.prepare_discipline_review(database,user,server,{'op':'action','value':{'kind':'unwarn','member_id':p['id']},
            'period_start':t['week_start'],'period_end':t['week_end']},now=now,online=online)
    with database.transaction() as c:
        s=state_read(c);database.event_baseline(c,s);t=c.execute('SELECT * FROM staff_business_tasks WHERE id=?',(ident,)).fetchone();p=s['members'].get(t['member_id']) if t else None
        if not p or not p.get('active') or p['server']!=server or not domain.can_manage(s,user,p) or not domain.permitted(user,right,server):
            raise domain.Denied('Нет доступа к задаче')
        if not domain.root(user) and (p['id'] in domain.scope(s,user)[0] or p.get('source_role') in domain.MANAGER_ROLES):raise domain.Denied('Нет доступа')
        if t['status']!='pending' or t['version']!=version:raise domain.Conflict('Задача изменилась; обновите карточку')
        if kind=='salary':
            if not eligible(s,p) or jobs.result_for(c,'salary',p['id'],t['week_start']):raise domain.Conflict('Зарплата уже обработана или недоступна')
            if t['suggested_dc'] is None:raise domain.Conflict('Сначала необходимо загрузить онлайн')
            if op=='salary_edit':
                amount=payload.get('amount_dc');reason=str(payload.get('reason') or '').strip()
                if type(amount) is not int or not 0<=amount<=1000000 or not reason or len(reason)>2000:raise ValueError('Укажите сумму и причину')
                c.execute("UPDATE staff_business_tasks SET amount_dc=?,edit_reason=?,version=version+1 WHERE id=?",(amount,reason,ident))
                s['audit'].append({'event':ident,'member_id':p['id'],'operation':'salary_edit','at':domain.now(),'by':domain.actor(user),'amount':amount,'reason':reason})
            else:
                amount=t['amount_dc']
                if type(amount) is not int or amount<0:raise domain.Conflict('Некорректная сумма')
                reason=f"Зарплата: {t['week_start']}–{t['week_end']}"+(' · '+t['edit_reason'][:1900] if t['edit_reason'] else '')
                if amount:domain.action(s,user,{'member_id':p['id'],'kind':'credit','amount':amount,'reason':reason})
                s['audit'].append({'event':ident,'member_id':p['id'],'operation':'salary_approve','at':domain.now(),'by':domain.actor(user),'amount':amount,'period':t['week_start'],'reason':reason})
                jobs.mark(c,'salary',p['id'],t['week_start'],{'status':'applied','amount':amount,'manual':True},now)
                c.execute("UPDATE staff_business_tasks SET status='approved',version=version+1,completed_at=?,reviewed_by=? WHERE id=?",(now,domain.actor(user),ident))
        else:
            if jobs.result_for(c,'discipline_review',p['id'],t['week_start']):raise domain.Conflict('Неделя уже обработана')
            if op=='discipline_accept':
                jobs.validate_discipline_review(c,s,p,evidence)
                domain.action(s,user,{'member_id':p['id'],'kind':'unwarn','amount':1,'reason':f"Поощрение за онлайн: {t['week_start']}–{t['week_end']}"})
            status='approved' if op=='discipline_accept' else 'rejected'
            s['audit'].append({'event':ident,'member_id':p['id'],'operation':'discipline_review','at':domain.now(),'by':domain.actor(user),'decision':status,'period':t['week_start']})
            jobs.mark(c,'discipline_review',p['id'],t['week_start'],{'status':'applied','awarded':int(status=='approved'),'manual':True,'decision':status},now)
            c.execute("UPDATE staff_business_tasks SET status=?,version=version+1,completed_at=?,reviewed_by=? WHERE id=?",(status,now,domain.actor(user),ident))
        s['revision']+=1;state_write(c,s);t=dict(c.execute('SELECT * FROM staff_business_tasks WHERE id=?',(ident,)).fetchone());t.pop('reviewed_by',None)
        return {'task':{**t,'nick':p['nick'],'server':p['server']},'revision':s['revision'],'duplicate':False}
def purchase_quote(s,user,p,server,payload):
    own,_=domain.scope(s,user)
    if p['id'] not in own or not domain.permitted(user,'staff:request',server):raise domain.Denied('Нет доступа к покупке')
    item=s['items'].get(payload.get('item_id'))
    out={'name':item.get('name') if item else None,'unit_dc':item.get('price') if item else None,
         'total_dc':None,'balance_dc':p.get('balance'),'can_submit':False,'reason':None}
    try:
        if not item or not item.get('active'):raise ValueError('Выберите доступный товар')
        if p['role'] in domain.MANAGER_ROLES:raise ValueError('У этой должности нет расчётов Dark Coin')
        out['total_dc']=shop.purchase_cost(item,payload.get('quantity',1),server)
        if out['total_dc']>p['balance']:raise ValueError('Недостаточно Dark Coin')
        out['can_submit']=True
    except ValueError as exc:out['reason']=str(exc)
    return out
def visible_person(s,user,server,mid):
    p=s['members'].get(mid)
    if not p or p['server']!=server or not domain.can_read(s,user,p):raise domain.Denied('Нет доступа к сотруднику')
    return p
def admin_summary(database,s,user,server,links,now):
    own,managed=domain.scope(s,user)
    if not domain.root(user) and server not in managed:raise domain.Denied('Нет доступа к задачам')
    sync_tasks(database,s,links,now)
    ids={p['id'] for p in s['members'].values() if p['server']==server}
    counts={'salary_pending':0,'discipline_pending':0,'attendance_pending':0}
    rights={'salary':'staff:balance','discipline':'staff:discipline','attendance_review':'staff:days'}
    with database.reader() as c:
        for t in c.execute("SELECT kind,member_id FROM staff_business_tasks WHERE status='pending'"):
            if t['member_id'] in ids and domain.permitted(user,rights[t['kind']],server):
                counts[{'salary':'salary_pending','discipline':'discipline_pending','attendance_review':'attendance_pending'}[t['kind']]]+=1
        starts=[str(jobs.first_allowed(c,mid,links[mid],now,'attendance_day')) for mid in ids&links.keys()]
        counts['last_run']=json.loads(meta(c,'business_last_run','null'))
    counts['problem_pending']=sum(r['kind']=='problem' and r['status']=='pending' and r['member_id'] in ids for r in s['requests'].values()) if domain.permitted(user,'staff:review',server) else 0
    return {**counts,'attendance_issues':counts['attendance_pending'],'automation_enabled':enabled() and jobs.enabled(),'automation_start':min(starts) if starts else None}
def attendance_issues(database,s,user,server):
    if not domain.root(user) and (server not in domain.scope(s,user)[1] or not domain.permitted(user,'staff:days',server)):raise domain.Denied('Нет доступа')
    rows=[]
    with database.reader() as c:
        for t in c.execute("SELECT * FROM staff_business_tasks WHERE kind='attendance_review' AND status='pending' ORDER BY week_start LIMIT 1000"):
            p=s['members'].get(t['member_id'])
            if not p or p['server']!=server:continue
            if not domain.root(user) and (p['id'] in domain.scope(s,user)[0] or p.get('source_role') in domain.MANAGER_ROLES):continue
            if len(rows)>=100:break
            row={k:t[k] for k in ('id','member_id','version','status','week_start','week_end')}
            rows.append({**row,'nick':p['nick'],'server':p['server'],'first':t['week_start'],'last':t['week_end'],'can_close':True,'message':'Период до смены должности требует ручной проверки. Автоматические дни за него не начислятся.'})
    return {'rows':rows,'total':len(rows)}
def close_attendance(database,user,server,payload,now):
    with database.transaction() as c:
        s=state_read(c);t=c.execute("SELECT * FROM staff_business_tasks WHERE id=? AND kind='attendance_review'",(payload.get('task_id'),)).fetchone()
        p=s['members'].get(t['member_id']) if t else None
        if not p or p['server']!=server or not domain.can_manage(s,user,p) or not domain.permitted(user,'staff:days',server):
            raise domain.Denied('Нет доступа')
        if not domain.root(user) and (p['id'] in domain.scope(s,user)[0] or p.get('source_role') in domain.MANAGER_ROLES):raise domain.Denied('Нет доступа')
        if t['status']=='closed':return {'status':'closed','duplicate':True,'revision':s['revision']}
        if t['status']!='pending' or type(payload.get('version')) is not int or t['version']!=payload['version']:
            raise domain.Conflict('Период изменился')
        c.execute("UPDATE staff_business_tasks SET status='closed',version=version+1,completed_at=?,reviewed_by=? WHERE id=?",(now,domain.actor(user),t['id']))
        s['audit'].append({'event':t['id'],'operation':'attendance_review','member_id':p['id'],'by':domain.actor(user),'at':domain.now(),'first':t['week_start'],'last':t['week_end']})
        s['revision']+=1;state_write(c,s);return {'status':'closed','duplicate':False,'revision':s['revision']}
def pending_period(c,p,cut,today,now):
    raw=meta(c,'position:'+p['id'])
    if not raw:return
    try:old=json.loads(raw)
    except ValueError:return
    if p.get('active') and old.get('role')==p['role'] and old.get('site_started')==(p.get('started') or ''):return
    marker='business_position_review:'+domain.digest([p['id'],old['key']])
    if meta(c,marker)=='1':return
    first=day(old['key'].rsplit('|',1)[-1]);new_start=day(p['started']) if p.get('active') and p.get('started') else today
    if new_start<=first:new_start=today
    last=new_start-DAY
    completed=c.execute("SELECT MAX(day) FROM staff_tg_attendance WHERE member_id=? AND position=?",(p['id'],old['key'])).fetchone()[0]
    if completed:first=max(first,day(completed)+DAY)
    first=max(first,cut)
    if first<=last:
        ident=task_id('attendance_review',p['id'],first)
        c.execute("INSERT OR IGNORE INTO staff_business_tasks(id,kind,member_id,week_start,week_end,created_at) VALUES(?,'attendance_review',?,?,?,?)",(ident,p['id'],str(first),str(last),now))
    setmeta(c,marker,'1')
def due_jobs(database,s,links,now):
    local=local_time(now);today=local.date();week,last=salary_week(today)
    people=sorted((p for p in s['members'].values() if p['id'] in links and p.get('active') and p.get('role') in ROLES),key=lambda p:p['id'])
    out=[]
    with database.transaction() as c:
        cursor=meta(c,'business_jobs_cursor','');split=next((i for i,p in enumerate(people) if p['id']>cursor),0)
        people=people[split:]+people[:split]
        for p in people:
            mid=p['id'];link=links[mid];start=day(p['started']) if p.get('started') else None
            def allowed(kind):
                floor=jobs.first_allowed(c,mid,link,now,kind)
                return max(floor,start) if start and kind!='salary' else floor
            candidates=[]
            if week>=allowed('salary') and (today!=week+7*DAY or local.hour>=9) and eligible(s,p):
                t=c.execute("SELECT edit_reason,status FROM staff_business_tasks WHERE kind='salary' AND member_id=? AND week_start=?",(mid,str(week))).fetchone()
                if not t or (not t['edit_reason'] and t['status']=='pending'):candidates.append(('salary',week,last))
            cut=allowed('attendance_day')
            pending_period(c,p,jobs.first_allowed(c,mid,link,now,'attendance_day'),today,now)
            # Do not jump a hole in the authoritative job ledger.
            first=max(cut,today-93*DAY)
            for r in c.execute("SELECT period FROM staff_tg_jobs WHERE kind='attendance_day' AND member_id=? AND period>=? ORDER BY period",(mid,str(first))):
                if r['period']!=str(first):break
                first+=DAY
            if first<today:candidates.append(('attendance_day',first,first))
            if first>last:
                if p['role'] in ROLES[1:3] and week>=allowed('attendance_bonus'):candidates.append(('attendance_bonus',week,last))
                if week>=allowed('discipline_oral') and (p.get('oral',0)>0 or p.get('warnings',0)>0):candidates.append(('discipline_oral',week,last))
            for kind,f,l in candidates:
                if jobs.result_for(c,kind,mid,str(f)):continue
                if len(out)>=MAX_JOBS:break
                out.append((p,link,kind,f,l))
            setmeta(c,'business_jobs_cursor',mid)
            if len(out)>=MAX_JOBS:break
    return out
def weekly_stage(local):
    if local.weekday()==6 and local.hour>=18:
        sunday=local.date();stage='reminder' if local.hour>=21 else 'first'
    elif local.weekday()==0 and local.hour<12:sunday=local.date()-DAY;stage='overdue'
    else:return None
    start=datetime.combine(sunday-6*DAY,datetime.min.time(),ZONE_OBJ)
    return sunday,stage,start.astimezone(timezone.utc)
def report_missing(s,p,sunday,start,*,connection=None):
    if not p.get('active') or p.get('role') not in ROLES:return False
    # Imported protections can include approved leave spanning the archival
    # cutover. Conservatively avoid a false reminder during that interval.
    if connection is not None:
        try:
            if any(r['first']<=str(sunday)<=r['last'] for r in json.loads(meta(connection,'exempt_ranges:'+p['id'],'[]'))):return False
        except (ValueError,TypeError,KeyError):return False
    for r in s['requests'].values():
        if r['member_id']!=p['id']:continue
        if r['kind']=='weekly' and r['status'] in ('pending','approved'):
            try:t=datetime.fromisoformat(r['created'].replace('Z','+00:00'));t=t if t.tzinfo else t.replace(tzinfo=timezone.utc)
            except (ValueError,TypeError):continue
            if t>=start:return False
        if r['kind']=='leave' and r['status']=='approved':
            d=r.get('details') or {}
            if d.get('period_start') and d.get('period_end') and d['period_start']<=str(sunday)<=d['period_end']:return False
    return True
def enqueue(c,link,event,mid,body,now,legacy_keys=()):
    if not link or not link.get('notifications_enabled'):return 0
    right={'salary':'staff:balance','discipline':'staff:discipline','promotion':'staff:promote','weekly':'staff:review'}.get(body.get('business_type'))
    if body.get('audience')=='admin' and right and right not in link.get('business_rights',[]) and not link.get('business_root'):return 0
    tid=link['telegram_id'];uid=link['user_id']
    if any(c.execute('SELECT 1 FROM staff_business_dedup WHERE event_key=? AND telegram_id=?',(k,tid)).fetchone() for k in (event,*legacy_keys)):return 0
    current=c.execute('SELECT * FROM staff_tg_links WHERE telegram_id=? AND user_id=? AND notifications_enabled=1',(tid,uid)).fetchone()
    if not current:return 0
    payload={'event_id':event,'member_id':mid,'kind':'Служебное уведомление','source':'site','description':body['text'],**body}
    return c.execute('INSERT OR IGNORE INTO staff_tg_outbox(event_id,member_id,telegram_id,user_id,payload,available_at) VALUES(?,?,?,?,?,?)',
                     (event,mid,tid,uid,json.dumps(payload,ensure_ascii=False),quiet_until(current,now))).rowcount
def notification_intents(database,s,links,admin_links,now,top=None):
    local=local_time(now);today=local.date();count=0
    with database.transaction() as c:
        # Keep job and notice decisions durable; recipient rights will also be
        # rechecked before a leased message is delivered.
        stage=weekly_stage(local)
        # Old approved reports are archival-only. Do not remind anyone for a
        # report period that overlaps transition; first complete site week
        # resumes normally. This avoids false overdue reports after cutover.
        if stage and int(meta(c,'business_bootstrap_at','0'))>int(stage[2].timestamp()):stage=None
        if stage:
            sunday,part,start=stage
            for mid,link in links.items():
                p=s['members'].get(mid)
                if not p or not report_missing(s,p,sunday,start,connection=c):continue
                srv=p['server'];tid=link['telegram_id']
                legacy=[f'weekly:{sunday}:{part}:{tid}:{srv}',f'weekly:{sunday}:{part}:{tid}']
                event='business:weekly:'+domain.digest([str(sunday),part,mid])[:32]
                common={'server':srv,'nick':p['nick'],'business_type':'weekly','sunday':str(sunday),'stage':part,'period_start':start.isoformat()}
                if part=='overdue':
                    for admin in admin_links.get(srv,[]):
                        count+=enqueue(c,admin,event,mid,{**common,'audience':'admin','text':f"Еженедельный отчёт не сдан\n{p['nick']} · {srv}\nНеделя до {sunday:%d.%m.%Y}",'action':'staff'},now,legacy)
                else:
                    title='Пора сдать еженедельный отчёт' if part=='first' else 'Повторное напоминание: отчёт ещё не сдан'
                    count+=enqueue(c,link,event,mid,{**common,'audience':'owner','text':title+'\nПришли материалы через кнопку ниже.','action':'weekly_report'},now,legacy)
        if local.hour>=9:
            for mid,link in links.items():
                p=s['members'].get(mid)
                if not p or not p.get('active'):continue
                d=promotion_data(s,p,today)
                if d['status'] not in ('due','overdue'):continue
                srv=p['server'];tid=link['telegram_id']
                legacy=[f"promotion:{tid}:{srv}:{p['role']}:{p['started']}",f"promotion:{tid}:{p['role']}:{p['started']}"]
                event='business:promotion:'+domain.digest([mid,p['role'],p.get('started')])[:32]
                for admin in admin_links.get(srv,[]):
                    count+=enqueue(c,admin,event,mid,{'server':srv,'nick':p['nick'],'business_type':'promotion','audience':'admin',
                        'role':p['role'],'started':p.get('started'),'text':f"Подошёл срок повышения\n{p['nick']} · {srv}\n{p['role']} → {d['next_role']}\nРасчётная дата {day(d['deadline']):%d.%m.%Y}\nУстники: {p.get('oral',0)}/3 · Выговоры: {p.get('warnings',0)}/3",'action':'staff'},now,legacy)
            first,last=salary_week(today)
            for srv,admins in admin_links.items():
                due=[t for t in c.execute("SELECT * FROM staff_business_tasks WHERE kind='salary' AND status='pending' AND week_start=?",(str(first),)) if s['members'].get(t['member_id'],{}).get('server')==srv]
                if due:
                    for admin in admins:
                        count+=enqueue(c,admin,'business:salary:'+domain.digest([str(first),srv])[:32],due[0]['member_id'],
                            {'server':srv,'business_type':'salary','audience':'admin','week_start':str(first),'action':'salary_tasks',
                             'text':f"💰 Зарплата за {first:%d.%m}–{last:%d.%m.%Y}\nОсталось проверить: {len(due)}. Автовыплата по понедельникам в 09:00. Изменённые суммы подтверждаются вручную."},now,[f'salary_tasks:{first}:{srv}'])
        for t in c.execute("SELECT * FROM staff_business_tasks WHERE kind='discipline' AND status='pending'"):
            p=s['members'].get(t['member_id'])
            if not p:continue
            for admin in admin_links.get(p['server'],[]):
                if not admin.get('business_root') and (p['id'] in admin.get('business_own',[]) or p.get('source_role') in domain.MANAGER_ROLES):continue
                count+=enqueue(c,admin,'business:discipline:'+t['id'],p['id'],{'server':p['server'],'nick':p['nick'],'business_type':'discipline',
                    'audience':'admin','task_id':t['id'],'action':'discipline_tasks','text':f"📋 Предложение сайта по снятию взыскания: {p['nick']} · {p['server']}. Решение за администратором."},now)
        if top and top['winners']:
            recipient_scopes={}
            for srv,admins in admin_links.items():
                for link in admins:recipient_scopes.setdefault(link['telegram_id'],(link,set()))[1].add(srv)
            for link,servers in recipient_scopes.values():
                visible=[r for r in top['winners'] if r['server'] in servers]
                if not visible:continue
                texts=[f"{r['rank']}. {r['nick']} · {r['server']} · {r['minutes']//60} ч {r['minutes']%60:02} мин · 💎 {r['prize']}" for r in visible]
                event='business:top:'+top['end']
                count+=enqueue(c,link,event,visible[0]['member_id'],{'server':visible[0]['server'],'servers':sorted({r['server'] for r in visible}),
                      'business_type':'top','audience':'admin','action':'top','end':top['end'],
                      'text':'💎 Кристаллы к выдаче\n'+f"🏆 {top['first']}–{top['end']}\n"+'\n'.join(texts)},now,['weekly_top:'+top['end']])
    return count
def notice_valid(database,s,row,links,admins,now):
    try:body=json.loads(row['payload'])
    except ValueError:return False
    if not enabled() or not str(row['event_id']).startswith('business:'):return False
    p=s['members'].get(row['member_id']);srv=body.get('server');typ=body.get('business_type')
    def match(link):return link and link['telegram_id']==row['telegram_id'] and link['user_id']==row['user_id']
    if body.get('audience')=='owner':
        if not match(links.get(row['member_id'])):return False
    elif body.get('audience')=='admin':
        scopes=body.get('servers') or [srv]
        right={'salary':'staff:balance','discipline':'staff:discipline','promotion':'staff:promote','weekly':'staff:review'}.get(typ)
        if not all(any(match(link) and (not right or right in link.get('business_rights',[]) or link.get('business_root')) for link in admins.get(server,[])) for server in scopes):return False
    else:return False
    if typ=='weekly':
        if not p or p.get('server')!=srv:return False
        sunday=day(body['sunday'])
        if local_time(now).date()>sunday+2*DAY:return False
        with database.reader() as c:return report_missing(s,p,sunday,datetime.fromisoformat(body['period_start']),connection=c)
    if typ=='promotion':
        return bool(p and p.get('active') and p['server']==srv and p['role']==body['role'] and p.get('started')==body.get('started') and promotion_data(s,p,local_time(now).date())['status'] in ('due','overdue'))
    if typ=='salary':
        with database.reader() as c:
            return any(s['members'].get(x['member_id'],{}).get('server')==srv and eligible(s,s['members'].get(x['member_id'],{})) for x in c.execute("SELECT member_id FROM staff_business_tasks WHERE kind='salary' AND status='pending' AND week_start=?",(body['week_start'],)))
    if typ=='discipline':
        if not p or p['server']!=srv or not p.get('active') or not p.get('warnings'):return False
        if not any(match(link) and (link.get('business_root') or (p['id'] not in link.get('business_own',[]) and p.get('source_role') not in domain.MANAGER_ROLES)) for link in admins.get(srv,[])):return False
        with database.reader() as c:return bool(c.execute("SELECT 1 FROM staff_business_tasks WHERE id=? AND status='pending'",(body['task_id'],)).fetchone())
    if typ=='top':
        # The frozen list must still exist; no recalculation for a scoped admin.
        with database.reader() as c:return bool(c.execute('SELECT 1 FROM staff_business_top WHERE end_day=?',(body['end'],)).fetchone())
    return False
def tick(database,links,admin_links,*,now=None,online=None):
    now=now_ts() if now is None else now
    if not enabled():return {'status':'disabled','jobs':0,'notifications_enqueued':0}
    if os.environ.get('STAFF_BUSINESS_BOOTSTRAP_ENABLED','').casefold()=='true':return {'status':'bootstrap_open','jobs':0,'notifications_enqueued':0}
    with database.transaction() as c:
        if meta(c,'business_bootstrap_done')!='1':return {'status':'bootstrap_required','jobs':0,'notifications_enqueued':0}
        if now<int(meta(c,'business_lease_until','0')):return {'status':'in_progress','jobs':0,'notifications_enqueued':0}
        if int(meta(c,'business_last_success','0'))//3600>=now//3600:return {'status':'not_due','jobs':0,'notifications_enqueued':0}
        token=secrets.token_hex(16);setmeta(c,'business_lease_token',token);setmeta(c,'business_lease_until',now+900);s=state_read(c)
    done=deferred=0;top=None;notices=0
    try:
        sync_tasks(database,s,links,now)
        if jobs.enabled():
            candidates=due_jobs(database,s,links,now)
            def process(group):
                ok=fail=0
                for p,link,kind,first,last in group:
                    data={'member_id':p['id'],'server_id':SERVER_IDS[p['server']],'job_kind':kind,'period_start':str(first),'period_end':str(last)}
                    if p.get('started') and kind!='salary':data['position_started']=p['started']
                    try:
                        result=jobs.system_job(database,data,link,now=now,online=online)
                        if result.get('status') in ('applied','imported'):ok+=1
                        else:fail+=1
                    except (ValueError,source.SourceError):fail+=1
                return ok,fail
            groups={}
            for job in candidates:groups.setdefault(job[0]['id'],[]).append(job)
            with ThreadPoolExecutor(max_workers=4) as pool:
                for ok,fail in pool.map(process,groups.values()):done+=ok;deferred+=fail
        with database.reader() as c:s=state_read(c)
        sync_tasks(database,s,links,now)
        local=local_time(now)
        if local.weekday()==0 and local.hour>=9:
            try:top=weekly_top(database,local.date()-DAY,save=True,now=now,online=online)
            except (ValueError,source.SourceError):deferred+=1
        notices=notification_intents(database,s,links,admin_links,now,top)
        result={'status':'complete','jobs':done,'deferred':deferred,'notifications_enqueued':notices,'at':now}
        with database.transaction() as c:
            setmeta(c,'business_last_run',json.dumps(result));setmeta(c,'business_last_success',now)
        return result
    finally:
        with database.transaction() as c:
            if meta(c,'business_lease_token')==token:setmeta(c,'business_lease_until',0)
def bootstrap(database,s,links,admin_links,payload,now):
    if enabled() or os.environ.get('STAFF_BUSINESS_BOOTSTRAP_ENABLED','').casefold()!='true':raise domain.Denied('Перенос текущих задач закрыт')
    if set(payload)-{'notifications','salary_edits','discipline_pending','attendance_pending','final','archive_id','manifest_sha256','source_sha256'}:raise ValueError('Некорректный перенос')
    notifications=payload.get('notifications',[]);edits=payload.get('salary_edits',[]);discipline=payload.get('discipline_pending',[]);attendance=payload.get('attendance_pending',[])
    if not all(isinstance(v,list) and len(v)<=5000 for v in (notifications,edits,discipline,attendance)):raise ValueError('Слишком большой пакет')
    recipients={l['telegram_id'] for l in links.values()}|{l['telegram_id'] for lst in admin_links.values() for l in lst}
    ni=si=di=ai=0
    with database.transaction() as c:
        for r in notifications:
            key=r.get('event_key');recipient=validate_telegram(r.get('recipient'))
            if recipient not in recipients:continue
            if not isinstance(key,str) or len(key)>300 or not key.startswith(('weekly:','promotion:','promotion_reminder:','salary_tasks:','discipline_task:','weekly_top:')):continue
            ni+=c.execute('INSERT OR IGNORE INTO staff_business_dedup VALUES(?,?)',(key,recipient)).rowcount
        today=local_time(now).date()
        for r in edits:
            p=s['members'].get(r.get('member_id'));first=day(r.get('week_start'));amount=r.get('amount_dc');reason=str(r.get('edit_reason') or '').strip()
            if not p or p['id'] not in links or not eligible(s,p) or not reason or len(reason)>2000 or type(amount) is not int or not 0<=amount<=1000000:
                raise domain.Conflict('Есть изменённая зарплата без действующей привязки или корректных данных; проверьте вручную')
            if first.weekday()!=0 or first+6*DAY>=today or (today-first).days>93:raise domain.Conflict('Период изменённой зарплаты недоступен')
            if jobs.result_for(c,'salary',p['id'],str(first)):continue
            ident=create_task(c,'salary',p,first,now)
            old=c.execute('SELECT * FROM staff_business_tasks WHERE id=?',(ident,)).fetchone()
            if old['edit_reason'] and (old['edit_reason']!=reason or old['amount_dc']!=amount):
                raise domain.Conflict('Изменённая зарплата уже имеет другую сумму; проверьте вручную')
            si+=c.execute("UPDATE staff_business_tasks SET amount_dc=?,edit_reason=?,version=version+1 WHERE id=? AND status='pending' AND edit_reason=''",(amount,reason,ident)).rowcount
        for r in discipline:
            p=s['members'].get(r.get('member_id'));first=day(r.get('week_start'))
            if not p or p['id'] not in links or first.weekday()!=0:raise domain.Conflict('Нельзя однозначно перенести проверку взыскания')
            if jobs.result_for(c,'discipline_review',p['id'],str(first)):continue
            ledger=jobs.result_for(c,'discipline_oral',p['id'],str(first))
            if ledger and not ledger.get('manual_review_required'):raise domain.Conflict('Историческая проверка взыскания отличается от сайта')
            before=c.total_changes;create_task(c,'discipline',p,first,now);di+=c.total_changes-before
            old_id=r.get('legacy_task_id')
            if type(old_id) is int:
                for rec in c.execute('SELECT telegram_id FROM staff_business_dedup WHERE event_key=?',(f'discipline_task:{old_id}',)):
                    c.execute('INSERT OR IGNORE INTO staff_business_dedup VALUES(?,?)',('business:discipline:'+task_id('discipline',p['id'],first),rec[0]))
        for r in attendance:
            p=s['members'].get(r.get('member_id'));first,last=day(r.get('first')),day(r.get('last'))
            if not p or first>last or last>=today:raise domain.Conflict('Не удалось однозначно перенести период автоучёта')
            ident=task_id('attendance_review',p['id'],first)
            old=c.execute('SELECT week_end FROM staff_business_tasks WHERE id=?',(ident,)).fetchone()
            if old and old['week_end']!=str(last):raise domain.Conflict('Период автоучёта уже сохранён с другой датой')
            ai+=c.execute("INSERT OR IGNORE INTO staff_business_tasks(id,kind,member_id,week_start,week_end,created_at) VALUES(?,'attendance_review',?,?,?,?)",(ident,p['id'],str(first),str(last),now)).rowcount
    return {'accepted':True,'notifications_imported':ni,'salary_edits_imported':si,'discipline_imported':di,'attendance_imported':ai}
