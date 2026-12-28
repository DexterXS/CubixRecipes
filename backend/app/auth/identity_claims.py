"""Private, version-bound website identity review. No Telegram/provider I/O."""
from __future__ import annotations

import re
import secrets

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from app.auth.database import IdentityClaimVersionRecord, PlayerIdentityRecord, UserRecord
from app.auth.permissions import is_root_admin_email, normalize_email

TOKEN = re.compile(r"[0-9a-f]{24}")
NICK = re.compile(r"[A-Za-z0-9_]{2,32}")
SERVERS = {"hitech": "HiTech", "hitech-mobile": "HiTech-Mobile"}


class StaleClaim(RuntimeError):
    """The selected request is no longer the current pending submission."""


def claim_token(value):
    if not isinstance(value, str) or not TOKEN.fullmatch(value):
        raise ValueError("Некорректная заявка регистрации")
    return value


def rotate_version(session, user_id, nickname, server):
    row = session.get(IdentityClaimVersionRecord, user_id)
    if row is None:
        row = IdentityClaimVersionRecord(user_id=user_id)
        session.add(row)
    row.token = secrets.token_hex(12)
    row.nickname = nickname
    row.server = server
    return row


def _valid_pending(row, account):
    return (row.status == "pending" and row.server in SERVERS
            and isinstance(row.nickname, str) and NICK.fullmatch(row.nickname)
            and not is_root_admin_email(account.email))


def pending_snapshot(session):
    """Backfill versions only for current pending registrations.

    Existing identities and user roles are not changed. Row locks serialize
    with live claim/review on PostgreSQL; the token/snapshot is checked again
    atomically at decision. A conflicting first backfill may be retried.
    """
    for attempt in range(2):
        try:
            rows = session.execute(
                select(PlayerIdentityRecord, UserRecord)
                .join(UserRecord, UserRecord.id == PlayerIdentityRecord.user_id)
                .where(PlayerIdentityRecord.status == "pending")
                .order_by(PlayerIdentityRecord.user_id)
                .with_for_update(of=PlayerIdentityRecord)
            ).all()
            result = []
            for row, account in rows:
                if not _valid_pending(row, account):
                    continue
                version = session.get(IdentityClaimVersionRecord, row.user_id)
                if (version is None or version.nickname != row.nickname
                        or version.server != row.server):
                    version = rotate_version(session, row.user_id, row.nickname, row.server)
                result.append({"claim_id": version.token, "version": version.token,
                               "nick": row.nickname, "server_id": row.server,
                               "server": SERVERS[row.server], "status": "pending",
                               "user_id": row.user_id, "email": normalize_email(account.email)})
            session.commit()
            return result
        except IntegrityError:
            session.rollback()
            if attempt:
                raise
    raise RuntimeError("Не удалось прочитать текущие заявки")


def pending_by_token(session, token, server):
    claim_token(token)
    if server not in SERVERS:
        raise ValueError("Укажите точный сервер")
    row = session.execute(
        select(PlayerIdentityRecord, IdentityClaimVersionRecord, UserRecord)
        .join(IdentityClaimVersionRecord, IdentityClaimVersionRecord.user_id == PlayerIdentityRecord.user_id)
        .join(UserRecord, UserRecord.id == PlayerIdentityRecord.user_id)
        .where(IdentityClaimVersionRecord.token == token)
        .with_for_update(of=PlayerIdentityRecord)
    ).one_or_none()
    if row is None:
        raise StaleClaim("Заявка изменилась или уже обработана")
    identity, version, account = row
    if (not _valid_pending(identity, account) or identity.server != server
            or version.nickname != identity.nickname or version.server != identity.server):
        raise StaleClaim("Заявка изменилась или уже обработана")
    return identity, version, account
