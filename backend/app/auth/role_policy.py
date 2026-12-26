"""Persistent policy and verified nickname registration, without altering existing user rows."""
import json,re
from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from app.auth.database import RankPolicyRecord, PlayerIdentityRecord, UserRecord, utc_now
from app.auth.ranks import RANKS,TABS,GROUPS,EDITABLE,DEFAULTS,permissions_for
from app.auth.permissions import is_root_admin_email

def policy(session):
    row=session.get(RankPolicyRecord,1)
    raw=json.loads(row.body) if row else {}
    return {'revision':row.revision if row else 0,'roles':{r:sorted(permissions_for(r,raw.get(r)) - {'view'}) for r in RANKS},'ranks':RANKS,'tabs':TABS,'groups':GROUPS}

def save(session,payload):
    current=policy(session)
    if type(payload.get('revision')) is not int or payload['revision']!=current['revision']: raise RuntimeError('Матрица изменилась. Обновите страницу.')
    raw=payload.get('roles')
    if not isinstance(raw,dict) or set(raw)!=set(RANKS):raise ValueError('Укажите все звания')
    for role,rights in raw.items():
        if not isinstance(rights,list) or any(not isinstance(p,str) or p not in EDITABLE for p in rights):raise ValueError('Недопустимое право')
    body=json.dumps({r:sorted(set(v)) for r,v in raw.items()},ensure_ascii=False)
    if not current['revision']:
        session.add(RankPolicyRecord(id=1,revision=1,body=body))
    else:
        count=session.execute(update(RankPolicyRecord).where(RankPolicyRecord.id==1,RankPolicyRecord.revision==current['revision']).values(revision=current['revision']+1,body=body)).rowcount
        if count!=1: raise RuntimeError('Матрица изменилась. Обновите страницу.')
    try:session.commit()
    except IntegrityError as e:raise RuntimeError('Матрица изменилась. Обновите страницу.') from e
    return policy(session)

def identity(session,user_id):
    row=session.get(PlayerIdentityRecord,user_id)
    return {'status':row.status,'nickname':row.nickname,'server':row.server} if row else {'status':'legacy','nickname':None,'server':None}

def claim(session,user_id,nick,server):
    nick=str(nick or '').strip()
    if not re.fullmatch(r'[A-Za-z0-9_]{2,32}',nick) or server not in {'hitech','hitech-mobile'}:raise ValueError('Укажите корректный игровой ник и сервер')
    row=session.get(PlayerIdentityRecord,user_id)
    if row and row.status=='verified':raise ValueError('Ник уже подтверждён; обратитесь к владельцу')
    if row is None:row=PlayerIdentityRecord(user_id=user_id,status='pending');session.add(row)
    row.nickname=nick;row.server=server;row.status='pending';row.verification_key=None
    session.commit()
    return identity(session,user_id)

def review(session,user_id,approve,rank):
    user=session.get(UserRecord,user_id); row=session.get(PlayerIdentityRecord,user_id)
    if not user or not row or row.status!='pending' or not row.nickname:raise ValueError('Нет заявки на подтверждение')
    if is_root_admin_email(user.email):raise ValueError('Нельзя изменить владельца')
    if approve:
        if rank not in RANKS:raise ValueError('Неизвестное звание')
        row.verification_key=row.server+':'+row.nickname.casefold()
        row.status='verified';user.role=rank
    else:
        row.status='rejected';row.verification_key=None
    try:session.commit()
    except IntegrityError as e:raise ValueError('Ник уже подтверждён другим аккаунтом на этом сервере') from e
    return identity(session,user_id)
