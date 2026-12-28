"""Read-only normalized staff source. No sheet ID or credentials in source control."""
from datetime import date, datetime, timedelta
import os, re, hashlib, json
from urllib.parse import quote
import httpx

ROLES = ('Хелпер','Мл.Модератор','Модератор','Ст.Модератор','Мл.Админ','Админ','Ст.Админ','Зам.Управляющего','Управляющий')
SERVERS = {'HiTech-Multi #1':'HiTech','HiTech Mobile #1':'HiTech-Mobile'}
FIELDS = ('role','started','discipline','plus','minus','balance')
COLS = {'role':'C','started':'E','discipline':'H','plus':'I','minus':'J','balance':'B'}
SHEET_HEADERS = ('Dark Coin','Должность','Ник','Встал на должность','','Повышение','Выговоры','+Дни','-Дни','Контакт')
LOG_HEADERS = ('№','Дата','Ник','Действие','Описание','Ник админа')
NICK = re.compile(r'^[A-Za-z0-9_]{1,32}$')
EMPTY = (None,'','-','—')
class SourceError(ValueError): pass

def clean(x): return str(x or '').strip()
def count(x, infinity=False):
    if x in EMPTY: return 0
    if infinity and x=='∞': return None
    if type(x) is int and x>=0: return x
    if isinstance(x,str) and x.isdigit(): return int(x)
    raise SourceError('Некорректное число в исходной таблице')
def day(x):
    if x in EMPTY: return ''
    if type(x) in (int,float) and 30000<=x<=100000 and int(x)==x: return (date(1899,12,30)+timedelta(days=int(x))).isoformat()
    for fmt in ('%d.%m.%Y','%Y-%m-%d'):
        try: return datetime.strptime(str(x),fmt).date().isoformat()
        except ValueError: pass
    return ''
def discipline(x):
    if x in EMPTY: return 0,0
    if type(x) is int and x>=0: return x,0
    w=o=0
    for part in str(x).lower().split(';'):
        m=re.fullmatch(r'\s*(?:(\d+)\s*)?(строги(?:й|х|е)|выговор(?:а|ов)?|варн(?:а|ов)?|устник(?:а|ов)?)\s*',part)
        if not m: raise SourceError('Не удалось распознать взыскание')
        n=int(m[1] or 1)
        if m[2].startswith('устник'): o+=n
        else: w+=n
    return w+o//3,o%3

def key(server,nick): return server+':'+nick.casefold()
def redact_roster(rows):
    return [list(r[:9])+([r[9] if clean(r[9])=='Контакт' else ''] if len(r)>9 else []) for r in rows]

def parse_snapshot(payload):
    roster,logs=payload['roster'],payload['logs']
    server=None; people={}; sections=set(); headers=set()
    for rownum,row in enumerate(roster,1):
        r=(list(row)+['']*10)[:10]
        if clean(r[0]) in SERVERS:
            server=SERVERS[clean(r[0])]; sections.add(server); continue
        if clean(r[2])=='Ник':
            if tuple(clean(x) for x in r)!=SHEET_HEADERS: raise SourceError('Изменились заголовки состава')
            headers.add(server); continue
        if not server or not clean(r[2]) or clean(r[2])=='-': continue
        nick=clean(r[2]); role=clean(r[1])
        if not NICK.fullmatch(nick) or role not in ROLES: raise SourceError('Неизвестный ник или должность; обновление отменено')
        id=key(server,nick)
        if id in people: raise SourceError('Повтор ника в одном разделе; обновление отменено')
        w,o=discipline(r[6]); started=day(r[3]);
        if not started and r[3] not in EMPTY: raise SourceError('Некорректная дата назначения')
        people[id]={'id':id,'server':server,'nick':nick,'role':role,'started':started,'warnings':w,'oral':o,'plus':count(r[7],True),'minus':count(r[8],True),'balance':count(r[0]),'active':True,'row':rownum,'raw':{f:r['BCDEFGHIJK'.index(c)] for f,c in COLS.items()}}
    if sections!=set(SERVERS.values()) or headers!=sections or {p['server'] for p in people.values()}!=sections: raise SourceError('Не распознаны оба раздела состава; обновление отменено')
    if len(logs)<5 or tuple(clean(x) for x in logs[4][:6])!=LOG_HEADERS: raise SourceError('Изменились заголовки журнала')
    entries={}; repeated=set(); by_nick={}
    for p in people.values(): by_nick.setdefault(p['nick'].casefold(),[]).append(p['id'])
    for rownum,row in enumerate(logs[8:],9):
        r=(list(row)+['']*6)[:6]; num,when,nick,kind,desc,admin=map(clean,r)
        if not any(x.strip('—- ') for x in (when,nick,kind,desc,admin)): continue
        if not nick or not kind: continue
        matches=by_nick.get(nick.casefold(),[])
        ident='sheet:'+hashlib.sha256(json.dumps([num,when,nick,kind,desc,admin],ensure_ascii=False).encode()).hexdigest()[:32]
        if ident in entries: repeated.add(ident); continue
        entries[ident]={'id':ident,'member_id':matches[0] if len(matches)==1 else None,'nick':nick,'day':day(r[1]),'date_label':day(r[1]) or when,'kind':kind,'description':desc,'actor':admin,'source':'sheet','number':num,'row':rownum,'raw':r}
    return people,entries

