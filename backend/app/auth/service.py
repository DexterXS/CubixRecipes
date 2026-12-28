from __future__ import annotations

import logging
import os
from threading import Lock
from time import monotonic, sleep
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Callable

from app.auth.database import UserRecord, PlayerIdentityRecord, AccountAccessRecord, build_session_factory, utc_now
from app.auth.permissions import ROOT_ADMIN_EMAIL, is_root_admin_email, normalize_email, normalize_role

DATABASE_ENV_KEYS = (
    'DATABASE_URL',
    'DATABASE_PRIVATE_URL',
    'DATABASE_PUBLIC_URL',
    'POSTGRES_URL',
    'POSTGRES_DATABASE_URL',
)
PG_ENV_KEYS = ('PGHOST', 'PGPORT', 'PGUSER', 'PGPASSWORD', 'PGDATABASE')


@dataclass(frozen=True)
class PublicUser:
    id: int
    email: str
    name: str | None
    avatar_url: str | None
    role: str
    is_root_admin: bool
    created_at: datetime | None = None
    last_login_at: datetime | None = None

    permissions: list[str] | None = None
    identity: dict[str, Any] | None = None
    access_mode: str | None = None

    def as_dict(self) -> dict[str, Any]:
        return {
            'id': self.id,
            'email': self.email,
            'name': self.name,
            'avatar_url': self.avatar_url,
            'role': self.role,
            'permissions': self.permissions,
            'identity': self.identity,
            'access_mode': self.access_mode,
            'is_root_admin': self.is_root_admin,
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'last_login_at': self.last_login_at.isoformat() if self.last_login_at else None,
        }


