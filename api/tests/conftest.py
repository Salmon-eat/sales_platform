"""Fixtures for tests that need a real database.

They run only against a throwaway Postgres named in TEST_DATABASE_URL (CI starts one, already migrated
to head). Without it those tests are skipped, so the plain unit tests still run anywhere. The app's own
DATABASE_URL is never used here: a test must not be able to reach a live database by accident.
"""

import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from urllib.parse import urlsplit

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.db import get_session
from app.core.redis import get_redis
from app.main import app
from app.models import User, UserRole
from app.services.auth import open_session
from tests.factories import Make

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL", "")


def _test_database_url() -> str:
    if not TEST_DATABASE_URL:
        pytest.skip("needs a test database: set TEST_DATABASE_URL")
    # a second lock besides the separate variable: the name must say it is a test database
    if not urlsplit(TEST_DATABASE_URL).path.rstrip("/").endswith("_test"):
        pytest.fail("TEST_DATABASE_URL must point to a database whose name ends with _test")
    return TEST_DATABASE_URL


class MemoryRedis:
    """Just enough of Redis for request handlers: a dict that forgets after each test."""

    def __init__(self) -> None:
        self.store: dict[str, str] = {}

    async def get(self, key: str) -> str | None:
        return self.store.get(key)

    async def set(self, key: str, value: str, ex: int | None = None, nx: bool = False) -> bool | None:
        if nx and key in self.store:
            return None
        self.store[key] = value
        return True

    async def delete(self, *keys: str) -> int:
        return sum(self.store.pop(k, None) is not None for k in keys)

    async def exists(self, key: str) -> int:
        return int(key in self.store)

    async def incr(self, key: str) -> int:
        value = int(self.store.get(key, "0")) + 1
        self.store[key] = str(value)
        return value

    async def expire(self, key: str, seconds: int) -> bool:
        # a test is over long before any key would expire
        return key in self.store


@pytest.fixture
async def db() -> AsyncIterator[AsyncSession]:
    """A session inside one outer transaction that is rolled back at the end: code under test may
    commit (that only releases a savepoint), and nothing is left behind for the next test."""
    engine = create_async_engine(_test_database_url(), poolclass=NullPool)
    async with engine.connect() as conn:
        outer = await conn.begin()
        session = AsyncSession(bind=conn, expire_on_commit=False, join_transaction_mode="create_savepoint")
        try:
            yield session
        finally:
            await session.close()
            await outer.rollback()
    await engine.dispose()


@pytest.fixture
async def api(db: AsyncSession) -> AsyncIterator[httpx.AsyncClient]:
    """The app over ASGI, sharing the test's session (the action journal writes through it too).
    Requests come from 127.0.0.1, an internal address, so the per-IP limits (which use the real
    Redis) stay out of the way."""

    async def same_session() -> AsyncIterator[AsyncSession]:
        yield db

    memory = MemoryRedis()

    async def memory_redis() -> MemoryRedis:
        return memory

    @asynccontextmanager
    async def journal_session() -> AsyncIterator[AsyncSession]:
        yield db

    app.dependency_overrides[get_session] = same_session
    app.dependency_overrides[get_redis] = memory_redis
    app.state.audit_sessions = journal_session
    transport = httpx.ASGITransport(app=app, client=("127.0.0.1", 5000))
    try:
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            yield client
    finally:
        app.dependency_overrides.clear()
        del app.state.audit_sessions


class Login:
    """Makes made-up people with a live session; `headers(user)` signs a request in as them."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.count = 0

    async def user(self, role: UserRole = UserRole.USER, **fields: object) -> User:
        self.count += 1
        n = self.count
        user = User(**{"email": f"person{n}@example.test", "name": f"Person {n}", "role": role, **fields})
        self.db.add(user)
        await self.db.flush()
        return user

    async def headers(self, user: User) -> dict[str, str]:
        token, _ = await open_session(self.db, user, ip=None, user_agent="pytest")
        return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def login(db: AsyncSession) -> Login:
    return Login(db)


@pytest.fixture
def make(db: AsyncSession) -> Make:
    return Make(db)


@pytest.fixture
def letters(monkeypatch) -> list[tuple[str, str, str]]:
    """Every letter that would go out, as (to, subject, plain text); the mail service always takes it."""
    from app.services import mail

    sent: list[tuple[str, str, str]] = []

    async def fake_send(to, letter, sender="noreply", key=None):
        sent.append((to, letter.subject, letter.text))
        return None

    monkeypatch.setattr(mail, "try_send", fake_send)
    return sent
