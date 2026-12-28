"""Opt-in account policy: preserve legacy grants, derive trusted roster grants per server.

Only root writes policies. Global capabilities never inherit from a server role.
No migration of accounts or personnel records occurs on read.
"""
from __future__ import annotations

from contextlib import closing
import hashlib
import json
import sqlite3
from pathlib import Path
from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from app.auth.database import AccountAccessRecord, AccountAccessAuditRecord
from app.auth.ranks import RANKS, TABS, GROUPS, EDITABLE, effective_permissions
from app.auth.role_policy import policy
from app.staff.bindings import BindingIndex, SERVER_NAMES, email
from app.staff.source import ROLES

MODES = {'legacy', 'auto', 'manual'}
# Site-wide surfaces cannot be enabled by an inferred rank on just one server.
GLOBAL = {
    'tab:nicks', 'nicks:export', 'tab:commands', 'commands:edit',
    'tab:tasks', 'tasks:manage', 'settings:manage', 'debug:manage',
    'archive:intelligence:read', 'archive:intelligence:edit',
}
# Rights to modify shared game/site records, read protected files, operate MCP,
# or manage personnel are root-approved per account rather than rank-inherited.
CRITICAL = GLOBAL | {
    'tab:cloud', 'tab:technical', 'recipes:edit', 'files:add', 'files:manage',
    'files:download', 'machines:edit', 'resources:edit', 'prices:manage',
    'templates:view-all', 'templates:edit', 'auctions:edit', 'mod-icons:manage',
    'mcp:use', 'staff:manage', 'staff:discipline', 'staff:days', 'staff:balance',
    'staff:logs', 'staff:promote', 'staff:review',
}
SERVER = EDITABLE - GLOBAL
RANK_FOR_ROLE = dict(zip(ROLES, tuple(RANKS)[1:]))


def record_mode(row):
    try:
        mode = json.loads(row.body)['mode']
        return mode if mode in MODES else 'invalid'
    except (ValueError, KeyError, TypeError):
        return 'invalid'


def _default(user, server_ids):
    return {'revision': 0, 'mode': 'legacy',
            'servers': {s: {'role': user.get('role', 'default'), 'overrides': {}} for s in server_ids},
            'global': {'overrides': {}}}


def load_config(session, user, server_ids):
    row = session.get(AccountAccessRecord, user['id'])
    if row is None:
        return _default(user, server_ids)
    raw = json.loads(row.body)
    # Deleted servers cannot poison remaining configured server grants. Incoming
    # preview/save still rejects unknown IDs; only stored historical keys are ignored.
    raw['servers']={sid:cfg for sid,cfg in raw['servers'].items() if sid in server_ids}
    cfg = normalize_config({**raw, 'revision': row.revision}, user, server_ids)
    return cfg


def _overrides(raw, permitted):
    if not isinstance(raw, dict) or set(raw)-permitted or any(x not in ('allow','deny') for x in raw.values()):
        raise ValueError('Некорректные индивидуальные разрешения')
    return dict(sorted(raw.items()))


def normalize_config(raw, user, server_ids):
    if not isinstance(raw, dict) or type(raw.get('revision')) is not int or raw['revision'] < 0:
        raise ValueError('Некорректная версия настроек')
    mode=raw.get('mode')
    if mode not in MODES:
        raise ValueError('Некорректный режим доступа')
    ids=set(server_ids)
    servers=raw.get('servers')
    global_raw=raw.get('global')
    if not isinstance(servers,dict) or set(servers)-ids or not isinstance(global_raw,dict) or set(global_raw)!={'overrides'}:
        raise ValueError('Некорректные серверы доступа')
    # In opt-in modes, omitted/new server scopes stay closed until root explicitly reviews them.
    out={'revision':raw['revision'],'mode':mode,'servers':{},'global':{'overrides':{}}}
    for sid,cfg in servers.items():
        if not isinstance(cfg,dict) or set(cfg)!={'role','overrides'} or cfg['role'] not in RANKS:
            raise ValueError('Некорректная роль сервера')
        out['servers'][sid]={'role':cfg['role'],'overrides':_overrides(cfg['overrides'],SERVER)}
    out['global']={'overrides':_overrides(global_raw['overrides'],GLOBAL)}
    if mode=='legacy':
        return {**_default(user,server_ids),'revision':raw['revision']}
    return out