class AuthService:
    def __init__(self, database_url: str | None = None, root_admin_email: str = ROOT_ADMIN_EMAIL):
        self.database_url, self.database_env_key = self._resolve_database_url(database_url)
        self.root_admin_email = normalize_email(root_admin_email)
        self._session_factory: Callable[[], Any] | None = None
        self.configuration_error: str | None = None
        self._connection_lock = Lock()
        self._retry_after = 0.0
        if not self.database_url:
            self.configuration_error = f'One of {", ".join(DATABASE_ENV_KEYS)} is required for authentication'
        elif self.database_url.startswith('${{'):
            self.configuration_error = f'{self.database_env_key} is not resolved by the platform'
        else:
            self.ensure_connected()

    def ensure_connected(self, *, wait_for_retry: bool = False) -> None:
        # Called from synchronous workers, never on the event loop.
        if self._session_factory is not None or self.configuration_error:
            return
        if wait_for_retry:
            # A valid MCP request can arrive just after the startup attempt
            # failed. Wait out that existing cooldown once, outside the lock,
            # instead of requiring a second request to recover.
            delay = min(5.0, max(0.0, self._retry_after - monotonic()))
            if delay:
                sleep(delay)
        with self._connection_lock:
            if self._session_factory is not None or self.configuration_error or monotonic() < self._retry_after:
                return
            try:
                self._session_factory = build_session_factory(self.database_url)
                self._retry_after = 0.0
                logging.getLogger(__name__).info("Auth database connected")
            except Exception as exc:
                logging.getLogger(__name__).warning("Auth database unavailable (%s)", type(exc).__name__)
                self._retry_after = monotonic() + 5

    def _resolve_database_url(self, database_url: str | None) -> tuple[str, str | None]:
        explicit = (database_url or '').strip()
        if explicit:
            return explicit, 'explicit'
        for key in DATABASE_ENV_KEYS:
            value = os.environ.get(key, '').strip()
            if value:
                return value, key
        pg_values = {key: os.environ.get(key, '').strip() for key in PG_ENV_KEYS}
        if all(pg_values.values()):
            return (
                f"postgresql+psycopg://{pg_values['PGUSER']}:{pg_values['PGPASSWORD']}"
                f"@{pg_values['PGHOST']}:{pg_values['PGPORT']}/{pg_values['PGDATABASE']}",
                'PG*',
            )
        return '', None

    @property
    def is_configured(self) -> bool:
        return self._session_factory is not None and self.configuration_error is None

    def public_config(self) -> dict[str, Any]:
        return {
            'auth_configured': self.is_configured,
            'auth_retryable': self._session_factory is None and not self.configuration_error,
            'root_admin_email': self.root_admin_email,
            'configuration_error': self.configuration_error,
            'database_env_key': self.database_env_key,
            'database_env_present': bool(self.database_url),
            'pg_env_present': all(os.environ.get(key, '').strip() for key in PG_ENV_KEYS),
        }

    def _require_session_factory(self):
        # Service transports (Telegram, MCP, admission authority) don't use
        # browser middleware. Every real auth DB consumer must be able to
        # recover a failed cold-start initialization on its next request.
        # The existing lock and cooldown prevent concurrent startup retries.
        if self._session_factory is None and not self.configuration_error:
            self.ensure_connected()
        if self.configuration_error or self._session_factory is None:
            raise RuntimeError(self.configuration_error or 'Authentication database temporarily unavailable')
        return self._session_factory

    def _to_public_user(self, record: UserRecord, session=None) -> PublicUser:
        email = normalize_email(record.email)
        from app.auth.role_policy import identity, policy
        from app.auth.ranks import ALL, effective_permissions
        rank=normalize_role(record.role,email)
        ident=identity(session,record.id) if session is not None else None
        grants=sorted(ALL) if is_root_admin_email(email) else (sorted(effective_permissions(rank,policy(session)['roles'][rank])) if session is not None else None)
        if ident and ident['status'] not in ('legacy','verified') and not is_root_admin_email(email): grants=[]
        access_mode=None
        if session is not None and not is_root_admin_email(email):
            access=session.get(AccountAccessRecord,record.id)
            if access is not None:
                from app.auth.hybrid_access import record_mode
                access_mode=record_mode(access)
        return PublicUser(
            id=record.id,
            email=email,
            name=record.name,
            avatar_url=record.avatar_url,
            role=normalize_role(record.role, email),
            is_root_admin=is_root_admin_email(email),
            created_at=record.created_at,
            last_login_at=record.last_login_at,
            permissions=grants, identity=ident, access_mode=access_mode,
        )

    def begin_frontend_login(self, state: str) -> None:
        from app.auth.frontend_session import begin
        begin(self._require_session_factory(), state)

    def issue_frontend_login(self, state: str, user_id: int) -> str | None:
        from app.auth.frontend_session import issue
        return issue(self._require_session_factory(), state, user_id)

    def consume_frontend_login(self, state: str, ticket: str) -> int | None:
        from app.auth.frontend_session import consume
        return consume(self._require_session_factory(), state, ticket)

    def issue_browser_session(self, user_id: int, previous: str | None = None) -> str:
        from app.auth.browser_session import issue
        return issue(self._require_session_factory(), user_id, previous)

    def get_browser_user(self, token: str, *, renew: bool = False):
        from app.auth.browser_session import lookup
        return lookup(self._require_session_factory(),token,renew=renew,project=self._to_public_user)

    def revoke_browser_session(self, token: str) -> None:
        from app.auth.browser_session import revoke
        revoke(self._require_session_factory(), token)

    def get_user(self, user_id: int) -> PublicUser | None:
        session_factory = self._require_session_factory()
        with session_factory() as session:
            record = session.get(UserRecord, user_id)
            if record is None:
                return None
            if is_root_admin_email(record.email) and record.role != 'admin':
                record.role = 'admin'
                session.commit()
            return self._to_public_user(record,session)

    def upsert_google_user(self, profile: dict[str, Any]) -> PublicUser:
        session_factory = self._require_session_factory()
        google_sub = str(profile.get('sub') or '').strip()
        email = normalize_email(str(profile.get('email') or ''))
        if not google_sub or not email:
            raise ValueError('Google profile does not include sub/email')
        now = utc_now()
        with session_factory() as session:
            record = session.query(UserRecord).filter(UserRecord.google_sub == google_sub).with_for_update().one_or_none()
            if record is None:
                record = session.query(UserRecord).filter(UserRecord.email == email).with_for_update().one_or_none()
                if record is not None:
                    # An address may be recycled by a Workspace administrator.
                    # Never inherit an established account's roles, nickname,
                    # sessions or staff bindings via a different Google sub.
                    if str(record.google_sub or '').strip() or profile.get('email_verified') is not True:
                        raise ValueError('Different Google account for registered email')
            elif record.email!=email:
                occupied=session.query(UserRecord).filter(UserRecord.email==email,UserRecord.id!=record.id).one_or_none()
                if occupied is not None:raise ValueError('Registered email belongs to another account')
            new_account=record is None
            if record is None:
                record = UserRecord(google_sub=google_sub, email=email, role=normalize_role('default', email), created_at=now)
                session.add(record)
            record.google_sub = google_sub
            record.email = email
            record.name = profile.get('name') or profile.get('given_name') or email
            record.avatar_url = profile.get('picture')
            record.last_login_at = now
            record.role = normalize_role(record.role, email)
            if new_account and not is_root_admin_email(email):
                session.flush();session.add(PlayerIdentityRecord(user_id=record.id,status='pending'))
            session.commit()
            session.refresh(record)
            return self._to_public_user(record,session)

    def list_users(self) -> list[PublicUser]:
        session_factory = self._require_session_factory()
        with session_factory() as session:
            records = session.query(UserRecord).order_by(UserRecord.email.asc()).all()
            return [self._to_public_user(record,session) for record in records]

    def verified_staff_identities(self) -> list[dict[str, str]]:
        """Minimal internal conflict evidence; not exposed via account APIs."""
        with self._require_session_factory()() as session:
            rows = session.query(UserRecord.email, PlayerIdentityRecord.nickname, PlayerIdentityRecord.server).join(
                PlayerIdentityRecord, PlayerIdentityRecord.user_id == UserRecord.id
            ).filter(PlayerIdentityRecord.status == 'verified').all()
            return [{'email': normalize_email(e), 'nickname': n, 'server': server} for e, n, server in rows if n and server]

    def set_user_role(self, user_id: int, role: str) -> PublicUser:
        session_factory = self._require_session_factory()
        with session_factory() as session:
            record = session.get(UserRecord, user_id)
            if record is None:
                raise KeyError('User not found')
            if is_root_admin_email(record.email):
                raise ValueError('Root admin role cannot be changed')
            record.role = normalize_role(role, record.email)
            session.commit()
            session.refresh(record)
            return self._to_public_user(record,session)
