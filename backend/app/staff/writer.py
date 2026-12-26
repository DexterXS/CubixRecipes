"""Opt-in, explicit, narrowly scoped write-back. Never used by local actions or pull sync."""
import os,json
from datetime import date
from urllib.parse import quote
from .source import COLS,SourceError,parse_snapshot,redact_roster
from .store import digest

def ready(): return bool(os.environ.get('STAFF_SHEET_WRITE_CREDENTIALS') and os.environ.get('STAFF_SHEET_ID'))

def format_value(field,p):
    if field=='discipline':
        parts=[]
        if p['warnings']: parts.append(f"{p['warnings']} выговор" if p['warnings']==1 else f"{p['warnings']} выговора" if p['warnings']<=4 else f"{p['warnings']} выговоров")
        if p['oral']: parts.append(f"{p['oral']} устник" if p['oral']==1 else f"{p['oral']} устника")
        return '; '.join(parts) or '-'
    if field=='started': return (date.fromisoformat(p[field])-date(1899,12,30)).days if p[field] else '-'
    return '∞' if p[field] is None else p[field]

def plan(state,payload):
    if state['settings']['mode']!='site_to_sheet': raise SourceError('Режим записи выключен')
    people,entries=parse_snapshot(payload);rights=state['settings']['write'];changes=[]
    for id,p in state['members'].items():
        live=people.get(id)
        if not live or not p['active']: continue # no add, delete or move rows in primary sheet
        for f,col in COLS.items():
            if not rights.get(f):continue
            if f=='discipline': equal=(p['warnings'],p['oral'])==(live['warnings'],live['oral'])
            else: equal=p[f]==live[f]
            if equal:continue
            old=live['raw'][f];new=format_value(f,p)
            if isinstance(old,str) and old.startswith('='): raise SourceError('Формула не будет перезаписана')
            changes.append({'range':f"'Состав'!{col}{live['row']}",'member':p['nick'],'field':f,'before':old,'after':new})
    if rights.get('logs'):
        for id,live in entries.items():
            local=state['events'].get(id)
            if not local or local['description']==live['description']: continue
            old=live['raw'][4]
            if isinstance(old,str) and old.startswith('='): raise SourceError('Формула не будет перезаписана')
            changes.append({'range':f"'Логи'!F{live['row']}",'member':live['nick'],'field':'logs','before':old,'after':local['description']})
    return {'hash':digest({'source':payload,'changes':changes,'revision':state['revision']}),'changes':changes,'revision':state['revision']}

def write(state,payload,expected):
    if not ready(): raise SourceError('Отдельное подключение с правом записи не настроено')
    preview=plan(state,payload)
    if preview['hash']!=expected: raise SourceError('Данные изменились после предпросмотра; повторите сверку')
    if not preview['changes']: return 0
    # Google Sheets has no atomic compare-and-swap on cell values. Re-read all affected source ranges immediately before sending a single batch.
    from google.auth.transport.requests import AuthorizedSession
    from google.oauth2.service_account import Credentials
    credentials=Credentials.from_service_account_info(json.loads(os.environ['STAFF_SHEET_WRITE_CREDENTIALS']),scopes=['https://www.googleapis.com/auth/spreadsheets'])
    url='https://sheets.googleapis.com/v4/spreadsheets/'+quote(os.environ['STAFF_SHEET_ID'],safe='')+'/values'
    with AuthorizedSession(credentials) as session:
        def read(r):
            response=session.get(url+'/'+quote(r,safe=''),params={'valueRenderOption':'FORMULA'},timeout=15);response.raise_for_status();return response.json().get('values',[])
        direct={'roster':redact_roster(read("'Состав'!B:K")),'logs':read("'Логи'!B:G")}
        verified=plan(state,direct)
        if verified['hash']!=expected: raise SourceError('Таблица изменилась или источник не совпадает; запись отменена')
        data=[{'range':x['range'],'values':[[x['after']]]} for x in preview['changes']]
        response=session.post(url+':batchUpdate',json={'valueInputOption':'RAW','data':data},timeout=20);response.raise_for_status()
    return len(data)
