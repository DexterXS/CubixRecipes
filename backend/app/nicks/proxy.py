"""Read-only, fixed-origin NickSync adapter. No caller-supplied URLs or headers."""
import json
from contextlib import asynccontextmanager
from datetime import datetime
import httpx
import anyio
from fastapi import HTTPException
from starlette.responses import StreamingResponse
from starlette.background import BackgroundTask

from app.nicks.connection import ORIGIN

PRIVATE = {'Cache-Control': 'private, no-store', 'X-Content-Type-Options':'nosniff'}
DATE_FIELDS = ('first_seen','last_seen','last_online','created','updated','migrated','legacy')
TEXT = {'search':32, 'server':250}
CHOICES = {'match':{'prefix','contains','exact'}, 'activity_data':{'any','real','legacy','unknown'},
           'online':{'any','online','offline'},
           'sort':{f'{k}_{order}' for k in ('nickname',*DATE_FIELDS[:5]) for order in ('asc','desc')}}
DATES = {'wipe_date', *(f'{name}_{end}' for name in DATE_FIELDS for end in ('from','to'))}
ROW_FIELDS = {'nickname','nickname_key','servers','first_seen_at','last_seen_at','last_online_at',
              'created_at','updated_at','has_real_activity_data'}

def error(code, message):
    return HTTPException(code,message,headers=PRIVATE)


def query(pairs, *, export=False):
    lengths = TEXT if export else {**TEXT,'after':512}
    numbers = {'min_nick_length':64, 'max_nick_length':64, **({} if export else {'limit':200})}
    result = {}
    try:
        for key, value in pairs:
            if key in result or len(value)>512 or any(ord(c)<32 for c in value):
                raise ValueError()
            if key in lengths:
                if len(value)>lengths[key]:raise ValueError()
            elif key in CHOICES:
                if value not in CHOICES[key]:raise ValueError()
            elif key in numbers:
                if not value.isascii() or not value.isdigit() or not 1<=int(value)<=numbers[key]:raise ValueError()
            elif key in DATES:
                if len(value)>64:raise ValueError()
                datetime.fromisoformat(value.replace('Z','+00:00'))
            else:raise ValueError()
            result[key]=value
        if int(result.get('min_nick_length',1))>int(result.get('max_nick_length',64)):raise ValueError()
    except (ValueError,TypeError):
        raise error(422,'Некорректные фильтры списка ников.') from None
    return result


def client():
    return httpx.AsyncClient(follow_redirects=False, trust_env=False,
                             timeout=httpx.Timeout(20.0,connect=5.0))


@asynccontextmanager
async def upstream(token, params, *, export):
    async with client() as http:
        path = '/api/nicks/export.txt' if export else '/api/nicks'
        try:
            async with http.stream('GET',ORIGIN+path,params=params,
                                   headers={'Authorization':'Bearer '+token,'Accept-Encoding':'identity'}) as response:
                code=response.status_code
                if code in (401,403):
                    raise error(502,'NickSync отклонил токен. Для TXT нужен токен администратора.' if export else 'NickSync отклонил токен подключения.')
                if code==429:raise error(429,'Лимит NickSync исчерпан. Попробуйте позже.')
                if code in (400,422):raise error(422,'NickSync отклонил параметры фильтра.')
                mime=response.headers.get('content-type','').split(';')[0].strip().lower()
                if code!=200 or mime!=('text/plain' if export else 'application/json'):
                    raise error(502,'NickSync вернул неожиданный ответ.')
                yield response
        except (httpx.RequestError,TimeoutError):
            raise error(502,'Не удалось получить ответ от NickSync.') from None


async def directory(token,params):
    async with upstream(token,params,export=False) as response:
        payload = bytearray()
        try:
            with anyio.fail_after(30):
                async for part in response.aiter_bytes():
                    if len(payload)+len(part)>2_000_000:raise ValueError()
                    payload.extend(part)
            data=json.loads(payload)
            rows = data['items']
            if (not isinstance(rows,list) or len(rows)>int(params.get('limit',100))
                    or not all(isinstance(row,dict) and isinstance(row.get('nickname'),str) for row in rows)
                    or type(data.get('has_more')) is not bool):raise ValueError()
            cursor=data.get('next_cursor')
            if cursor is not None and (not isinstance(cursor,str) or len(cursor)>512):raise ValueError()
            if data['has_more'] and not cursor:raise ValueError()
            result={'items':[{k:v for k,v in row.items() if k in ROW_FIELDS} for row in rows],
                    'count':len(rows),'has_more':data['has_more'],'next_cursor':cursor}
            if type(data.get('total_matching')) is int:result['total_matching']=data['total_matching']
            return result
        except (ValueError,TypeError,KeyError,RecursionError):
            raise error(502,'Некорректный ответ справочника NickSync.') from None


async def export_file(token, params):
    # Validate upstream HTTP status before returning a 200 attachment. Close on
    # completion, cancellation or downstream disconnect. Never paginate/truncate.
    ctx = upstream(token, params, export=True)
    response = await ctx.__aenter__()
    closed=False
    async def close():
        nonlocal closed
        if not closed:
            closed=True
            with anyio.CancelScope(shield=True):
                await ctx.__aexit__(None,None,None)
    async def chunks():
        try:
            async for chunk in response.aiter_bytes():
                yield chunk
        finally:
            await close()
    return StreamingResponse(chunks(), media_type='text/plain; charset=utf-8',
        headers={**PRIVATE,'Content-Disposition':'attachment; filename="nicknames.txt"'},
        background=BackgroundTask(close))
