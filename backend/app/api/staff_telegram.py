"""Private staff Telegram bridge. Only exact service routes bypass browser auth;
the dedicated secret authenticates the bot, never an arbitrary site actor."""
from __future__ import annotations

from pathlib import Path
from datetime import date, datetime, timedelta, timezone
from typing import Callable
import hashlib
import heapq
import hmac
import json
import os
import re
from fastapi import APIRouter, HTTPException, Request, Response

from app.auth.permissions import user_has_permission
from app.staff import store as domain, bindings, source
from app.staff.telegram_bridge import (
    BridgeStore, SERVER_NAMES, SERVER_IDS, MAX_BATCH, clean_server, validate_telegram,
    now_ts, state_read,
)

PREFIX='/api/personnel/telegram'
SERVICE_PATHS=frozenset(PREFIX+x for x in (
    '/resolve','/read','/change','/online','/link/consume','/link/disconnect','/settings',
    '/tick','/notifications/pull','/notifications/ack','/notifications/nack',
    '/system/read','/system/online','/system/change','/migration/stage',
    '/archive/begin','/archive/chunk','/archive/seal','/archive/receipt','/archive/read',
    '/source/credential-transfer','/source/credential-preview','/evidence/read','/reports/read',
    '/business/read','/business/change','/business/tick','/business/bootstrap',
    '/identity/claims/read','/identity/claims/review',
))