def read_roster(admin_dir):
    """Read only the narrow roster projection, never full events/requests/items.

    Existing store is a JSON singleton. SQLite extracts fields inside the query;
    no persistent cache or background copy can make access revocations stale.
    """
    path=Path(admin_dir)/'personnel.sqlite3'
    if not path.is_file():
        return {'members':{}}
    with closing(sqlite3.connect(path.resolve().as_uri()+'?mode=ro',uri=True,timeout=3)) as db:
        row=db.execute("SELECT json_extract(body,'$.members'),json_extract(body,'$.unlinked_nicks') FROM personnel_state WHERE id=1").fetchone()
        if row is None:return {'members':{}}
        return {'members':json.loads(row[0] or '{}'),'unlinked_nicks':json.loads(row[1] or '[]')}


def _snapshot(role,perms,status,roster=None):
    item={'role':role,'permissions':sorted(set(perms)),'status':status}
    if roster:item['roster']=roster
    return item


def _grant(base, overrides):
    allow={p for p,v in overrides.items() if v=='allow'}
    deny={p for p,v in overrides.items() if v=='deny'}
    return (set(base)|allow)-deny


def project(user,config,servers,matrix,roster,claims):
    """All server snapshots from one fresh trust context; no cross-server union."""
    identity=user.get('identity') or {}
    index=BindingIndex(roster,claims)
    result={}
    for sid in servers:
        matches=[]
        if sid in SERVER_NAMES:
            for p in roster['members'].values():
                if p['server']!=SERVER_NAMES[sid] or not p.get('active'): continue
                owner,origin=index.effective(p)
                if owner and owner==email(user.get('email')):
                    matches.append((p,origin))
        roster_meta=None
        if len(matches)==1:
            p,origin=matches[0]
            roster_meta={'nick':p['nick'],'server':p['server'],'role':p.get('source_role',p.get('role')),'source':origin}
            if issue:=index.conflict(p):roster_meta['conflict']=issue
        if user.get('is_root_admin') or config['mode']=='legacy':
            result[sid]=_snapshot(user.get('role','default'),user.get('permissions') or [],'legacy',roster_meta);continue
        if identity.get('status') not in ('legacy','verified'):
            result[sid]=_snapshot('default',[],'pending');continue
        settings=config['servers'].get(sid)
        if settings is None:
            result[sid]=_snapshot('default',{'view'},'unresolved');continue
        if config['mode']=='auto':
            if len(matches)!=1:
                result[sid]=_snapshot('default',{'view'},'conflict' if len(matches)>1 else 'unresolved');continue
            p,origin=matches[0]
            role=RANK_FOR_ROLE.get(p.get('source_role'))
            if index.conflict(p) or not role:
                result[sid]=_snapshot('default',{'view'},'conflict',roster_meta);continue
        else:
            role=settings['role']
        inherited=set(matrix['roles'][role])-CRITICAL
        grants=_grant(inherited,settings['overrides'])
        grants=_grant(grants,config['global']['overrides'])
        # Preserve dependency semantics: a denied tab blocks its associated actions.
        perms=effective_permissions(role,grants)
        if 'archive:intelligence:read' not in perms:perms.discard('archive:intelligence:edit')
        result[sid]=_snapshot(role,perms,config['mode'],roster_meta)
    return result


def _query_claims(session):
    from app.auth.database import UserRecord,PlayerIdentityRecord
    rows=session.query(UserRecord.email,PlayerIdentityRecord.nickname,PlayerIdentityRecord.server).join(
        PlayerIdentityRecord,PlayerIdentityRecord.user_id==UserRecord.id
    ).filter(PlayerIdentityRecord.status=='verified').all()
    return [{'email':e,'nickname':n,'server':s} for e,n,s in rows if n and s]


