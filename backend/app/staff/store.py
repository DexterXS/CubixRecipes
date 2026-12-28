"""Private personnel state, atomic SQLite transactions, logical separation from game and sheet."""
from datetime import datetime, timezone, date, timedelta
import copy,json,re,sqlite3,uuid,hashlib
from pathlib import Path
from .source import ROLES,FIELDS,SourceError,parse_snapshot
from . import shop,bindings

MODES=('sheet_to_site','site_to_sheet','site_only')
WRITE_FIELDS=(*FIELDS,'logs')
EVENT_KINDS={'warn':'Выговор','oral':'Устник','unwarn':'Снятие выговора','unoral':'Снятие устника','plus':'+Дни','minus':'−Дни','credit':'Dark Coin','debit':'Dark Coin','help':'Помощь','note':'Заметка','promote':'Повышение','dismiss':'Снят / ПСЖ'}
MANAGER_ROLES=set(ROLES[5:]); REQUEST_KINDS=('weekly','leave','problem','resign','proof','shop','extra','purchase','promotion')
class Conflict(ValueError): pass
class Denied(ValueError): pass

def now(): return datetime.now(timezone.utc).isoformat(timespec='seconds')
def default(): return {'revision':0,'members':{},'events':{},'audit':[],'requests':{},'items':{},'settings':{'mode':'sheet_to_site','write':dict.fromkeys(WRITE_FIELDS,False)},'sync':None}
def digest(data): return hashlib.sha256(json.dumps(data,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()
def email(x): return str(x or '').strip().lower()
def valid_email(x): return len(x)<=320 and bool(re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+',x))
def actor(user): return email(user.get('email'))
def root(user): return bool(user.get('is_root_admin'))
def permitted(user, permission, server=None):
    from app.auth.permissions import user_has_permission
    # Legacy test/domain callers have no policy; retain original scoped behavior.
    if root(user): return True
    by_server=user.get('_staff_permissions_by_server')
    if by_server is not None and server is not None:
        return permission in by_server.get(server,())
    return user.get('permissions') is None or user_has_permission(user,permission)

def scope(state,user,index=None):
    index=index or bindings.BindingIndex(state,bindings.claims_for(user))
    owner=actor(user)
    own=[];managed=set()
    ident=user.get('identity') or {}
    exact_server=bindings.SERVER_NAMES.get(ident.get('server')) if ident.get('status')=='verified' else None
    for p in state['members'].values():
        linked,origin=index.effective(p)
        if not owner or linked!=owner or not p.get('active') or (user.get('_staff_permissions_by_server') is not None and not permitted(user,'tab:staff',p['server'])): continue
        own.append(p['id'])
        # Management rights remain strictly local, never inherited from a matching nickname.
        verified_local=(not p.get('email') and exact_server==p['server']
                        and bindings.nickname(ident.get('nickname'))==bindings.nickname(p['nick']))
        if ((p.get('manager') and bindings.email(p.get('email'))==owner) or verified_local) and p.get('source_role') in MANAGER_ROLES and permitted(user,'staff:manage',p['server']):
            managed.add(p['server'])
    return own,managed

def can_manage(state,user,p): return root(user) or p['server'] in scope(state,user)[1]
def can_read(state,user,p): return can_manage(state,user,p) or p['id'] in scope(state,user)[0]
def public_member(p,manager,index=None,is_root=False):
    fields=('id','nick','server','role','started','warnings','oral','plus','minus','balance','active','source_role','email','manager')
    out={k:p.get(k) for k in fields}
    if manager and index:
        out['email'],origin=index.effective(p)
        if is_root:
            out['binding_source']=origin
            out['binding_conflict']=index.conflict(p)
            out['binding_peers']=[m['server'] for m in index.group(p) if m['id']!=p['id']]
    if not manager: out.pop('email',None);out.pop('manager',None)
    term=dict(zip(ROLES,(21,30,50,70))).get(p['role'])
    out['promotion_date']=(date.fromisoformat(p['started'])+timedelta(days=term+(p['plus'] or 0)-(p['minus'] or 0))).isoformat() if term and p['started'] else None
    out['review_removal']=p['warnings']>=3
    return out

def add_event(s,p,user,kind,description,*,before=None,after=None,source='site'):
    id='site:'+uuid.uuid4().hex; t=now(); s['events'][id]={'id':id,'member_id':p['id'],'nick':p['nick'],'day':t[:10],'date_label':t,'kind':kind,'description':description,'actor':actor(user),'source':source}
    s['audit'].append({'event':id,'by':actor(user),'at':t,'before':before,'after':after}); return id

def public_event(v,user,state):
    out={k:v.get(k) for k in ('id','member_id','nick','day','date_label','kind','description','actor','source','number')}
    # Google email is not displayed to other personnel by default.
    if not root(user) and '@' in str(out['actor']):
        names=[p['nick'] for p in state['members'].values() if p.get('email')==out['actor']]
        out['actor']=names[0] if names else 'Администратор сайта'
    return out

class Store:
    def __init__(self,path:Path): self.path=path
    def connect(self):
        self.path.parent.mkdir(parents=True,exist_ok=True)
        c=sqlite3.connect(self.path,timeout=15); c.execute('PRAGMA journal_mode=WAL'); c.execute('CREATE TABLE IF NOT EXISTS personnel_state (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL)'); c.execute('INSERT OR IGNORE INTO personnel_state VALUES (1,?)',(json.dumps(default(),ensure_ascii=False),));c.commit();return c
    def read(self):
        with self.connect() as c: return json.loads(c.execute('SELECT body FROM personnel_state WHERE id=1').fetchone()[0])
    def change(self,revision,fn):
        c=self.connect()
        try:
            c.execute('BEGIN IMMEDIATE');s=json.loads(c.execute('SELECT body FROM personnel_state WHERE id=1').fetchone()[0]);
            if type(revision) is not int or revision!=s['revision']: raise Conflict('Данные изменились. Обновите страницу.')
            result=fn(s);s['revision']+=1;c.execute('UPDATE personnel_state SET body=? WHERE id=1',(json.dumps(s,ensure_ascii=False),));c.commit();return result,s
        except BaseException: c.rollback();raise
        finally: c.close()

def view(s,user):
    index=bindings.BindingIndex(s,bindings.claims_for(user))
    own,managed=scope(s,user,index)
    visible={p['id'] for p in s['members'].values() if root(user) or p['server'] in managed or p['id'] in own}
    items=list(s['items'].values()) if visible or root(user) else []
    if not root(user) and user.get('_staff_permissions_by_server') is not None:
        items=[i for i in items if not i.get('server_id') or permitted(user,'tab:staff',bindings.SERVER_NAMES.get(i['server_id'],'unknown'))]
    # Presentation key only. Restrict collision hints to profiles actually visible
    # in this roster. Do not expose hidden peers or account details, and never
    # modify individual employment rows or the Telegram projection.
    members=[]
    for k in sorted(visible):
        p=s['members'][k]
        member=public_member(p,root(user) or p['server'] in managed,index,root(user))
        nick=bindings.nickname(p['nick'])
        peers=[peer for peer in index.group(p) if peer['id'] in visible]
        ambiguous=len(peers)>1 and (bool(index.conflict(p)) or len({peer['server'] for peer in peers})!=len(peers))
        member['roster_group']='profile:'+k if ambiguous else 'nick:'+nick
        members.append(member)
    return {'permissions':user.get('permissions'),**({'server_permissions':user['_staff_permissions_by_server']} if user.get('_staff_permissions_by_server') is not None else {}),'revision':s['revision'],'root':root(user),'managed_servers':sorted(managed),'own':own,'members':members,'events':[public_event(e,user,s) for e in s['events'].values() if root(user) or e.get('member_id') in visible], 'requests':[r for r in s['requests'].values() if r['member_id'] in visible], 'items':items, 'settings':s['settings'] if root(user) else None,'sync':s['sync'] if root(user) else None,'audit_count':len(s['audit']) if root(user) else None}

def sync_preview(s,payload):
    people,entries=parse_snapshot(payload)
    fields=('role','started','warnings','oral','plus','minus','balance','active')
    changes=[]
    for id,p in people.items():
        old=s['members'].get(id)
        if not old: changes.append({'id':id,'nick':p['nick'],'server':p['server'],'field':'new','before':None,'after':p['role']}); continue
        for f in fields:
            if p[f]!=old.get(f): changes.append({'id':id,'nick':p['nick'],'server':p['server'],'field':f,'before':old.get(f),'after':p[f]})
    missing=[p for id,p in s['members'].items() if id not in people and p.get('active')]
    for p in missing: changes.append({'id':p['id'],'nick':p['nick'],'server':p['server'],'field':'active','before':True,'after':False})
    return {'hash':digest(payload),'revision':s['revision'],'changes':changes,'member_count':len(people),'log_count':len(entries),'new_logs':sum(k not in s['events'] for k in entries)}

def apply_sync(s,payload,user,expected):
    preview=sync_preview(s,payload)
    if preview['hash']!=expected: raise Conflict('Источник изменился после предпросмотра; повторите сверку')
    people,entries=parse_snapshot(payload)
    for p in people.values():
        old=s['members'].get(p['id'],{}); p['email']=old.get('email','');p['manager']=bool(old.get('manager'));
        if old.get('binding_excluded'): p['binding_excluded']=True
        p['source_role']=p['role'];s['members'][p['id']]=p
    for id,p in s['members'].items():
        if id not in people: p['active']=False
    for ch in preview['changes']:
        p=s['members'][ch['id']];add_event(s,p,user,'Сверка с таблицей',f"{ch['field']}: {ch['before']} → {ch['after']}",before=ch['before'],after=ch['after'],source='sync')
    # Keep historical entries and every site-created event. Reappearing exact source rows overwrite local edit only on explicit sync.
    for id,e in entries.items():
        if id in s['events'] and s['events'][id]!=e: s['audit'].append({'event':id,'by':actor(user),'at':now(),'before':s['events'][id],'after':e})
        s['events'][id]=e
    s['sync']={'at':now(),'members':len(people),'logs':len(entries),'changes':len(preview['changes'])}
    return preview

def action(s,user,payload):
    p=s['members'].get(payload.get('member_id'));kind=payload.get('kind'); reason=str(payload.get('reason') or '').strip(); amount=payload.get('amount',1)
    right={'warn':'staff:discipline','oral':'staff:discipline','unwarn':'staff:discipline','unoral':'staff:discipline','plus':'staff:days','minus':'staff:days','credit':'staff:balance','debit':'staff:balance','help':'staff:logs','note':'staff:logs','promote':'staff:promote','dismiss':'staff:promote'}.get(kind)
    if not right or not p or not permitted(user,right,p['server']): raise Denied('Действие не разрешено для вашей роли')
    if not p or not p['active'] or not can_manage(s,user,p): raise Denied('Нет доступа к сотруднику')
    if kind not in EVENT_KINDS or not reason or len(reason)>2000 or type(amount) is not int or not 1<=amount<=1000000: raise ValueError('Укажите действие, количество и причину')
    # Managers cannot modify their own or peer/higher-ranking disciplinary records; root is explicit override.
    if not root(user) and (p['id'] in scope(s,user)[0] or p.get('source_role') in MANAGER_ROLES): raise Denied('Руководитель не может менять собственное досье или досье другого руководителя')
    before={k:p[k] for k in ('warnings','oral','plus','minus','balance','role','active','started')}
    if kind=='warn': p['warnings']+=1
    elif kind=='oral': p['oral']+=1; w,p['oral']=divmod(p['oral'],3);p['warnings']+=w
    elif kind=='unwarn':
        if not p['warnings']: raise ValueError('Нет выговора для снятия')
        p['warnings']-=1
    elif kind=='unoral':
        if not p['oral']: raise ValueError('Нет устника для снятия')
        p['oral']-=1
    elif kind in ('plus','minus'):
        if p[kind] is None: raise ValueError('Для этой должности дни не ограничены')
        p[kind]+=amount
    elif kind in ('credit','debit'):
        if p['role'] in MANAGER_ROLES: raise ValueError('Баланс руководителей не начисляется')
        value=p['balance']+(amount if kind=='credit' else -amount)
        if value<0: raise ValueError('Недостаточно Dark Coin')
        p['balance']=value
    elif kind=='promote':
        i=ROLES.index(p['role'])
        if i>=len(ROLES)-1: raise ValueError('Максимальная должность')
        p['role']=ROLES[i+1];p['started']=now()[:10]
        if p['role']=='Админ': p['balance']=0
    elif kind=='dismiss': p['active']=False
    after={k:p[k] for k in before};add_event(s,p,user,EVENT_KINDS[kind],reason,before=before,after=after)

def bind(s,user,payload):
    if not root(user): raise Denied('Только владелец сайта может привязывать почту')
    p=s['members'].get(payload.get('member_id'));e=email(payload.get('email'));manager=payload.get('manager') is True
    if not p or (e and not valid_email(e)) or (manager and (not e or p.get('source_role') not in MANAGER_ROLES)): raise ValueError('Некорректная привязка или должность')
    index=bindings.BindingIndex(s,bindings.claims_for(user))
    key=bindings.nickname(p['nick'])
    group=index.group(p);conflict=index.conflict(p)
    local=payload.get('resolve_locally') is True
    if conflict and not local: raise ValueError(conflict+' Подтвердите изменение только выбранного досье.')
    if local and not conflict: raise ValueError('Конфликт уже устранён. Обновите досье и сохраните общую привязку.')
    targets=[p] if local else group
    if e and any(index.occupied(m,e,include_verified=not local) for m in targets):
        raise ValueError('Эта почта уже связана с другим сотрудником на одном из серверов')
    if e and not local and index.verified_groups[key]-{e}:
        raise ValueError('У этого ника есть другой подтверждённый Google-аккаунт. Проверьте его в техразделе.')
    # The unlink tombstone also covers profiles that first appear in a later sync.
    if not local:
        unlinked=set(s.get('unlinked_nicks',()))
        if e:unlinked.discard(key)
        else:unlinked.add(key)
        s['unlinked_nicks']=sorted(unlinked)
    for member in targets:
        old={'email':member.get('email'),'manager':member.get('manager'),'binding_excluded':bool(member.get('binding_excluded'))}
        # Keep a previously unbound peer virtual; one explicit owner is enough.
        # This preserves its server-local verified-role fallback and avoids needless writes.
        if member['id']==p['id'] or not e or email(old['email']):member['email']=e
        # The checkbox controls only the selected server; never copy manager between servers.
        # A changed account cannot inherit another account's management grant.
        if member['id']==p['id']:member['manager']=manager
        elif not e or (email(old['email']) and email(old['email'])!=e):member['manager']=False
        if local and not e:member['binding_excluded']=True
        else:member.pop('binding_excluded',None)
        after={'email':member.get('email',''),'manager':bool(member.get('manager')),'binding_excluded':bool(member.get('binding_excluded'))}
        if old!=after:
            s['audit'].append({'event':'binding','member':member['id'],'by':actor(user),'at':now(),'before':old,'after':after,'scope':'local-conflict' if local else 'shared'})

def configure(s,user,payload,writer_ready):
    if not root(user): raise Denied('Только владелец сайта')
    mode=payload.get('mode');rights=payload.get('write')
    if mode not in MODES or not isinstance(rights,dict) or set(rights)!=set(WRITE_FIELDS) or not all(type(v) is bool for v in rights.values()): raise ValueError('Некорректные настройки')
    if mode!='site_to_sheet' and any(rights.values()): raise ValueError('Разрешения записи можно включить только в режиме сайт → таблица')
    if (mode=='site_to_sheet' or any(rights.values())) and not writer_ready: raise ValueError('Запись заблокирована: отдельное подключение с разрешением на запись не настроено')
    old=copy.deepcopy(s['settings']);s['settings']={'mode':mode,'write':rights};s['audit'].append({'event':'settings','by':actor(user),'at':now(),'before':old,'after':s['settings']})

def edit_log(s,user,payload):
    e=s['events'].get(payload.get('event_id'));p=s['members'].get(e.get('member_id')) if e else None
    if not permitted(user,'staff:logs',p['server'] if p else None):raise Denied('Нет права редактировать журнал')
    if not e or not (root(user) or p and can_manage(s,user,p)): raise Denied('Нет доступа к записи')
    desc=str(payload.get('description') or '').strip(); reason=str(payload.get('reason') or '').strip()
    if not desc or not reason or len(desc)>3000 or len(reason)>1000: raise ValueError('Укажите описание и причину исправления')
    before=copy.deepcopy(e);e['description']=desc;s['audit'].append({'event':e['id'],'by':actor(user),'at':now(),'before':before,'after':copy.deepcopy(e),'reason':reason})

REQUEST_DETAILS={
    'weekly':{'period_start','period_end'},'leave':{'period_start','period_end'},
    'problem':{'incident_date','evidence_links'},'resign':{'effective_date'},
    'proof':{'player_nick','rule_point','evidence_links'},'shop':{'shop_name','evidence_links'},
    'extra':{'section_name','evidence_links'},'promotion':{'desired_role'},'purchase':set(),
}
DATE_DETAILS={'period_start','period_end','incident_date','effective_date'}

def request_details(kind,payload):
    raw=payload.get('details',{})
    if not isinstance(raw,dict) or set(raw)-REQUEST_DETAILS[kind]:
        raise ValueError('Недопустимые поля заявки')
    out={}
    for key,value in raw.items():
        if not isinstance(value,str):
            raise ValueError('Поля заявки должны быть текстом')
        value=value.strip()
        if not value:continue
        if key in DATE_DETAILS:
            if not re.fullmatch(r'\d{4}-\d{2}-\d{2}',value):
                raise ValueError('Дата в заявке должна быть ГГГГ-ММ-ДД')
            date.fromisoformat(value)
        elif len(value)>(1500 if key=='evidence_links' else 200):
            raise ValueError('Поле заявки слишком длинное')
        out[key]=value
    if out.get('period_start') and out.get('period_end') and out['period_start']>out['period_end']:
        raise ValueError('Дата окончания не может быть раньше начала')
    return out

def add_request(s,user,payload):
    p=s['members'].get(payload.get('member_id'));kind=payload.get('kind');desc=payload.get('description')
    if not p or not permitted(user,'staff:request',p['server']):raise Denied('Нет права отправлять заявки')
    if not p or not p['active'] or p['id'] not in scope(s,user)[0]: raise Denied('Заявку может отправить только привязанный сотрудник от своего имени')
    if kind not in REQUEST_KINDS or not isinstance(desc,str) or not desc.strip() or len(desc.strip())>4000: raise ValueError('Укажите тип и описание')
    desc=desc.strip()
    if kind in ('promotion','shop','extra'):
        # The site is the source of truth for overdue requests and the
        # previously enforced Helper shop/check eligibility.
        from .business import enabled,request_kinds,local_time
        if enabled():
            from .telegram_bridge import now_ts
            if kind not in request_kinds(s,p,local_time(now_ts()).date()):
                raise Denied('Этот тип заявки сейчас недоступен')
    id=uuid.uuid4().hex; details=request_details(kind,payload)
    entry={'id':id,'member_id':p['id'],'kind':kind,'description':desc,'status':'pending','created':now(),'decision':''}
    if details:entry['details']=details
    if kind=='purchase':
        item=s['items'].get(payload.get('item_id'));quantity=payload.get('quantity',1)
        if not item or not item['active']: raise ValueError('Выберите доступный товар')
        if p['role'] in MANAGER_ROLES: raise ValueError('У этой должности нет расчётов Dark Coin')
        cost=shop.purchase_cost(item,quantity,p['server'])
        if cost>p['balance']: raise ValueError('Недостаточно Dark Coin')
        entry.update(item_id=item['id'],item_name=item['name'],item_kind=item.get('kind','manual'),quantity=quantity,cost_dc=cost,description=f"{item['name']} × {quantity} · {cost} DC · {desc}")
    s['requests'][id]=entry

def review_request(s,user,payload):
    r=s['requests'].get(payload.get('id'));p=s['members'].get(r['member_id']) if r else None
    if not p or not permitted(user,'staff:review',p['server']):raise Denied('Нет права рассматривать заявки')
    if not p or not can_manage(s,user,p) or (not root(user) and p['id'] in scope(s,user)[0]): raise Denied('Нет доступа')
    decision=payload.get('status');reason=str(payload.get('reason') or '').strip()
    if r['status']!='pending' or decision not in ('approved','rejected') or not reason or len(reason)>2000: raise ValueError('Укажите решение и причину')
    if decision=='approved' and r['kind'] in ('purchase','shop','extra') and not permitted(user,'staff:balance',p['server']):raise Denied('Нет права изменять баланс')
    if decision=='approved' and r['kind']=='purchase':
        cost=r.get('cost_dc')
        if type(cost) is not int or cost<1 or not p['active'] or p['balance']<cost or p['role'] in MANAGER_ROLES: raise ValueError('Проверьте цену и актуальный баланс сотрудника')
        before=p['balance'];p['balance']-=cost;add_event(s,p,user,'Dark Coin',f'−{cost} DC · покупка · {reason}',before=before,after=p['balance'])
    elif decision=='approved' and r['kind'] in ('shop','extra') and p['role'] not in MANAGER_ROLES:
        reward={'shop':100,'extra':50}[r['kind']];before=p['balance'];p['balance']+=reward;add_event(s,p,user,'Dark Coin',f'+{reward} DC · проверка · {reason}',before=before,after=p['balance'])
    r.update(status=decision,decision=reason,reviewed=now());add_event(s,p,user,'Заявка: '+r['kind'],decision+' · '+reason)

def item(s,user,payload,quote=None):
    if not root(user): raise Denied('Только владелец сайта')
    id=payload.get('id') or uuid.uuid4().hex
    if payload.get('id') and id not in s['items']: raise ValueError('Предмет не найден')
    old=s['items'].get(id,{})
    kind=payload.get('kind',old.get('kind','manual'))
    if kind not in shop.ITEM_KINDS:raise ValueError('Неизвестный тип товара')
    if type(payload.get('active',True)) is not bool:raise ValueError('Некорректная доступность товара')
    metadata={}
    if kind=='nei':
        if quote is None or payload.get('server_id')!=quote['server_id']:
            raise ValueError('Предмет NEI должен быть выбран из текущего серверного каталога')
        name=quote['name'];reference=quote['raw']
        metadata={key:quote[key] for key in ('raw','registry_name','meta','nbt','server_id','cubix_price','price_revision','price_updated_at')}
    else:
        name=payload.get('name');reference=payload.get('reference') or (kind if kind in shop.SERVICE_KINDS else '')
        if not isinstance(name,str) or not isinstance(reference,str):
            raise ValueError('Название и код товара обязательны')
        name=name.strip();reference=reference.strip()
        if not name or not reference or len(name)>200 or len(reference)>300:raise ValueError('Название и код товара обязательны')
    price,price_source=shop.price_for_item(payload,quote if kind=='nei' else None)
    # Preserve unrecognized legacy fields; clear only obsolete metadata from
    # an explicitly edited record when it changes type. Never bulk migrate.
    updated={k:v for k,v in old.items() if k not in ('raw','registry_name','meta','nbt','server_id','cubix_price','price_revision','price_updated_at','price_source')}
    updated.update(id=id,name=name,reference=reference,price=price,active=payload.get('active',True),kind=kind,price_source=price_source,**metadata)
    s['items'][id]=updated


def initialize(directory:Path):
    """One-time read-only initialization. Subsequent refreshes are explicit."""
    import os
    from . import source
    from app.auth.permissions import ROOT_ADMIN_EMAIL
    if not source.configured(): return None
    directory=directory.resolve()
    if any(os.environ.get(k) for k in ('RAILWAY_PROJECT_ID','RAILWAY_SERVICE_ID','RAILWAY_ENVIRONMENT')):
        volume=Path(os.environ.get('RAILWAY_VOLUME_MOUNT_PATH') or '/data').resolve()
        if not volume.is_dir() or not directory.is_relative_to(volume): return None
    db=Store(directory/'personnel.sqlite3')
    if db.read()['revision']!=0: return None
    payload=source.read_snapshot()
    _,s=db.change(0,lambda s:apply_sync(s,payload,{'email':ROOT_ADMIN_EMAIL,'is_root_admin':True},digest(payload)))
    return len(s['members']),sum(e['source']=='sheet' for e in s['events'].values())
