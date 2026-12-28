from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

try:
    from sqlalchemy import Boolean, DateTime, Integer, String, Text, UniqueConstraint, create_engine
    from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker
    from sqlalchemy.pool import NullPool
except Exception:  # pragma: no cover - lets local tools import the app before deps are installed.
    Boolean = DateTime = Integer = String = Text = UniqueConstraint = create_engine = None  # type: ignore[assignment]
    DeclarativeBase = object  # type: ignore[assignment,misc]
    Mapped = Any  # type: ignore[assignment]
    Session = Any  # type: ignore[assignment]
    mapped_column = sessionmaker = NullPool = None  # type: ignore[assignment]


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def normalize_database_url(database_url: str) -> str:
    value = database_url.strip()
    if value.startswith('postgres://'):
        return f'postgresql+psycopg://{value[len("postgres://"):]}'
    if value.startswith('postgresql://') and '+psycopg' not in value:
        return f'postgresql+psycopg://{value[len("postgresql://"):]}'
    return value


if create_engine is not None:
    class Base(DeclarativeBase):  # type: ignore[misc,no-redef]
        pass


    class UserRecord(Base):  # type: ignore[misc,valid-type]
        __tablename__ = 'users'
        __table_args__ = (
            UniqueConstraint('google_sub', name='uq_users_google_sub'),
            UniqueConstraint('email', name='uq_users_email'),
        )

        id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)  # type: ignore[misc,operator]
        google_sub: Mapped[str] = mapped_column(String(255), nullable=False, index=True)  # type: ignore[misc,operator]
        email: Mapped[str] = mapped_column(String(320), nullable=False, index=True)  # type: ignore[misc,operator]
        name: Mapped[str | None] = mapped_column(String(255), nullable=True)  # type: ignore[misc,operator]
        avatar_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)  # type: ignore[misc,operator]
        role: Mapped[str] = mapped_column(String(32), nullable=False, default='default')  # type: ignore[misc,operator]
        created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)  # type: ignore[misc,operator]
        last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)  # type: ignore[misc,operator]


    class NickConnectionRecord(Base):
        # Global integration, distinct from server-scoped game tables.
        __tablename__ = 'nick_sync_connection'
        id: Mapped[int] = mapped_column(Integer, primary_key=True)
        enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
        sealed: Mapped[str | None] = mapped_column(Text, nullable=True)

    class AdmissionModeRecord(Base):
        # Authoritative admission mode in the independent auth database,
        # not in the file cache that can be lost/recreated on another volume.
        __tablename__ = 'auth_admission_mode'
        id: Mapped[int] = mapped_column(Integer, primary_key=True)
        mode: Mapped[str] = mapped_column(String(32), nullable=False)

    class RankPolicyRecord(Base):
        __tablename__ = 'auth_rank_policy'
        id: Mapped[int] = mapped_column(Integer, primary_key=True)
        revision: Mapped[int] = mapped_column(Integer, nullable=False)
        body: Mapped[str] = mapped_column(Text, nullable=False)

    class AccountAccessRecord(Base):  # type: ignore[misc,valid-type]
        __tablename__ = 'auth_account_access'
        user_id: Mapped[int] = mapped_column(Integer, primary_key=True)
        revision: Mapped[int] = mapped_column(Integer, nullable=False)
        body: Mapped[str] = mapped_column(Text, nullable=False)

    class AccountAccessAuditRecord(Base):  # type: ignore[misc,valid-type]
        __tablename__ = 'auth_account_access_audit'
        id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
        user_id: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
        revision: Mapped[int] = mapped_column(Integer, nullable=False)
        actor: Mapped[str] = mapped_column(String(320), nullable=False)
        at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
        before: Mapped[str] = mapped_column(Text, nullable=False)
        after: Mapped[str] = mapped_column(Text, nullable=False)

    class PlayerIdentityRecord(Base):
        __tablename__ = 'auth_player_identity'
        user_id: Mapped[int] = mapped_column(Integer, primary_key=True)
        status: Mapped[str] = mapped_column(String(20), nullable=False)
        nickname: Mapped[str | None] = mapped_column(String(32), nullable=True)
        server: Mapped[str | None] = mapped_column(String(64), nullable=True)
        verification_key: Mapped[str | None] = mapped_column(String(128), nullable=True, unique=True)

    class IdentityClaimVersionRecord(Base):
        # Additive table: existing pending/verified identity rows remain untouched.
        # Every claim submission, including the same nickname/server, gets a fresh token.
        __tablename__ = 'auth_identity_claim_version'
        user_id: Mapped[int] = mapped_column(Integer, primary_key=True)
        token: Mapped[str] = mapped_column(String(24), nullable=False, unique=True)
        nickname: Mapped[str] = mapped_column(String(32), nullable=False)
        server: Mapped[str] = mapped_column(String(64), nullable=False)


    class FrontendLoginRecord(Base):
        __tablename__ = 'auth_frontend_login'
        state_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
        state_expires: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
        ticket_hash: Mapped[str | None] = mapped_column(String(64), nullable=True, unique=True)
        ticket_expires: Mapped[int | None] = mapped_column(Integer, nullable=True)
        user_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
        consumed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


    class BrowserSessionRecord(Base):
        __tablename__ = 'auth_browser_session'
        token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
        user_id: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
        expires: Mapped[int] = mapped_column(Integer, nullable=False, index=True)


    class CustomItemRecord(Base):  # type: ignore[misc,valid-type]
        __tablename__ = 'custom_items'
        __table_args__ = (
            UniqueConstraint('owner_email', 'item_raw', name='uq_custom_items_owner_raw'),
        )

        id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)  # type: ignore[misc,operator]
        owner_email: Mapped[str | None] = mapped_column(String(320), nullable=True, index=True)  # type: ignore[misc,operator]
        created_by_email: Mapped[str] = mapped_column(String(320), nullable=False, index=True)  # type: ignore[misc,operator]
        source_raw: Mapped[str] = mapped_column(String(1024), nullable=False)  # type: ignore[misc,operator]
        item_raw: Mapped[str] = mapped_column(String(1024), nullable=False, index=True)  # type: ignore[misc,operator]
        display_name: Mapped[str] = mapped_column(String(255), nullable=False)  # type: ignore[misc,operator]
        nbt_raw: Mapped[str | None] = mapped_column(Text, nullable=True)  # type: ignore[misc,operator]
        is_global: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)  # type: ignore[misc,operator]
        created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)  # type: ignore[misc,operator]
        updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)  # type: ignore[misc,operator]
