from sqlalchemy import text
from sqlalchemy.pool import NullPool

from app.auth.database import build_database_engine, build_session_factory


def test_postgres_sessions_close_connections_on_return():
    engine = build_database_engine('postgresql://example@example.invalid/recipes')
    try:
        assert isinstance(engine.pool, NullPool)
    finally:
        engine.dispose()


def test_sqlite_in_memory_database_survives_between_sessions():
    factory = build_session_factory('sqlite:///:memory:')
    with factory() as session:
        session.execute(text('CREATE TABLE session_check (value INTEGER)'))
        session.execute(text('INSERT INTO session_check VALUES (1)'))
        session.commit()

    with factory() as session:
        assert session.execute(text('SELECT value FROM session_check')).scalar_one() == 1
