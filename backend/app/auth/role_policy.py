"""Persistent policy and verified nickname registration, without altering existing user rows."""
import json,re
from sqlalchemy import update, select, exists, delete
from sqlalchemy.exc import IntegrityError
from app.auth.database import RankPolicyRecord, PlayerIdentityRecord, IdentityClaimVersionRecord, UserRecord, utc_now
from app.auth.ranks import RANKS,TABS,GROUPS,EDITABLE,DEFAULTS,permissions_for
from app.auth.permissions import is_root_admin_email
from app.auth.identity_claims import rotate_version, StaleClaim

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
    row=session.execute(select(PlayerIdentityRecord).where(PlayerIdentityRecord.user_id==user_id).with_for_update()).scalar_one_or_none()
    if row and row.status=='verified':raise ValueError('Ник уже подтверждён; обратитесь к владельцу')
    try:
        if row is None:
            session.add(PlayerIdentityRecord(user_id=user_id,status='pending',nickname=nick,server=server,verification_key=None))
            session.flush()
        else:
            # Even without row-lock support (SQLite), a racing approval cannot
            # be overwritten by a claim based on stale pending state.
            result=session.execute(update(PlayerIdentityRecord).where(PlayerIdentityRecord.user_id==user_id,
                PlayerIdentityRecord.status!='verified').values(nickname=nick,server=server,status='pending',verification_key=None)
                .execution_options(synchronize_session=False))
            if result.rowcount!=1:raise ValueError('Ник уже подтверждён; обратитесь к владельцу')
        rotate_version(session,user_id,nick,server)
        session.commit()
    except IntegrityError as e:
        session.rollback();raise ValueError('Заявка изменилась. Повторите отправку.') from e
    session.expire_all()
    return identity(session,user_id)

def review(session,user_id,approve,rank,*,expected_version=None,expected_nick=None,expected_server=None):
    """Shared browser/bot decision, with optional strict request version.

    The pending row and its version are consumed in the same auth transaction.
    A replay or a changed claim cannot grant a role to the new submission.
    """
    user=session.get(UserRecord,user_id)
    row=session.execute(select(PlayerIdentityRecord).where(PlayerIdentityRecord.user_id==user_id).with_for_update()).scalar_one_or_none()
    if not user or not row or row.status!='pending' or not row.nickname:
        if expected_version is not None:raise StaleClaim('Заявка изменилась или уже обработана')
        raise ValueError('Нет заявки на подтверждение')
    if is_root_admin_email(user.email):raise ValueError('Нельзя изменить владельца')
    if approve and rank not in RANKS:raise ValueError('Неизвестное звание')
    conditions=[PlayerIdentityRecord.user_id==user_id,PlayerIdentityRecord.status=='pending',
                PlayerIdentityRecord.nickname==row.nickname,PlayerIdentityRecord.server==row.server]
    if expected_version is not None:
        if row.nickname!=expected_nick or row.server!=expected_server:
            raise StaleClaim('Заявка изменилась или уже обработана')
        conditions.append(exists(select(IdentityClaimVersionRecord.user_id).where(
            IdentityClaimVersionRecord.user_id==user_id,IdentityClaimVersionRecord.token==expected_version,
            IdentityClaimVersionRecord.nickname==expected_nick,IdentityClaimVersionRecord.server==expected_server)))
    verification_key=row.server+':'+row.nickname.casefold() if approve else None
    try:
        result=session.execute(update(PlayerIdentityRecord).where(*conditions).values(
            status='verified' if approve else 'rejected',verification_key=verification_key)
            .execution_options(synchronize_session=False))
        if result.rowcount!=1:
            session.rollback()
            raise StaleClaim('Заявка изменилась или уже обработана')
        if approve:user.role=rank
        # Browser decisions invalidate any pending bot token, too.
        session.execute(delete(IdentityClaimVersionRecord).where(IdentityClaimVersionRecord.user_id==user_id))
        session.commit()
    except IntegrityError as e:
        session.rollback();raise ValueError('Ник уже подтверждён другим аккаунтом на этом сервере') from e
    session.expire_all()
    return identity(session,user_id)