else:
    class Base:  # type: ignore[no-redef]
        metadata = None


    class UserRecord:  # type: ignore[no-redef]
        pass


    class NickConnectionRecord: pass
    class RankPolicyRecord: pass
    class AdmissionModeRecord: pass
    class AccountAccessRecord: pass
    class AccountAccessAuditRecord: pass
    class PlayerIdentityRecord: pass
    class IdentityClaimVersionRecord: pass

    class FrontendLoginRecord:  # type: ignore[no-redef]
        pass


    class BrowserSessionRecord:  # type: ignore[no-redef]
        pass


    class CustomItemRecord:  # type: ignore[no-redef]
        pass


def build_database_engine(database_url: str):
    if create_engine is None:
        raise RuntimeError('SQLAlchemy is not installed')
    url = normalize_database_url(database_url)
    if url.startswith(('postgresql:', 'postgresql+')):
        # Close idle PostgreSQL connections so the service can sleep on Railway.
        return create_engine(url, poolclass=NullPool, connect_args={"connect_timeout": 10})
    return create_engine(url, pool_pre_ping=True)


def build_session_factory(database_url: str):
    if create_engine is None or sessionmaker is None:
        raise RuntimeError('SQLAlchemy is not installed')
    engine = build_database_engine(database_url)
    try:
        # create_all only adds absent tables, including the registration
        # version table for existing installations; it never replaces data.
        Base.metadata.create_all(engine)
    except Exception:
        engine.dispose()
        raise
    return sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
