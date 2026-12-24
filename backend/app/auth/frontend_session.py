"""One-use, browser-bound OAuth exchange across the two public app hosts.

Only the random exchange ticket appears in the redirect; the signed OAuth
state stays in an HttpOnly first-party cookie. Persistent storage makes
consumption atomic across processes and normal deployments.
"""
from __future__ import annotations

import hashlib
import re
import secrets
from time import time

from app.auth.database import FrontendLoginRecord

PREFIX = 'front-v1:'
COOKIE = 'cubix_front_oauth'
STATE_TTL = 600
TICKET_TTL = 120
COOKIE_PATH = '/api/auth'
PROXY_HEADER = 'x-cubix-frontend-origin'


def new_state_payload() -> str:
    return f'{PREFIX}{int(time())}:{secrets.token_urlsafe(32)}'


def is_front_state(state: str | None) -> bool:
    return bool(state and state.startswith(PREFIX))


def fresh_state(signed: str | None) -> bool:
    try:
        payload = signed.rsplit('.', 1)[0]
        prefix, issued, nonce = payload.split(':')
        return prefix == PREFIX[:-1] and 0 <= int(time())-int(issued) <= STATE_TTL and bool(re.fullmatch(r'[A-Za-z0-9_-]{43}', nonce))
    except (AttributeError, ValueError, TypeError):
        return False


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