_credential_store_path=None

def configure_credential_store(path):
    global _credential_store_path
    _credential_store_path=path

def direct_configured():
    # Environment configuration remains supported; transferred encrypted
    # credentials are site-owned and never usable by writer.py.
    if os.environ.get('STAFF_SHEET_READ_CREDENTIALS') and os.environ.get('STAFF_SHEET_ID'):return True
    try:
        from .credential_transfer import config
        return bool(config(_credential_store_path))
    except Exception:return False

def direct_enabled():
    return os.environ.get('STAFF_SHEET_DIRECT_ENABLED','').casefold()=='true'

def configured():
    if direct_enabled():return direct_configured()
    return bool(os.environ.get('STAFF_SHEET_BRIDGE_URL') and os.environ.get('STAFF_SHEET_BRIDGE_TOKEN'))

def read_direct_snapshot():
    """Site-owned reader, same authorized ranges, read-only OAuth scope.
    Never use a write credential or fallback to the bot if direct auth fails.
    """
    if not direct_configured(): raise SourceError('Источник только для чтения ещё не подключён')
    try:
        from google.auth.transport.requests import AuthorizedSession
        from google.oauth2.service_account import Credentials
        from .credential_transfer import config
        info,sheet_id=config(_credential_store_path)
        credentials=Credentials.from_service_account_info(info,scopes=['https://www.googleapis.com/auth/spreadsheets.readonly'])
        url='https://sheets.googleapis.com/v4/spreadsheets/'+quote(sheet_id,safe='')+'/values'
        with AuthorizedSession(credentials) as session:
            def read(r):
                response=session.get(url+'/'+quote(r,safe=''),params={'valueRenderOption':'FORMULA'},timeout=20,allow_redirects=False)
                if response.status_code!=200:raise ValueError('Unexpected source response')
                result=response.json().get('values',[])
                if not isinstance(result,list):raise ValueError()
                return result
            roster=redact_roster(read("'Состав'!B:K"))
            logs=read("'Логи'!B:G")
        return {'roster':roster,'logs':logs}
    except Exception:
        # No exception body or credential data in user response/logs.
        raise SourceError('Не удалось прочитать Google-таблицу напрямую; локальные данные не изменены') from None

def read_snapshot():
    if direct_enabled():return read_direct_snapshot()
    if not configured(): raise SourceError('Источник ещё не подключён')
    # Transitional compatibility until the direct read is verified and the legacy
    # bot snapshot URL/token are removed from Railway. Never used after direct setup.
    url=os.environ['STAFF_SHEET_BRIDGE_URL']; token=os.environ['STAFF_SHEET_BRIDGE_TOKEN']
    if not url.startswith('https://'): raise SourceError('Не защищённый адрес источника')
    try:
        with httpx.Client(timeout=25,follow_redirects=False) as client:
            response=client.get(url,headers={'Authorization':'Bearer '+token,'Accept':'application/json'})
            response.raise_for_status(); result=response.json()
        if not isinstance(result,dict): raise ValueError()
        return result
    except (httpx.HTTPError,ValueError) as e: raise SourceError('Не удалось прочитать Google-таблицу; локальные данные не изменены') from e

def online(nick,server,first,last):
    start,end=date.fromisoformat(first),date.fromisoformat(last)
    if end<start or (end-start).days>92: raise SourceError('Период: максимум 93 дня')
    if not NICK.fullmatch(nick): raise SourceError('Некорректный ник')
    try:
        with httpx.Client(timeout=12,follow_redirects=False) as c:
            r=c.get('https://online.cubix.world/api/stats/'+quote(nick,safe=''),params={'from':first,'to':last}); r.raise_for_status(); data=r.json()
        days={(start+timedelta(days=i)).isoformat():0 for i in range((end-start).days+1)}
        for entry in data['dailyDetails']:
            if entry['date'] in days and entry['serverName']==server: days[entry['date']]+=int(entry['playtimeMs'])
        return [{'day':k,'ms':v} for k,v in days.items()]
    except (httpx.HTTPError,KeyError,ValueError,TypeError) as e: raise SourceError('Онлайн API временно недоступен') from e