def resolve_user(auth_service, admin_dir, user, server_id, *, server_ids=None, include_server_access=False):
    """Resolve permissions for the authoritative route server, including MCP/Telegram.

    Legacy users remain byte-for-byte permission-compatible. For an opted-in
    account, backend or resolver errors fail closed for all scoped operations.
    """
    if user.get('is_root_admin') or user.get('access_mode') in (None,'legacy'):
        return dict(user)
    ids=list(dict.fromkeys(server_ids if server_ids is not None else SERVER_NAMES))
    try:
        with auth_service._require_session_factory()() as db:
            cfg=load_config(db,user,ids)
            matrix=policy(db)
            claims=_query_claims(db)
        snapshots=project(user,cfg,ids,matrix,read_roster(admin_dir),claims)
    except Exception:
        snapshots={sid:_snapshot('default',{'view'},'invalid') for sid in ids}
    chosen=snapshots.get(server_id) or _snapshot('default',{'view'},'unresolved')
    out={**user,'role':chosen['role'],'permissions':chosen['permissions'],'access_server':server_id,
         '_staff_permissions_by_server':{SERVER_NAMES[sid]:snapshots[sid]['permissions'] for sid in ids if sid in SERVER_NAMES}}
    if include_server_access:
        out['server_access']={sid:{k:v for k,v in entry.items() if k!='roster'} for sid,entry in snapshots.items()}
    return out


def catalog():
    out={}
    for tab,label in TABS.items():
        key='tab:'+tab
        out[key]={'key':key,'label':'Вкладка: '+label,'scope':'global' if key in GLOBAL else 'server','critical':key in CRITICAL,'tab':tab}
        for key,label in GROUPS[tab].items():
            out.setdefault(key,{'key':key,'label':label,'scope':'global' if key in GLOBAL else 'server','critical':key in CRITICAL,'tab':tab})
    return list(out.values())


def _digest(obj):
    return hashlib.sha256(json.dumps(obj,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()


def preview(session,user,proposed,server_ids,roster):
    current=load_config(session,user,server_ids)
    target=normalize_config(proposed,user,server_ids)
    if current['revision']!=target['revision']:raise RuntimeError('Настройки аккаунта изменились. Обновите список.')
    matrix=policy(session);claims=_query_claims(session)
    before=project(user,current,server_ids,matrix,roster,claims)
    after=project(user,target,server_ids,matrix,roster,claims)
    added={sid:sorted(set(after[sid]['permissions'])-set(before[sid]['permissions'])) for sid in server_ids}
    removed={sid:sorted(set(before[sid]['permissions'])-set(after[sid]['permissions'])) for sid in server_ids}
    proof=_digest({'target':target,'before':before,'after':after,'matrix_revision':matrix['revision'],'user_id':user['id']})
    return {'before':before,'after':after,'added':added,'removed':removed,'preview_hash':proof}


def save(session,user,proposed,server_ids,roster,actor):
    if proposed.get('confirm') is not True:raise ValueError('Подтвердите изменения после предпросмотра.')
    current=load_config(session,user,server_ids)
    target=normalize_config(proposed,user,server_ids)
    proof=preview(session,user,proposed,server_ids,roster)['preview_hash']
    if proof!=proposed.get('preview_hash'):raise RuntimeError('Предпросмотр устарел. Проверьте изменения снова.')
    revision=current['revision']+1
    body=json.dumps({k:v for k,v in target.items() if k!='revision'},ensure_ascii=False,sort_keys=True)
    before=json.dumps({k:v for k,v in current.items() if k!='revision'},ensure_ascii=False,sort_keys=True)
    if current['revision']==0:
        session.add(AccountAccessRecord(user_id=user['id'],revision=revision,body=body))
    else:
        count=session.execute(update(AccountAccessRecord).where(AccountAccessRecord.user_id==user['id'],AccountAccessRecord.revision==current['revision']).values(revision=revision,body=body)).rowcount
        if count!=1:raise RuntimeError('Настройки аккаунта изменились. Обновите список.')
    session.add(AccountAccessAuditRecord(user_id=user['id'],revision=revision,actor=actor,before=before,after=body))
    try:session.commit()
    except IntegrityError as exc:
        session.rollback();raise RuntimeError('Настройки аккаунта изменились. Обновите список.') from exc


def view(session,user,server_labels,roster):
    ids=list(server_labels)
    cfg=load_config(session,user,ids)
    current=project(user,cfg,ids,policy(session),roster,_query_claims(session))
    rows=session.query(AccountAccessAuditRecord).filter(AccountAccessAuditRecord.user_id==user['id']).order_by(AccountAccessAuditRecord.revision.desc()).limit(30).all()
    history=[{'at':r.at.isoformat(),'by':r.actor,'revision':r.revision,'mode':json.loads(r.after)['mode']} for r in rows]
    return {**cfg,'server_labels':server_labels,'permissions':catalog(),'current':current,'audit':history}
