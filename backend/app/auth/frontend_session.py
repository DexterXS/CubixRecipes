"""One-use, browser-bound OAuth exchange across the two public app hosts.

Only the random exchange ticket appears in the redirect; the signed OAuth
state stays in an HttpOnly first-party cookie. Persistent storage makes
consumption atomic across processes and normal deployments.
"""
from __future__ import annotations

import hashlib
import hmac
import re
import secrets
from time import time

from app.auth.database import FrontendLoginRecord

LEGACY_PREFIX = 'front-v1:'
PREFIX = 'front-v2:'
RECOVERY_PREFIX = 'front-recover-v2:'
COOKIE = 'cubix_front_oauth'
STATE_TTL = 600
TICKET_TTL = 120
COOKIE_PATH = '/api/auth'
PROXY_HEADER = 'x-cubix-frontend-origin'


def new_state_payload(*, recovery: bool = False) -> tuple[str, str]:
    prefix = RECOVERY_PREFIX if recovery else PREFIX
    binding = secrets.token_urlsafe(32)
    payload = f'{prefix}{int(time())}:{secrets.token_urlsafe(32)}:{digest(binding)}'
    return payload, binding


def is_front_state(state: str | None) -> bool:
    return bool(state and state.startswith((LEGACY_PREFIX, PREFIX, RECOVERY_PREFIX)))


def is_recovery_state(state: str | None) -> bool:
    return bool(state and state.startswith(RECOVERY_PREFIX))


def fresh_state(signed: str | None) -> bool:
    try:
        fields = signed.rsplit('.', 1)[0].split(':')
        prefix, issued, nonce = fields[:3]
        if not (0 <= int(time())-int(issued) <= STATE_TTL and re.fullmatch(r'[A-Za-z0-9_-]{43}', nonce)):
            return False
        if prefix == LEGACY_PREFIX[:-1]:
            # Accept only in-flight, short-lived pre-deployment starts.
            return len(fields) == 3
        return (prefix in (PREFIX[:-1], RECOVERY_PREFIX[:-1]) and len(fields) == 4
                and bool(re.fullmatch(r'[0-9a-f]{64}', fields[3])))
    except (AttributeError, ValueError, TypeError):
        return False


def browser_state(cookie: str | None) -> str | None:
    """Query-state and ticket are public navigation values, not the cookie secret.

    The signed state commits to an independent nonce that never appears in URLs.
    Old v1 starts can finish during their existing ten-minute validity.
    """
    if not cookie:
        return None
    if cookie.startswith(LEGACY_PREFIX):
        return cookie if fresh_state(cookie) else None
    state, sep, binding = cookie.partition('~')
    if not sep or not fresh_state(state) or not re.fullmatch(r'[A-Za-z0-9_-]{43}', binding):
        return None
    expected = state.rsplit('.', 1)[0].rsplit(':', 1)[1]
    return state if hmac.compare_digest(expected, digest(binding)) else None


def digest(value: str) -> str:
    return hashlib.sha256(value.encode('utf-8')).hexdigest()


def begin(factory, state: str) -> None:
    now = int(time())
    with factory() as db:
        db.query(FrontendLoginRecord).filter(FrontendLoginRecord.state_expires < now).delete(synchronize_session=False)
        db.add(FrontendLoginRecord(state_hash=digest(state), state_expires=now+STATE_TTL))
        db.commit()


def issue(factory, state: str, user_id: int) -> str | None:
    now = int(time())
    ticket = secrets.token_urlsafe(32)
    with factory() as db:
        count = db.query(FrontendLoginRecord).filter(
            FrontendLoginRecord.state_hash == digest(state),
            FrontendLoginRecord.state_expires >= now,
            FrontendLoginRecord.ticket_hash.is_(None),
            FrontendLoginRecord.consumed.is_(False),
        ).update({'ticket_hash': digest(ticket), 'user_id': user_id, 'ticket_expires': now+TICKET_TTL}, synchronize_session=False)
        db.commit()
        return ticket if count == 1 else None


def consume(factory, state: str, ticket: str) -> int | None:
    if not re.fullmatch(r'[A-Za-z0-9_-]{43}', ticket or ''):
        return None
    now = int(time())
    with factory() as db:
        row = db.query(FrontendLoginRecord).filter(
            FrontendLoginRecord.state_hash == digest(state),
            FrontendLoginRecord.ticket_hash == digest(ticket),
            FrontendLoginRecord.state_expires >= now,
            FrontendLoginRecord.ticket_expires >= now,
            FrontendLoginRecord.consumed.is_(False),
        ).one_or_none()
        if row is None or row.user_id is None:
            return None
        user_id = row.user_id
        count = db.query(FrontendLoginRecord).filter(
            FrontendLoginRecord.state_hash == digest(state),
            FrontendLoginRecord.ticket_hash == digest(ticket),
            FrontendLoginRecord.state_expires >= now,
            FrontendLoginRecord.ticket_expires >= now,
            FrontendLoginRecord.consumed.is_(False),
        ).update({'consumed': True}, synchronize_session=False)
        db.commit()
        return user_id if count == 1 else None
