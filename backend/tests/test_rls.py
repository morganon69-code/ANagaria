"""Direct access to the database is closed (Postgres only). Needs TEST_POSTGRES_URL with a role that may create roles."""
import os
import uuid

import pytest
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.exc import ProgrammingError
from sqlalchemy.orm import Session

from app import seed
from app.db import CLIENT_ROLES, Base, User, create_tables, lock_down

URL = os.environ.get("TEST_POSTGRES_URL", "")
pytestmark = pytest.mark.skipif(not URL, reason="TEST_POSTGRES_URL is not set")


@pytest.fixture
def pg():
    """An engine whose schema starts as Supabase's `public` does: whatever is created there is granted to the client roles."""
    url, schema = "postgresql+psycopg://" + URL.split("://", 1)[1], f"rls_{uuid.uuid4().hex[:12]}"
    admin = create_engine(url)
    clients = ", ".join(CLIENT_ROLES)
    made = []
    with admin.begin() as c:
        for role in CLIENT_ROLES:
            if not c.scalar(text("SELECT 1 FROM pg_roles WHERE rolname = :r"), {"r": role}):
                c.execute(text(f"CREATE ROLE {role} NOLOGIN"))
                made.append(role)
        c.execute(text(f"CREATE SCHEMA {schema}"))
        c.execute(text(f"GRANT USAGE ON SCHEMA {schema} TO {clients}"))
        for kind in ("TABLES", "SEQUENCES"):
            c.execute(text(f"ALTER DEFAULT PRIVILEGES IN SCHEMA {schema} GRANT ALL ON {kind} TO {clients}"))
    engine = create_engine(url, connect_args={"options": f"-csearch_path={schema}"})
    yield engine
    engine.dispose()
    with admin.begin() as c:
        c.execute(text(f"DROP SCHEMA {schema} CASCADE"))
        for role in made:
            c.execute(text(f"DROP ROLE {role}"))
    admin.dispose()


def open_tables(engine) -> set[str]:
    with engine.connect() as c:
        return set(c.scalars(text("SELECT relname FROM pg_class WHERE relnamespace = current_schema()::regnamespace "
                                  "AND relkind = 'r' AND NOT relrowsecurity")))


def refused(engine, role: str, sql: str) -> bool:
    with engine.connect() as c:
        c.execute(text(f"SET ROLE {role}"))
        try:
            c.execute(text(sql))
        except ProgrammingError as e:
            return e.orig.sqlstate == "42501"  # insufficient_privilege
        finally:
            c.rollback()
            c.execute(text("RESET ROLE"))
    return False


def test_without_the_lock_tables_are_open(pg):
    """The danger is real in this setup, so the tests below prove something."""
    Base.metadata.create_all(pg)
    assert open_tables(pg) == set(Base.metadata.tables)
    assert not refused(pg, "anon", "SELECT password_hash FROM users")


@pytest.mark.parametrize("role", CLIENT_ROLES)
def test_clients_reach_no_table(pg, role):
    create_tables(pg)
    assert open_tables(pg) == set()
    for table in inspect(pg).get_table_names():
        for sql in (f"SELECT 1 FROM {table}", f"DELETE FROM {table}", f"INSERT INTO {table} DEFAULT VALUES", f"TRUNCATE {table} CASCADE"):
            assert refused(pg, role, sql), sql
    assert refused(pg, role, "SELECT nextval('users_id_seq')")


def test_rls_holds_even_if_a_grant_comes_back(pg):
    create_tables(pg)
    with Session(pg) as db:
        db.add(User(email="a@example.com", name="א", password_hash="x"))
        db.commit()
    with pg.connect() as c:
        c.execute(text("GRANT ALL ON users TO anon"))
        c.execute(text("SET ROLE anon"))
        assert c.scalar(text("SELECT count(*) FROM users")) == 0
        c.rollback()


def test_existing_open_tables_are_closed_and_data_stays(pg):
    Base.metadata.create_all(pg)
    with Session(pg) as db:
        seed.run(db)
        before = db.query(User).count()
    create_tables(pg)
    create_tables(pg)  # every start of the server
    assert open_tables(pg) == set()
    with Session(pg) as db:  # the server itself still reads and writes
        seed.run(db)
        assert db.query(User).count() == before == 1


def test_a_second_start_changes_nothing(pg):
    """No ALTER or REVOKE once everything is closed, so a restart does not wait for locks."""
    from sqlalchemy import event
    create_tables(pg)
    seen = []
    event.listen(pg, "before_cursor_execute", lambda c, cur, sql, *a: seen.append(sql))
    create_tables(pg)
    assert seen and not [s for s in seen if s.startswith(("ALTER", "REVOKE", "CREATE"))]


def test_works_without_supabase_roles(pg, monkeypatch):
    monkeypatch.setattr("app.db.CLIENT_ROLES", ("no_such_role",))
    create_tables(pg)
    assert open_tables(pg) == set()


def test_refuses_to_start_when_tables_live_in_another_schema(pg):
    """create_all accepts a table anywhere on the search path, so the lock must not pass over it in silence."""
    Base.metadata.create_all(pg)
    with pg.connect() as c:
        other, home = f"rls_{uuid.uuid4().hex[:12]}", c.scalar(text("SELECT current_schema()"))
        c.execute(text(f"CREATE SCHEMA {other}"))
        c.execute(text(f"SET LOCAL search_path = {other}, {home}"))
        with pytest.raises(RuntimeError, match="users"):
            lock_down(c)
        c.rollback()
