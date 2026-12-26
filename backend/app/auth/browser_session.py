"""Main-site opaque host-only browser sessions, durable across redeploys.

Only a SHA-256 digest is persisted. Lookup and revocation always use the
shared auth database; neither process memory nor the OAuth signing key is
an authorization source. The raw token never enters a URL or JSON payload.
"""
from __future__ import annotations

import hashlib
import re
import secrets
from time import time

from app.auth.database import BrowserSessionRecord, UserRecord

COOKIE = '__Host-cubix_session'
MAX_AGE = 14 * 24 * 60 * 60
RENEW_BELOW = MAX_AGE // 2


def _hash(token: str) -> str | None:
    if not re.fullmatch(r'[A-Za-z0-9_-]{43}', token or ''):
        return None
    return hashlib.sha256(token.encode('ascii')).hexdigest()


def issue(factory, user_id: int, previous: str | None = None) -> str:
    token = secrets.token_urlsafe(32)
    now = int(time())
    with factory() as db:
        db.query(BrowserSessionRecord).filter(BrowserSessionRecord.expires <= now).delete(synchronize_session=False)
        previous_hash = _hash(previous or '')
        if previous_hash:
            db.query(BrowserSessionRecord).filter(BrowserSessionRecord.token_hash == previous_hash).delete(synchronize_session=False)
        db.add(BrowserSessionRecord(token_hash=_hash(token), user_id=user_id, expires=now+MAX_AGE))
        db.commit()
    return token


def lookup(factory, token: str, *, renew: bool = False, project=None):
    """Returns a detached UserRecord, reason and whether to renew the cookie."""
    hashed = _hash(token)
    if not hashed:
        return None, 'invalid_session', False
    now = int(time())
    with factory() as db:
        row = db.query(BrowserSessionRecord, UserRecord).outerjoin(UserRecord, UserRecord.id == BrowserSessionRecord.user_id).filter(
            BrowserSessionRecord.token_hash == hashed).one_or_none()
        if row is None:
            return None, 'invalid_session', False
        record, user = row
        if record.expires <= now:
            return None, 'expired_session', False
        if user is None:
            return None, 'missing_identity', False
        if renew and record.expires - now < RENEW_BELOW:
            updated = db.query(BrowserSessionRecord).filter(
                BrowserSessionRecord.token_hash == hashed,
                BrowserSessionRecord.expires > now,
                BrowserSessionRecord.expires < now + RENEW_BELOW,
            ).update({'expires': now+MAX_AGE}, synchronize_session=False)
            db.commit()
            if not updated:
                # A concurrent request may have renewed the same token; only
                # a missing/expired row indicates a real denial.
                current = db.get(BrowserSessionRecord, hashed, populate_existing=True)
                if current is None or current.expires <= now:
                    return None, 'invalid_session', False
            return (project(user,db) if project else user), 'active', True
        return (project(user,db) if project else user), 'active', False


def revoke(factory, token: str) -> None:
    hashed = _hash(token)
    if hashed:
        with factory() as db:
            db.query(BrowserSessionRecord).filter(BrowserSessionRecord.token_hash == hashed).delete(synchronize_session=False)
            db.commit()


def set_cookie(response, token: str) -> None:
    response.set_cookie(COOKIE, token, max_age=MAX_AGE, path='/', secure=True,
                        httponly=True, samesite='lax')


def clear_cookie(response) -> None:
    response.delete_cookie(COOKIE, path='/', secure=True, httponly=True, samesite='lax')
