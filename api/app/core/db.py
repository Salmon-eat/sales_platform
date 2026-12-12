from collections.abc import AsyncIterator

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import settings

engine = create_async_engine(
    settings.database_url,
    pool_pre_ping=True,
    pool_size=settings.db_pool_size,
    max_overflow=settings.db_max_overflow,
    pool_timeout=settings.db_pool_timeout,
)
SessionLocal = async_sessionmaker(engine, expire_on_commit=False)

# The staff journal is written while the request still holds its own connection (the handler's
# session closes only after the answer is sent). A pool of its own means a busy main pool can never
# leave the journal waiting for a connection that the waiting requests themselves hold.
audit_engine = create_async_engine(settings.database_url, pool_pre_ping=True, pool_size=2, max_overflow=4)
AuditSessionLocal = async_sessionmaker(audit_engine, expire_on_commit=False)


async def get_session() -> AsyncIterator[AsyncSession]:
    async with SessionLocal() as session:
        yield session