def make_staff_telegram_router(auth_service,access_control_store,admin_dir:Path,verified_lookup=None,*,resolver=None):
    """Inject ordinary site auth and global admin volume. Router is safe if secret absent (503)."""
    router=APIRouter(prefix=PREFIX,tags=['personnel-telegram'])
    admin_dir=Path(admin_dir).resolve()
    source.configure_credential_store(admin_dir/'staff_reader_private.sqlite3')
    verified_lookup=verified_lookup or auth_service.verified_staff_identities

    def db():
        if any(os.environ.get(k) for k in ('RAILWAY_PROJECT_ID','RAILWAY_SERVICE_ID','RAILWAY_ENVIRONMENT')):
            volume=Path(os.environ.get('RAILWAY_VOLUME_MOUNT_PATH') or '/data').resolve()
            if not volume.is_dir() or not admin_dir.is_relative_to(volume):
                raise HTTPException(503,'Облачный диск недоступен')
        return BridgeStore(admin_dir/'personnel.sqlite3')
    def bridge_available():
        return (os.environ.get('STAFF_TELEGRAM_BRIDGE_ENABLED','').casefold()=='true'
                and len(os.environ.get('STAFF_TELEGRAM_BRIDGE_SECRET',''))>=32
                and source.direct_enabled() and source.direct_configured())
    def require_available():
        if not bridge_available():raise HTTPException(503,'Telegram bridge is not enabled')
    def migration_enabled():
        return (os.environ.get('STAFF_TELEGRAM_MIGRATION_ENABLED','').casefold()=='true'
                and len(os.environ.get('STAFF_TELEGRAM_BRIDGE_SECRET',''))>=32)
    def require_migration():
        if not migration_enabled():raise HTTPException(503,'Telegram migration is not enabled')
    def require_migration_apply():
        require_migration()
        if not source.direct_enabled() or not source.direct_configured():raise HTTPException(503,'Подтвердите прямой источник перед миграцией')
    def require_secret(request,*,migration=False):
        if migration:require_migration()
        else:require_available()
        secret=os.environ.get('STAFF_TELEGRAM_BRIDGE_SECRET','')
        supplied=request.headers.get('X-Staff-Bot-Secret','')
        if len(secret)<32:raise HTTPException(503,'Telegram bridge is not configured')
        # Fixed-size digests prevent length-dependent comparison and avoid printing the secret.
        if not hmac.compare_digest(hashlib.sha256(secret.encode()).digest(),hashlib.sha256(supplied.encode()).digest()):
            raise HTTPException(401,'Invalid bridge credentials')
    def claims():
        try:return verified_lookup()
        except Exception:raise HTTPException(503,'Проверка привязок недоступна') from None
    def load_user(user_id,server_id,identities=None):
        try:
            if hasattr(auth_service,'ensure_connected'):auth_service.ensure_connected()
            user=auth_service.get_user(user_id)
            if not user:return None
            raw=user.as_dict() if hasattr(user,'as_dict') else dict(user)
            if not access_control_store.is_allowed(raw):return None
            selected=server_id
            if selected is None:
                selected=(raw.get('identity') or {}).get('server')
                if selected not in SERVER_NAMES:selected='hitech'
            if selected not in SERVER_NAMES:raise ValueError('Укажите точный сервер')
            if resolver is None:
                # Integration module recomputes policy and rank for the selected server.
                from app.auth.hybrid_access import resolve_user
                resolved=resolve_user(auth_service,admin_dir,raw,selected)
            else:resolved=resolver(auth_service,admin_dir,raw,selected)
            if not isinstance(resolved,dict) or not isinstance(resolved.get('permissions'),list):
                raise RuntimeError('No fresh grants')
            if not user_has_permission(resolved,'tab:staff'):return None
            return {**resolved,'_staff_verified_identities':claims() if identities is None else identities}
        except HTTPException:raise
        except ValueError:raise
        except Exception:raise HTTPException(503,'Проверка прав аккаунта недоступна') from None
    def any_user(user_id,identities=None):
        for sid in SERVER_NAMES:
            u=load_user(user_id,sid,identities)
            if u:return u
        return None
    def browser_user(request):
        raw=getattr(request.state,'auth_user',None)
        if not raw or type(raw.get('id')) is not int:raise HTTPException(401,'Authentication required')
        server=(request.headers.get('X-Server-Id') or (raw.get('identity') or {}).get('server') or 'hitech')
        resolved=load_user(raw['id'],server)
        if not resolved:raise domain.Denied('Нет доступа к управлению персоналом')
        return resolved
    def actor(database,payload,server_required=True):
        telegram_id=validate_telegram(payload.get('telegram_id'))
        link=database.link_for_telegram(telegram_id)
        if not link:return telegram_id,None,None
        server_id=payload.get('server_id')
        if server_required:clean_server(server_id)
        user=load_user(link['user_id'],server_id) if server_id else any_user(link['user_id'])
        if not user:raise domain.Denied('Привязка или права аккаунта больше не действуют')
        return telegram_id,link,user
    def registration_root(link):
        # The bot's service secret authenticates transport, never an actor.
        # This link was issued/consumed by the browser and its SITE owner is
        # reloaded on every sensitive registration operation.
        try:
            if hasattr(auth_service,'ensure_connected'):auth_service.ensure_connected()
            user=auth_service.get_user(link['user_id'])
            raw=user.as_dict() if hasattr(user,'as_dict') else dict(user or {})
            return raw if raw.get('is_root_admin') is True and access_control_store.is_allowed(raw) else None
        except Exception:raise HTTPException(503,'Проверка владельца сайта недоступна') from None
    def registration_actor(database,payload):
        telegram_id=validate_telegram(payload.get('telegram_id'))
        link=database.link_for_telegram(telegram_id)
        if not link or not registration_root(link):
            raise domain.Denied('Только подтверждённая Telegram-привязка владельца сайта')
        return link
    def registration_notices(database,now):
        from app.staff import identity_registration as registration
        try:
            owners=[link for link in database.links(True) if registration_root(link)]
            if not owners:return {},owners,0
            pending=registration.current_pending(auth_service)
            count=registration.materialize(database,pending,owners,now)
            return {claim['claim_id']:claim for claim in pending},owners,count
        except Exception:
            # Unknown auth/registration state must not cancel old queued
            # notices or interfere with independent ordinary staff events.
            return None,None,0

    def assert_linkable(database,user):
        with database.reader() as c:s=state_read(c)
        own,managed=domain.scope(s,user)
        if not own and not managed and not domain.root(user):raise domain.Denied('Нет действующего профиля сотрудника')
    def public_link(link):
        username=(os.environ.get('STAFF_TELEGRAM_BOT_USERNAME') or '').strip().lstrip('@')
        username=username if re.fullmatch(r'[A-Za-z0-9_]{5,32}',username) else None
        return {'available':bridge_available(),'message':None if bridge_available() else 'Подключение Telegram пока недоступно.','linked':bool(link),'notifications_enabled':bool(link and link['notifications_enabled']),
                'linked_at':link['linked_at'] if link else None,'zone':link['zone'] if link else 'Europe/Berlin',
                'quiet_start':link['quiet_start'] if link else '', 'quiet_end':link['quiet_end'] if link else '',
                'bot_username':username}
    def errors(exc):
        if isinstance(exc,HTTPException):raise exc
        if isinstance(exc,domain.Denied):raise HTTPException(403,str(exc)) from None
        if isinstance(exc,domain.Conflict):raise HTTPException(409,str(exc)) from None
        if isinstance(exc,(ValueError,TypeError,KeyError)):raise HTTPException(422,'Некорректная операция' if isinstance(exc,(TypeError,KeyError)) else str(exc)) from None
        raise HTTPException(503,'Операция недоступна') from None
    def date_filter(v):
        if not v:return ''
        if not isinstance(v,str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}',v):raise ValueError('Некорректная дата')
        return date.fromisoformat(v).isoformat()
    def limit(v,default,maximum):
        v=default if v is None else v
        if type(v) is not int or not 1<=v<=maximum:raise ValueError('Некорректный лимит')
        return v

    def linked_scope(database,s,identities,enabled_only=False):
        """One verified link to one site account, only current permitted staff scopes.
        No user emails, provider tokens or usernames returned to bot.
        """
        mapping={};admin_by_server={server:set() for server in SERVER_NAMES.values()};roots=set();review_by_server={server:[] for server in SERVER_NAMES.values()}
        for link in database.links(enabled_only):
            for sid,server in SERVER_NAMES.items():
                user=load_user(link['user_id'],sid,identities)
                if not user:continue
                own,managed=domain.scope(s,user)
                if domain.root(user):
                    roots.add(link['telegram_id']);admin_by_server[server].add(link['telegram_id'])
                elif server in managed and user_has_permission(user,'staff:manage'):
                    admin_by_server[server].add(link['telegram_id'])
                if user_has_permission(user,'staff:review') and (domain.root(user) or server in managed):
                    review_by_server[server].append({**link,'own':own,'root':domain.root(user)})
                for mid in own:
                    p=s['members'].get(mid)
                    if p and p['server']==server:
                        mapping[mid]=link
        return mapping,admin_by_server,roots,review_by_server

    def bot_data(database,user,server,payload,s=None,scope_cache=None):
        if s is None:
            with database.reader() as c:s=state_read(c)
        index=bindings.BindingIndex(s,bindings.claims_for(user))
        own,managed=domain.scope(s,user,index)
        visible={mid for mid,p in s['members'].items() if p['server']==server and (domain.root(user) or server in managed or mid in own)}
        identities=user.get('_staff_verified_identities',[])
        sections=payload.get('sections', ['members','events','requests','items','telegram_links'])
        allowed={'members','events','requests','items','telegram_links','public_roster'}
        if not isinstance(sections,list) or any(x not in allowed for x in sections):raise ValueError('Неизвестный раздел')
        target=payload.get('member_id')
        if target is not None and target not in visible:raise domain.Denied('Нет доступа к сотруднику')
        selected=visible if target is None else {target}
        result={'linked':True,'revision':s['revision'],'root':domain.root(user),'permissions':user.get('permissions') or [],
                'own':[mid for mid in own if mid in visible],'managed_servers':sorted(set(managed))}
        if 'public_roster' in sections:
            result['public_roster']=[{k:p[k] for k in ('id','nick','server','role','active')} for p in s['members'].values() if p.get('active') and p['server']==server]
        if 'members' in sections:
            members=[]
            for mid in sorted(selected):
                row=domain.public_member(s['members'][mid],False,index,False)
                row.pop('email',None);row.pop('manager',None);members.append(row)
            result['members']=members
        if 'events' in sections:
            first,last=date_filter(payload.get('first')),date_filter(payload.get('last'))
            if first and last and first>last:raise ValueError('Некорректный период')
            max_count=limit(payload.get('events_limit'),100,500)
            query=str(payload.get('query') or '').strip().casefold()[:200]
            number_match=re.fullmatch(r'[#№]?\s*(\d+)',query)
            query_tokens=query.split()
            actor_names={str(p.get('email','')).casefold():p['nick'] for p in s['members'].values() if p.get('email')}
            def public_actor(e):
                raw=str(e.get('actor') or '')
                return actor_names.get(raw.casefold(),'Администратор сайта') if '@' in raw else raw
            def query_matches(e):
                if not query:return True
                if number_match:return str(e.get('number','')).strip().lstrip('#№').strip()==number_match[1]
                contents=' '.join(str(e.get(k) or '') for k in ('nick','kind','description','number'))+' '+public_actor(e)
                return all(token in contents.casefold() for token in query_tokens)
            nick=str(payload.get('nick') or '').strip().casefold()[:64]
            admin=str(payload.get('admin') or '').strip().casefold()[:120]
            kind=str(payload.get('kind') or '').strip().casefold()[:120]
            before=payload.get('events_before')
            if before is not None and (not isinstance(before,dict) or set(before)!={'day','id'}):
                raise ValueError('Некорректный курсор')
            def key(e):return (str(e.get('day') or ''),str(e['id']))
            def eligible(e):
                return e.get('member_id') in selected and (not first or str(e.get('day') or '')>=first) and (not last or str(e.get('day') or '')<=last) and (before is None or key(e)<(date_filter(before['day']),str(before['id']))) \
                    and (not nick or nick in str(e.get('nick') or '').casefold()) and (not admin or admin in public_actor(e).casefold()) \
                    and (not kind or kind in str(e.get('kind') or '').casefold()) \
                    and query_matches(e)
            rows=heapq.nlargest(max_count+1,(e for e in s['events'].values() if eligible(e)),key=key)
            more=len(rows)>max_count;rows=rows[:max_count]
            events=[]
            for e in rows:
                public=domain.public_event(e,user,s)
                public['actor']=public_actor(e)
                public['admin']=public.get('actor');public['server']=s['members'].get(public.get('member_id'),{}).get('server')
                events.append(public)
            result['events']=events;result['events_next']={'day':key(rows[-1])[0],'id':rows[-1]['id']} if more and rows else None
        if 'requests' in sections:
            count=limit(payload.get('requests_limit'),200,500)
            status=payload.get('request_status')
            if status is not None and status not in ('pending','approved','rejected'):raise ValueError('Некорректный статус')
            result['requests']=heapq.nlargest(count,(r for r in s['requests'].values() if r['member_id'] in selected and (status is None or r['status']==status)),key=lambda r:(r.get('created',''),r['id']))
        if 'items' in sections:
            result['items']=[i for i in s['items'].values() if i.get('active') and (not i.get('server_id') or i['server_id']==SERVER_IDS[server])] if selected or domain.root(user) else []
        if 'telegram_links' in sections or payload.get('admin_recipients'):
            link_map,admins,roots,_=scope_cache or linked_scope(database,s,identities)
            if 'telegram_links' in sections:result['telegram_links']={mid:link_map[mid]['telegram_id'] for mid in selected if mid in link_map}
            result['admin_telegram_ids']=sorted(admins[server]);result['root_telegram_ids']=sorted(roots) if domain.root(user) else []
            result['admin_scopes']={str(tid):sorted(srv for srv,ids in admins.items() if tid in ids) for tid in admins[server]}
        result['permissions_by_server']={server:result['permissions']}
        return result

    def full_actor_data(database,link,payload):
        # Omitted server means a union of separately authorised projections, not
        # a global elevation. Writes still require an explicit selected server.
        with database.reader() as c:s=state_read(c)
        identities=claims()
        sections=payload.get('sections',['members','events','requests','items','telegram_links'])
        if not isinstance(sections,list):raise ValueError('Некорректные разделы')
        cache=linked_scope(database,s,identities) if 'telegram_links' in sections or payload.get('admin_recipients') else None
        requested=payload.get('server_id')
        if requested is not None:clean_server(requested)
        from app.staff import business
        out={'linked':True,'business_ready':business.ready(database),'revision':s['revision'],'root':False,'permissions':[],'permissions_by_server':{},'own':[],'managed_servers':[]}
        for key in sections:
            if key=='telegram_links':out[key]={}
            else:out[key]=[]
        found=False
        for sid,server in SERVER_NAMES.items():
            if requested is not None and sid!=requested:continue
            u=load_user(link['user_id'],sid,identities)
            if not u:continue
            target=payload.get('member_id')
            if target is not None and (s['members'].get(target) or {}).get('server')!=server:continue
            data=bot_data(database,u,server,payload,s,cache);found=True
            out['root']=out['root'] or data['root']
            out['permissions']=sorted(set(out['permissions'])|set(data['permissions']))
            out['permissions_by_server'].update(data['permissions_by_server'])
            for k in ('own','managed_servers','admin_telegram_ids','root_telegram_ids'):
                if k in data:out[k]=sorted(set(out.get(k,[]))|set(data[k]))
            for k in ('members','events','requests','items','public_roster'):
                if k in data:out[k].extend(data[k])
            if 'telegram_links' in data:out['telegram_links'].update(data['telegram_links'])
            if 'admin_scopes' in data:out.setdefault('admin_scopes',{}).update(data['admin_scopes'])
            if 'events_next' in data:out.setdefault('_more_events',False);out['_more_events']|=bool(data['events_next'])
        if not found:raise domain.Denied('Нет доступа к выбранному разделу')
        for k in ('members','requests','items','public_roster'):
            if k in out:out[k]=list({v['id']:v for v in out[k]}.values())
        if 'events' in out:
            count=limit(payload.get('events_limit'),100,500)
            sorted_events=sorted({v['id']:v for v in out['events']}.values(),key=lambda x:(x.get('day') or '',x['id']),reverse=True)
            out['events']=sorted_events[:count]
            more=len(sorted_events)>count or out.pop('_more_events',False)
            out['events_next']={'day':out['events'][-1].get('day') or '', 'id':out['events'][-1]['id']} if more and out['events'] else None
        if 'requests' in out:
            out['requests']=sorted(out['requests'],key=lambda x:(x.get('created',''),x['id']),reverse=True)[:limit(payload.get('requests_limit'),200,500)]
        return out

    @router.get('/link/status')
    def site_status(request:Request,response:Response):
        response.headers['Cache-Control']='no-store'
        try:
            u=browser_user(request);return public_link(db().link_for_user(u['id']))
        except Exception as e:errors(e)
    @router.post('/source/preview')
    def site_source_preview(request:Request,response:Response):
        response.headers['Cache-Control']='no-store'
        try:
            u=browser_user(request)
            if not domain.root(u):raise domain.Denied('Только владелец сайта')
            configured=source.direct_configured()
            result={'configured':configured,'direct_enabled':source.direct_enabled(),'valid':False,
                    'member_count':0,'log_count':0,'servers':{}}
            if not configured:return {**result,'message':'Настройте отдельное подключение Google только для чтения.'}
            try:
                payload=source.read_direct_snapshot()
                people,entries=source.parse_snapshot(payload)
                return {**result,'valid':True,'member_count':len(people),'log_count':len(entries),
                        'servers':{server:sum(p['server']==server for p in people.values()) for server in SERVER_NAMES.values()}}
            except Exception:
                return {**result,'message':'Не удалось проверить источник: подключение или структура таблицы не подтверждены.'}
        except Exception as e:errors(e)
    @router.post('/link/start')
    def site_start(request:Request,response:Response,payload:dict):
        response.headers['Cache-Control']='no-store'
        try:
            require_available();u=browser_user(request);database=db();assert_linkable(database,u)
            enabled=payload.get('notifications_enabled',False)
            if type(enabled) is not bool:raise ValueError('Некорректная настройка уведомлений')
            result=database.start_link(u['id'],enabled)
            return {**result,'bot_username':public_link(None)['bot_username']}
        except Exception as e:errors(e)
    @router.post('/link/revoke')
    def site_revoke(request:Request,response:Response):
        response.headers['Cache-Control']='no-store'
        try:
            u=browser_user(request);db().unlink(user_id=u['id']);return public_link(None)
        except Exception as e:errors(e)
    @router.post('/link/consume')
    def code_consume(request:Request,payload:dict):
        require_secret(request)
        try:
            database=db();tid=validate_telegram(payload.get('telegram_id'));code=payload.get('code')
            uid=database.peek_code(code);user=load_user(uid,payload.get('server_id')) if payload.get('server_id') else any_user(uid)
            if not user:raise domain.Denied('Аккаунт больше не имеет доступа')
            assert_linkable(database,user)
            link=database.consume_code(tid,code,uid)
            return public_link(link)
        except Exception as e:errors(e)
    @router.post('/link/disconnect')
    def bot_disconnect(request:Request,payload:dict):
        require_secret(request)
        try:
            database=db();tid=validate_telegram(payload.get('telegram_id'));link=database.link_for_telegram(tid)
            if link:database.unlink(user_id=link['user_id'],telegram_id=tid)
            return public_link(None)
        except Exception as e:errors(e)

    @router.post('/identity/claims/read')
    def registration_read(request:Request,response:Response,payload:dict):
        require_secret(request);response.headers['Cache-Control']='no-store'
        from app.auth.identity_claims import StaleClaim
        from app.staff import identity_registration as registration
        try:
            database=db();registration_actor(database,payload)
            return registration.read_claims(auth_service,access_control_store,database,payload)
        except StaleClaim as e:raise HTTPException(409,str(e)) from None
        except Exception as e:errors(e)

    @router.post('/identity/claims/review')
    def registration_review(request:Request,response:Response,payload:dict):
        require_secret(request);response.headers['Cache-Control']='no-store'
        from app.auth.identity_claims import StaleClaim
        from app.staff import identity_registration as registration
        try:
            database=db();registration_actor(database,payload)
            return registration.decide_claim(auth_service,access_control_store,payload)
        except StaleClaim as e:raise HTTPException(409,str(e)) from None
        except Exception as e:errors(e)

    @router.post('/resolve')
    def resolve(request:Request,payload:dict):
        require_secret(request)
        try:
            database=db();tid=validate_telegram(payload.get('telegram_id'));link=database.link_for_telegram(tid)
            if not link:return {'linked':False}
            return full_actor_data(database,link,{**payload,'sections':payload.get('sections',['members','telegram_links'])})
        except Exception as e:errors(e)
    @router.post('/read')
    def read(request:Request,payload:dict):
        require_secret(request)
        try:
            database=db();tid=validate_telegram(payload.get('telegram_id'));link=database.link_for_telegram(tid)
            if not link:raise domain.Denied('Подключите сайт в личном кабинете')
            return full_actor_data(database,link,payload)
        except Exception as e:errors(e)
    @router.post('/change')
    def change(request:Request,payload:dict):
        require_secret(request)
        try:
            database=db();tid,link,user=actor(database,payload)
            if not link:raise domain.Denied('Подключите сайт в личном кабинете')
            server=clean_server(payload['server_id'])
            sections=payload.get('sections',['members','requests'])
            if not isinstance(sections,list) or any(v not in {'members','events','requests','items','telegram_links','public_roster'} for v in sections):raise ValueError('Некорректные разделы')
            from app.staff.business import enabled as business_enabled
            if business_enabled() and payload.get('job_kind') in ('salary_review','discipline_review'):
                raise domain.Denied('Кадровая задача обрабатывается через сайт')
            evidence=None
            if payload.get('job_kind')=='discipline_review':
                from app.staff.telegram_jobs import prepare_discipline_review
                evidence=prepare_discipline_review(database,user,server,payload)
            result=database.mutate(tid,user,server,payload,discipline_evidence=evidence)
            # Return the whole authorized actor snapshot so callers never lose
            # linked profiles when switching a local action's target server.
            fresh=full_actor_data(database,link,{'sections':list(dict.fromkeys([*sections,'members','telegram_links']))})
            return {**fresh,**{k:v for k,v in result.items() if k!='revision'}}
        except Exception as e:errors(e)
    @router.post('/online')
    def online(request:Request,payload:dict):
        require_secret(request)
        try:
            database=db();tid,link,user=actor(database,payload)
            if not link:raise domain.Denied('Нет привязки')
            with database.reader() as c:s=state_read(c)
            p=s['members'].get(payload.get('member_id'))
            first,last=date_filter(payload.get('first')),date_filter(payload.get('last'))
            if not p or p['server']!=clean_server(payload['server_id']):raise domain.Denied('Нет доступа')
            if not domain.can_read(s,user,p):
                # Existing public weekly leaderboard, not arbitrary private history.
                if payload.get('purpose')!='leaderboard' or not p.get('active') or not first or not last or not 0<=(date.fromisoformat(last)-date.fromisoformat(first)).days<=7:
                    raise domain.Denied('Нет доступа')
            return {'days':source.online(p['nick'],p['server'],first,last)}
        except Exception as e:errors(e)
    @router.post('/settings')
    def settings(request:Request,payload:dict):
        require_secret(request)
        try:
            database=db();tid,link,user=actor(database,payload,False)
            if not link:raise domain.Denied('Нет привязки')
            return public_link(database.settings(tid,user['id'],payload))
        except Exception as e:errors(e)

    def authorized_recipients(database,s,identities):
        m,admins,roots,reviewers=linked_scope(database,s,identities,True)
        return {mid:[link] for mid,link in m.items()},reviewers
    @router.post('/tick')
    def tick(request:Request):
        require_secret(request)
        database=db();now=now_ts();token=None
        try:
            # One existing hourly wake also refreshes the admission snapshot
            # when selected; no resident worker and no protected data on error.
            admission_status=getattr(access_control_store,'refresh_admission',lambda:'manual')()
            token,status=database.tick_lease(now)
            result={'status':status,'changed':0,'conflicts':0}
            if token:
                try:
                    snapshot=source.read_direct_snapshot()
                    people,entries=source.parse_snapshot(snapshot)
                    del snapshot
                    result=database.apply_source(token,people,entries,now)
                except Exception:
                    database.release_tick(token)
                    # Source outage must not delay already-created local notifications.
                    result={'status':'source_error','changed':0,'conflicts':0}
            with database.reader() as c:s=state_read(c)
            recipients,reviewers=authorized_recipients(database,s,claims())
            result['notifications_enqueued']=database.materialize(recipients,now,reviewers)
            registration_pending,_,registration_count=registration_notices(database,now)
            result['notifications_enqueued']+=registration_count
            result['identity_notifications_enqueued']=registration_count
            result['identity_notification_status']='unavailable' if registration_pending is None else 'ready'
            result['admission_status']=admission_status
            return result
        except Exception as e:errors(e)
    @router.post('/notifications/pull')
    def pull(request:Request,payload:dict):
        require_secret(request)
        try:
            database=db()
            with database.reader() as c:s=state_read(c)
            recipients,reviewers=authorized_recipients(database,s,claims())
            from app.staff.business import notice_valid
            # Re-evaluate current permissions for site-owned scheduled notices.
            business_links,business_admins=business_scope(database,s)
            from app.staff import identity_registration as registration
            identity_pending,identity_owners,_=registration_notices(database,now_ts())
            def valid(row):
                if str(row['event_id']).startswith(registration.EVENT_PREFIX):
                    return registration.notice_valid(row,identity_pending,identity_owners)
                if str(row['event_id']).startswith('business:'):
                    return notice_valid(database,s,row,business_links,business_admins,now_ts())
                if str(row['event_id']).startswith('request:'):
                    rid=str(row['event_id'])[len('request:'):]
                    r=s['requests'].get(rid);member=s['members'].get(row['member_id'])
                    if not r or not member or r.get('status')!='pending' or r.get('member_id')!=row['member_id']:return False
                    return any(x['telegram_id']==row['telegram_id'] and x['user_id']==row['user_id'] and (x['root'] or row['member_id'] not in x['own']) for x in reviewers.get(member.get('server'),[]))
                return any(link['telegram_id']==row['telegram_id'] and link['user_id']==row['user_id'] for link in recipients.get(row['member_id'],[]))
            return database.pull(valid,payload.get('limit',20))
        except Exception as e:errors(e)
    @router.post('/notifications/ack')
    def ack(request:Request,payload:dict):
        require_secret(request)
        try:return db().ack(payload.get('id',payload.get('notification_id')),payload.get('lease_token'))
        except Exception as e:errors(e)
    @router.post('/notifications/nack')
    def nack(request:Request,payload:dict):
        require_secret(request)
        try:return db().ack(payload.get('id',payload.get('notification_id')),payload.get('lease_token'),success=False)
        except Exception as e:errors(e)

    @router.post('/system/read')
    def system_read(request:Request,payload:dict):
        require_secret(request)
        try:
            database=db()
            with database.reader() as c:s=state_read(c)
            link_map,admins,roots,_=linked_scope(database,s,claims())
            selected=clean_server(payload['server_id']) if payload.get('server_id') is not None else None
            members=[]
            for p in s['members'].values():
                if p.get('active') and (selected is None or p['server']==selected):
                    members.append(domain.public_member(p,False))
            cutoff=(datetime.now(timezone.utc).date()-timedelta(days=35)).isoformat()
            recent=heapq.nlargest(1001,(r for r in s['requests'].values() if (r.get('status')=='pending' or (r.get('kind') in ('weekly','leave','problem','resign') and str(r.get('created',''))[:10]>=cutoff)) and r.get('member_id') in link_map
                and (selected is None or s['members'][r['member_id']]['server']==selected)),key=lambda r:(r.get('status')=='pending',r.get('created',''),r['id']))
            requests=[{k:r[k] for k in ('id','member_id','kind','status','created','details','reviewed','protection','legacy_report_id','item_id','item_kind','item_name','quantity','cost_dc') if k in r} for r in recent[:1000]]
            for r in requests:r['description']='Заявка на сайте'
            from app.staff.telegram_jobs import first_allowed, enabled as automation_enabled
            from app.staff.telegram_bridge import meta
            automation_start={};automation_progress={};protections={}
            with database.reader() as c:
                for mid,link in link_map.items():
                    if selected and s['members'][mid]['server']!=selected:continue
                    automation_start[mid]={kind:first_allowed(c,mid,link,now_ts(),kind).isoformat()
                                           for kind in ('salary','attendance_day','attendance_bonus','discipline_oral')}
                    # Contiguous completed/imported days beginning at the verified cutoff.
                    cursor=date.fromisoformat(automation_start[mid]['attendance_day'])
                    last=None
                    rows=c.execute("SELECT period FROM staff_tg_jobs WHERE kind='attendance_day' AND member_id=? AND period>=? ORDER BY period",(mid,cursor.isoformat()))
                    for r in rows:
                        if r['period']!=cursor.isoformat():break
                        last=r['period'];cursor+=timedelta(days=1)
                    automation_progress[mid]={'attendance_day':last}
                    protections[mid]={'exempt_ranges':json.loads(meta(c,'exempt_ranges:'+mid,'[]')),
                                      'pending_problem':meta(c,'pending_problem:'+mid,'0')=='1'}
            from app.staff import business
            with database.reader() as c:bootstrap_done=meta(c,'business_bootstrap_done')=='1'
            return {'business_ready':business.ready(database),'business_bootstrap_done':bootstrap_done,'business_authority_enabled':business.enabled(),
                    'business_bootstrap_open':os.environ.get('STAFF_BUSINESS_BOOTSTRAP_ENABLED','').casefold()=='true',
                    'revision':s['revision'],'members':members,'requests':requests,'requests_truncated':len(recent)>1000,'automation_enabled':automation_enabled(),'automation_start':automation_start,'automation_progress':automation_progress,'protections':protections,
                    'telegram_links':{mid:link['telegram_id'] for mid,link in link_map.items() if not selected or s['members'][mid]['server']==selected},
                    'admin_telegram_ids':sorted(admins[selected] if selected else set.intersection(*admins.values())),
                    'root_telegram_ids':sorted(roots),
                    'admin_scopes':{str(tid):sorted(srv for srv,ids in admins.items() if tid in ids) for tid in set.union(*admins.values())}}
        except Exception as e:errors(e)
    @router.post('/system/online')
    def system_online(request:Request,payload:dict):
        require_secret(request)
        try:
            database=db()
            with database.reader() as c:s=state_read(c)
            p=s['members'].get(payload.get('member_id'))
            if not p or not p.get('active') or p['server']!=clean_server(payload['server_id']):raise domain.Denied('Нет доступа')
            return {'days':source.online(p['nick'],p['server'],date_filter(payload.get('first')),date_filter(payload.get('last')))}
        except Exception as e:errors(e)
    @router.post('/system/change')
    def system_change(request:Request,payload:dict):
        require_secret(request)
        try:
            from app.staff.telegram_jobs import system_job
            from app.staff.business import enabled as business_enabled
            if business_enabled():raise domain.Denied('Расписание выполняет сайт')
            database=db()
            with database.reader() as c:s=state_read(c)
            link_map,_,_,_=linked_scope(database,s,claims())
            if payload.get('member_id') not in link_map:raise domain.Denied('Нет проверенной привязки сотрудника')
            return system_job(database,payload,link_map[payload["member_id"]])
        except Exception as e:errors(e)

    # Root-only explicit migration of prior human-approved bot mappings. No auto
    # binding based on nickname or Telegram self-claims.
    @router.post('/migration/preview')
    def migration_preview(request:Request,payload:dict):
        try:
            from app.staff.telegram_migration import preview_migration
            u=browser_user(request)
            if not domain.root(u):raise domain.Denied('Только владелец сайта')
            return preview_migration(db(),auth_service,claims(),payload)
        except Exception as e:errors(e)
    @router.post('/migration/apply')
    def migration_apply(request:Request,payload:dict):
        try:
            from app.staff.telegram_migration import apply_migration
            require_migration_apply();u=browser_user(request)
            if not domain.root(u):raise domain.Denied('Только владелец сайта')
            return apply_migration(db(),auth_service,claims(),payload)
        except Exception as e:errors(e)
    @router.post('/migration/stage')
    def migration_stage(request:Request,payload:dict):
        require_secret(request,migration=True)
        try:
            from app.staff.telegram_migration import stage_batch
            return stage_batch(db(),payload)
        except Exception as e:errors(e)
    @router.get('/migration/staged')
    def migration_staged(request:Request,response:Response):
        response.headers['Cache-Control']='no-store'
        try:
            from app.staff.telegram_migration import list_batches
            u=browser_user(request)
            if not domain.root(u):raise domain.Denied('Только владелец сайта')
            return {'batches':list_batches(db()),'migration_enabled':migration_enabled()}
        except Exception as e:errors(e)
    @router.post('/migration/staged/preview')
    def staged_preview(request:Request,response:Response,payload:dict):
        response.headers['Cache-Control']='no-store'
        try:
            from app.staff.telegram_migration import preview_staged
            u=browser_user(request)
            if not domain.root(u):raise domain.Denied('Только владелец сайта')
            return preview_staged(db(),auth_service,claims(),payload)
        except Exception as e:errors(e)
    @router.post('/migration/staged/apply')
    def staged_apply(request:Request,payload:dict):
        try:
            from app.staff.telegram_migration import apply_staged
            require_migration_apply();u=browser_user(request)
            if not domain.root(u):raise domain.Denied('Только владелец сайта')
            return apply_staged(db(),auth_service,claims(),payload)
        except Exception as e:errors(e)
    # Full legacy archive uses the same durable site volume but a separate
    # encrypted append-only store; it cannot change the active roster/ledger.
    def archive_db():
        db()  # Reuse the production volume guard before any file access.
        from app.staff.telegram_archive import ArchiveStore
        return ArchiveStore(admin_dir/'staff_telegram_history.sqlite3')
    async def limited_payload(request,max_bytes):
        try:
            raw=bytearray()
            async for chunk in request.stream():
                if len(raw)+len(chunk)>max_bytes:raise HTTPException(413,'Слишком большой пакет')
                raw.extend(chunk)
            data=json.loads(raw)
            if not isinstance(data,dict):raise ValueError()
            return data
        except HTTPException:raise
        except Exception:raise HTTPException(422,'Некорректный пакет') from None
    @router.post('/source/credential-transfer')
    async def credential_transfer(request:Request,response:Response):
        require_secret(request,migration=True)
        if os.environ.get('STAFF_SHEET_CREDENTIAL_TRANSFER_ENABLED','').casefold()!='true':
            raise HTTPException(503,'Перенос подключения выключен')
        response.headers['Cache-Control']='no-store'
        payload=await limited_payload(request,128*1024)
        try:
            db()
            from app.staff.credential_transfer import transfer
            return transfer(admin_dir/'staff_reader_private.sqlite3',payload)
        except Exception as e:errors(e)
    @router.post('/source/credential-preview')
    def credential_preview(request:Request,response:Response):
        require_secret(request,migration=True)
        response.headers['Cache-Control']='no-store'
        result={'configured':False,'direct_enabled':source.direct_enabled(),'valid':False,'transferred':False,
                'member_count':0,'log_count':0,'servers':{},'read_only':True}
        try:
            db()
            from app.staff.credential_transfer import verify_transferred
            if not verify_transferred(admin_dir/'staff_reader_private.sqlite3'):return result
            result['configured']=source.direct_configured();result['transferred']=True
            people,entries=source.parse_snapshot(source.read_direct_snapshot())
            return {**result,'valid':True,'member_count':len(people),'log_count':len(entries),
                    'servers':{server:sum(p['server']==server for p in people.values()) for server in SERVER_NAMES.values()}}
        except Exception:return {**result,'message':'Перенесённый источник пока не подтверждён'}
    @router.post('/archive/begin')
    async def archive_begin(request:Request):
        require_secret(request,migration=True)
        payload=await limited_payload(request,2*1024*1024)
        try:return archive_db().begin(payload)
        except Exception as e:errors(e)
    @router.post('/archive/chunk')
    async def archive_chunk(request:Request):
        require_secret(request,migration=True)
        payload=await limited_payload(request,2*1024*1024)
        try:return archive_db().chunk(payload)
        except Exception as e:errors(e)
    @router.post('/archive/seal')
    def archive_seal(request:Request,payload:dict):
        require_secret(request,migration=True)
        try:return archive_db().seal(payload.get('archive_id'))
        except Exception as e:errors(e)
    @router.post('/archive/receipt')
    def archive_receipt(request:Request,response:Response,payload:dict):
        # Active startup checks the previously accepted archive after the
        # migration gate is closed; staging and credentials remain disabled.
        migration=migration_enabled()
        require_secret(request,migration=migration)
        response.headers['Cache-Control']='no-store'
        try:return archive_db().receipt(payload.get('archive_id'),accepted_only=not migration)
        except Exception as e:errors(e)
    @router.get('/archive/status')
    def archive_status(request:Request,response:Response):
        response.headers['Cache-Control']='no-store'
        try:
            u=browser_user(request)
            return {'archives':archive_db().status(domain.root(u)),'migration_enabled':migration_enabled() if domain.root(u) else False}
        except Exception as e:errors(e)
    @router.post('/archive/accept')
    def archive_accept(request:Request,payload:dict):
        require_migration()
        try:
            user=browser_user(request)
            if not domain.root(user):raise domain.Denied('Только владелец сайта')
            return archive_db().accept(payload.get('archive_id'),payload.get('manifest_sha256'),user['id'],payload.get('confirm'))
        except Exception as e:errors(e)
    def archive_read_user(database,user,link,payload,*,service=False,skip_report_ids=()):
        with database.reader() as c:s=state_read(c)
        root=domain.root(user);own,managed=domain.scope(s,user)
        selected=SERVER_NAMES.get(payload.get('server_id') or (user.get('identity') or {}).get('server'))
        if not root and selected not in SERVER_IDS:raise domain.Denied('Выберите сервер')
        own_profiles=[(s['members'][mid]['server'],s['members'][mid]['nick'].casefold()) for mid in own if s['members'][mid]['server']==selected]
        managed={selected}&managed
        # Same site permission used for current reports and logs.
        table=payload.get('table')
        if table in ('report','report_archive','staff_problem','staff_leave','staff_purchase','bridge_purchase','bridge_report') and not user_has_permission(user,'staff:review'):managed=set()
        if table=='audit' and not user_has_permission(user,'staff:logs'):managed=set()
        subjects=[]
        if managed:
            # No inference from an unverified archival nickname; the original
            # Telegram subject must still be a current independently bound staff.
            mapping,*_=linked_scope(database,s,claims())
            subjects=[(l['telegram_id'],s['members'][mid]['server'],s['members'][mid]['nick'].casefold())
                      for mid,l in mapping.items() if s['members'][mid]['server'] in managed]
        return archive_db().read(payload,is_root=root,tid=link['telegram_id'] if link else None,
                                 own=own_profiles,managed=managed,managed_subjects=subjects,service=service,skip_report_ids=skip_report_ids)
    @router.post('/archive/history')
    def archive_history(request:Request,response:Response,payload:dict):
        response.headers['Cache-Control']='no-store'
        try:
            user=browser_user(request);database=db()
            server_id=request.headers.get('X-Server-Id') or (user.get('identity') or {}).get('server') or 'hitech'
            return archive_read_user(database,user,database.link_for_user(user['id']),{**payload,'server_id':server_id})
        except Exception as e:errors(e)
    @router.post('/archive/read')
    def archive_read(request:Request,response:Response,payload:dict):
        require_secret(request)
        response.headers['Cache-Control']='no-store'
        try:
            database=db();tid,link,user=actor(database,payload)
            if not link:raise domain.Denied('Нет привязки')
            return archive_read_user(database,user,link,payload,service=True)
        except Exception as e:errors(e)

    @router.post('/reports/read')
    def reports_read(request:Request,response:Response,payload:dict):
        require_secret(request)
        response.headers['Cache-Control']='no-store'
        try:
            from app.staff.telegram_archive import read_filters,match_filters,canonical
            from app.staff.telegram_bridge import read_evidence
            database=db();tid,link,user=actor(database,payload)
            if not link:raise domain.Denied('Нет привязки')
            selected=clean_server(payload['server_id'])
            count=limit(payload.get('limit'),25,100);filters=read_filters(payload)
            query=payload.get('query','')
            if not isinstance(query,str) or len(query)>200:raise ValueError('Некорректный поиск')
            terms=query.casefold().split();detail=payload.get('report_id');site_exact=payload.get('site_id')
            if site_exact is not None and (not isinstance(site_exact,str) or not re.fullmatch(r'[A-Za-z0-9:_-]{1,160}',site_exact) or detail is not None):
                raise ValueError('Некорректный идентификатор заявки')
            exact=detail is not None or site_exact is not None
            if detail is not None and (type(detail) is not int or not 1<=detail<=2**53-1):raise ValueError('Некорректный номер')
            cursor=payload.get('cursor') or {'source':'live'}
            if not isinstance(cursor,dict) or cursor.get('source') not in ('live','archive'):raise ValueError('Некорректная страница')
            with database.reader() as c:s=state_read(c)
            own,managed=domain.scope(s,user)
            can_review=domain.root(user) or selected in managed and user_has_permission(user,'staff:review')
            visible={mid for mid,p in s['members'].items() if p['server']==selected and (mid in own or can_review)}
            # Imported pending reports are the authoritative live record.
            # Their original proof metadata remains archived, but not duplicated.
            dedup={r['legacy_report_id'] for r in s['requests'].values() if r.get('member_id') in visible and type(r.get('legacy_report_id')) is int}
            ids,_,_,_=linked_scope(database,s,claims()) if can_review else ({mid:link for mid in own},None,None,None)
            rows=[];next_cursor=None
            def archived_rows(*,rid=None,after=None,cap=100,skip=True):
                base=payload if skip else {k:v for k,v in payload.items() if k not in ('kind','status','target_nick','nick','rule','first','last','query','site_id')}
                req={**base,'table':'report','server':selected,'order':'desc','limit':cap,'after':after}
                if rid is not None:req['report_id']=rid
                else:req.pop('report_id',None)
                return archive_read_user(database,user,link,req,service=True,skip_report_ids=dedup if skip else ())
            def normalized(r,number,*,with_files=False,with_count=False):
                p=s['members'][r['member_id']];d=r.get('details') or {};files=[]
                legacy=r.get('legacy_report_id')
                attachment_count=r.get('attachment_count',0)
                if with_files:
                    evidence=read_evidence(database,user,selected,r['id'])['attachments']
                    files=[{'kind':a['kind'],'file':a['file_id'],'caption':a['caption']} for a in evidence]
                    if not files and legacy:
                        old=archived_rows(rid=legacy,cap=1,skip=False)['rows']
                        if old:
                            try:files=json.loads(old[0]['data'].get('files') or '[]')
                            except (ValueError,TypeError):files=[]
                elif with_count and legacy and not attachment_count:
                    old=archived_rows(rid=legacy,cap=1,skip=False)['rows']
                    if old:attachment_count=old[0]['data'].get('attachment_refs_count',0)
                return {'id':number,'display_number':number,'site_id':r['id'],'member_id':p['id'],'details':d,'user':(ids.get(p['id']) or {}).get('telegram_id'),
                    'nick':p['nick'],'server':p['server'],'kind':r['kind'],'status':r['status'],'coins':r.get('cost_dc',0),
                    'created':r['created'],'target_nick':d.get('player_nick') or d.get('target_nick') or d.get('shop_name') or '',
                    'rule':d.get('rule_point') or d.get('rule') or d.get('section_name') or '', 'description':r['description'],
                    'files':json.dumps(files,ensure_ascii=False),'attachment_count':len(files) if with_files else attachment_count,'source':'site'}
            def number_for(r):
                if type(r.get('legacy_report_id')) is int:return r['legacy_report_id']
                with database.transaction() as c:
                    old=c.execute('SELECT number FROM staff_tg_report_numbers WHERE request_id=?',(r['id'],)).fetchone()
                    if old:return old[0]
                    largest=c.execute('SELECT MAX(number) FROM staff_tg_report_numbers').fetchone()[0] or 0
                    number=max(10**12,largest+1,archive_db().max_report_id()+1)
                    if number>2**53-1:raise RuntimeError('Диапазон номеров исчерпан')
                    c.execute('INSERT INTO staff_tg_report_numbers VALUES(?,?)',(r['id'],number))
                    return number
            candidates=[]
            if cursor['source']=='live' or exact:
                exact_site=site_exact
                if detail is not None:
                    with database.reader() as c:
                        row=c.execute('SELECT request_id FROM staff_tg_report_numbers WHERE number=?',(detail,)).fetchone()
                        exact_site=row[0] if row else None
                edge=(cursor.get('created'),cursor.get('site_id'))
                if cursor['source']=='live' and edge!=(None,None) and not all(isinstance(v,str) for v in edge):raise ValueError('Некорректная страница')
                for r in s['requests'].values():
                    if r['member_id'] not in visible:continue
                    if site_exact is not None and r['id']!=site_exact:continue
                    if detail is not None and r.get('legacy_report_id')!=detail and r['id']!=exact_site:continue
                    if not exact and edge!=(None,None) and (r['created'],r['id'])>=edge:continue
                    # Search/filter without allocating global report rows.
                    view=normalized(r,0)
                    if match_filters(view,filters) and all(t in canonical(view).decode().casefold() for t in terms):candidates.append(r)
                candidates=heapq.nlargest(count+1,candidates,key=lambda r:(r['created'],r['id']))
                for r in candidates[:count]:rows.append(normalized(r,number_for(r),with_files=exact,with_count=True))
                if len(candidates)>count:
                    last=candidates[count-1];next_cursor={'source':'live','created':last['created'],'site_id':last['id']}
                elif len(rows)>=count and not exact:next_cursor={'source':'archive'}
            if site_exact is None and next_cursor is None and len(rows)<count and (detail is None or not rows):
                archive=archived_rows(rid=detail,after=cursor.get('after') if cursor['source']=='archive' else None,cap=count-len(rows))
                for item in archive['rows']:
                    r=item['data'];r['source']='archive';r['display_number']=r.get('id')
                    r['attachment_count']=r.pop('attachment_refs_count',0)
                    if detail is None:r['files']='[]'
                    rows.append(r)
                if archive['next_after'] is not None:next_cursor={'source':'archive','after':archive['next_after']}
            return {'rows':rows,'next_cursor':next_cursor,'total':None}
        except Exception as e:errors(e)
    @router.post('/evidence/read')
    def evidence_read(request:Request,response:Response,payload:dict):
        require_secret(request)
        response.headers['Cache-Control']='no-store'
        try:
            database=db();tid,link,user=actor(database,payload)
            if not link:raise domain.Denied('Нет привязки')
            from app.staff.telegram_bridge import read_evidence
            return read_evidence(database,user,clean_server(payload['server_id']),payload.get('request_id'))
        except Exception as e:errors(e)
    # Authoritative staff calculations. Telegram is only a typed client.
    def business_scope(database,s):
        identities=claims()
        links,admins,roots,_=linked_scope(database,s,identities)
        by_tid={l['telegram_id']:l for l in database.links()}
        admin_links={}
        for sid,server in SERVER_NAMES.items():
            scoped=[]
            for tid in admins[server]:
                l=by_tid.get(tid)
                if not l:continue
                u=load_user(l['user_id'],sid,identities)
                if not u:continue
                scoped.append({**l,'business_root':domain.root(u),'business_own':domain.scope(s,u)[0],'business_rights':list(u.get('permissions') or [])})
            admin_links[server]=scoped
        return links,admin_links
    def business_read_user(database,user,server,payload,*,browser=False):
        from app.staff import business
        section=payload.get('section');now=now_ts();today=datetime.fromtimestamp(now,business.MOSCOW).date()
        with database.reader() as c:s=state_read(c)
        own,managed=domain.scope(s,user)
        if section in ('weekly_top','online_ranking'):
            # Public roster ranking, calculated globally. Staff scope cannot
            # change eligibility, global placement or prize.
            if domain.root(user):allowed=set(SERVER_IDS)
            elif managed:allowed=set(managed)
            else:
                allowed={s['members'][mid]['server'] for mid in own}
                if not allowed:allowed={server} if domain.permitted(user,'tab:staff',server) else set()
            if server not in allowed and not domain.root(user):raise domain.Denied('Нет доступа к рейтингу')
            if section=='weekly_top':
                end=business.day(payload['end']) if payload.get('end') else today
                if end>today or (today-end).days>93:raise ValueError('Период вне последних 93 дней')
                result=business.weekly_top(database,end,now=now)
                return {**result,'winners':[r for r in result['winners'] if r['server'] in allowed],'scoped':allowed!=set(SERVER_IDS)}
            week,first,last,earliest,current=business.historical_week(today,business.day(payload['week']) if payload.get('week') else None)
            ranked=business.rank_rows(s,first,last)
            return {'week':str(week),'first':str(first),'end':str(last),'earliest':str(earliest),'current':str(current),
                    'rows':[r for r in ranked if r['server'] in allowed],'scoped':allowed!=set(SERVER_IDS)}
        if section in ('promotion','online_summary','purchase_quote','request_options'):
            p=business.visible_person(s,user,server,payload.get('member_id'))
            if section=='promotion':
                result=business.promotion_data(s,p,business.local_time(now).date())
                result['can_request']=bool(result['can_request'] and p['id'] in own and domain.permitted(user,'staff:request',server))
                return result
            if section=='online_summary':return business.online_summary(p,today,payload)
            if section=='purchase_quote':return business.purchase_quote(s,user,p,server,payload)
            choices=business.request_kinds(s,p,business.local_time(now).date()) if p['id'] in own and domain.permitted(user,'staff:request',server) else []
            return {'kinds':choices,'reward_dc':{'shop':100 if 'shop' in choices and p['role'] not in domain.MANAGER_ROLES else 0,'extra':50 if 'extra' in choices and p['role'] not in domain.MANAGER_ROLES else 0},
                    'attendance_limits':[{'role':role,'days':days,'period':'month' if role==source.ROLES[4] else 'position'} for role,days in business.jobs.ATTENDANCE_LIMITS.items()],
                    'shop_steps':[{'title':title,'instruction':instruction} for title,instruction in business.SHOP_STEPS],'shop_answers':business.SHOP_ANSWERS}
        if section in ('salary_tasks','discipline_tasks','admin_summary','attendance_issues'):
            links,_=business_scope(database,s)
            if section=='admin_summary':return business.admin_summary(database,s,user,server,links,now)
            if section=='attendance_issues':return business.attendance_issues(database,s,user,server)
            return business.task_rows(database,s,user,server,payload,links,now=now)
        raise ValueError('Неизвестный раздел')
    @router.post('/business/read')
    def site_business_read(request:Request,response:Response,payload:dict):
        require_secret(request);response.headers['Cache-Control']='no-store'
        try:
            database=db();tid,link,user=actor(database,payload)
            if not link:raise domain.Denied('Нет привязки')
            return business_read_user(database,user,clean_server(payload['server_id']),payload)
        except Exception as e:errors(e)
    @router.post('/business/history')
    def browser_business_read(request:Request,response:Response,payload:dict):
        response.headers['Cache-Control']='no-store'
        try:
            user=browser_user(request);sid=request.headers.get('X-Server-Id') or (user.get('identity') or {}).get('server') or 'hitech'
            return business_read_user(db(),user,clean_server(sid),payload,browser=True)
        except Exception as e:errors(e)
    @router.post('/business/change')
    def site_business_change(request:Request,payload:dict):
        require_secret(request)
        try:
            from app.staff import business
            database=db()
            if not business.ready(database):raise domain.Denied('Управление задачами сайта ещё не включено')
            tid,link,user=actor(database,payload)
            if not link:raise domain.Denied('Нет привязки')
            server=clean_server(payload['server_id']);now=now_ts()
            if payload.get('op')=='promotion_request':
                with database.reader() as c:s=state_read(c)
                p=business.visible_person(s,user,server,payload.get('member_id'))
                info=business.promotion_data(s,p,business.local_time(now).date())
                desc='Наступил срок повышения: '+str(info.get('deadline') or '')
                # Same idempotent request mutation and domain generation;
                # overdue and pending checks are evaluated inside transaction.
                return database.mutate(tid,user,server,{'op':'request','revision':s['revision'],'idempotency_key':payload.get('idempotency_key'),
                    'value':{'member_id':p['id'],'kind':'promotion','description':desc}})
            if payload.get('op')=='attendance_close':return business.close_attendance(database,user,server,payload,now)
            return business.change_task(database,user,server,payload,now=now)
        except Exception as e:errors(e)
    @router.post('/business/manage')
    def browser_business_manage(request:Request,payload:dict):
        try:
            from app.staff import business
            database=db()
            if not business.ready(database):raise domain.Denied('Управление задачами сайта ещё не включено')
            user=browser_user(request);sid=request.headers.get('X-Server-Id') or (user.get('identity') or {}).get('server') or 'hitech'
            server=clean_server(sid);now=now_ts()
            if payload.get('op')=='attendance_close':return business.close_attendance(database,user,server,payload,now)
            return business.change_task(database,user,server,payload,now=now)
        except Exception as e:errors(e)
    @router.post('/business/tick')
    def business_tick(request:Request):
        require_secret(request)
        try:
            from app.staff import business
            database=db()
            if not business.enabled():return {'status':'disabled','jobs':0,'notifications_enqueued':0}
            with database.reader() as c:s=state_read(c)
            links,admins=business_scope(database,s)
            result=business.tick(database,links,admins)
            if result.get('status')!='complete':return result
            # Job events use the same durable site outbox; no Telegram API calls.
            with database.reader() as c:s=state_read(c)
            recipients,reviewers=authorized_recipients(database,s,claims())
            result['notifications_enqueued']+=database.materialize(recipients,now_ts(),reviewers)
            return result
        except Exception as e:errors(e)
    @router.post('/business/bootstrap')
    def business_bootstrap(request:Request,payload:dict):
        require_secret(request)
        try:
            from app.staff import business
            if business.enabled() or os.environ.get('STAFF_BUSINESS_BOOTSTRAP_ENABLED','').casefold()!='true':raise domain.Denied('Перенос текущих задач закрыт')
            database=db()
            with database.reader() as c:s=state_read(c)
            links,admins=business_scope(database,s)
            # Import archived dedup in bounded transactions, only identifiers.
            from app.staff.telegram_bridge import meta,setmeta
            archive=archive_db()
            accepted_id=archive.latest_accepted_id()
            if payload.get('final') is True:
                ident=payload.get('archive_id')
                if not accepted_id or ident!=accepted_id:raise domain.Conflict('Не подтверждён принятый архив бота')
                receipt=archive.receipt(ident,accepted_only=True)
                if receipt['manifest_sha256']!=payload.get('manifest_sha256') or receipt['source_sha256']!=payload.get('source_sha256'):
                    raise domain.Conflict('Архив не совпадает с подтверждённым переносом')
                with database.reader() as c:
                    pinned=meta(c,'business_bootstrap_archive')
                    if pinned and pinned!=receipt['manifest_sha256']:raise domain.Conflict('Перенос уже связан с другим архивом')
            with database.reader() as c:done=meta(c,'business_archive_dedup')=='1'
            if not done:
                batch=[]
                for key,recipient in archive.legacy_notification_keys():
                    if type(recipient) is not int or recipient<=0:continue
                    batch.append({'event_key':key,'recipient':recipient})
                    if len(batch)>=500:
                        business.bootstrap(database,s,links,admins,{'notifications':batch},now_ts());batch=[]
                if batch:business.bootstrap(database,s,links,admins,{'notifications':batch},now_ts())
                with database.transaction() as c:setmeta(c,'business_archive_dedup','1')
            result=business.bootstrap(database,s,links,admins,payload,now_ts())
            if payload.get('final') is True:
                with database.transaction() as c:
                    setmeta(c,'business_bootstrap_archive',receipt['manifest_sha256'])
                    setmeta(c,'business_bootstrap_done','1')
                    if meta(c,'business_bootstrap_at') is None:setmeta(c,'business_bootstrap_at',now_ts())
            return {**result,'complete':payload.get('final') is True}
        except Exception as e:errors(e)
    return router
