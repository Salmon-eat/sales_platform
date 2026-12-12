"""Saying "busy, try again" at once instead of queueing work the server cannot finish.

On 2026-12-12 a scraper sent thousands of distinct list searches; each waited for a database connection,
the waits piled up, and the whole site stopped answering. A short, honest 503 for the excess keeps the
rest of the site (sign-in, posting, health checks) working while the burst lasts.
"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse

BUSY_HEADERS = {"Retry-After": "5", "Cache-Control": "no-store"}


class Gate:
    """At most `limit` pieces of one kind of heavy work at a time in this process; the next one is
    refused, not queued. No lock: asyncio runs one coroutine at a time and the check and the count
    happen with no await between them."""

    def __init__(self, limit: int) -> None:
        self.limit = limit
        self.running = 0

    @asynccontextmanager
    async def enter(self) -> AsyncIterator[None]:
        if self.running >= self.limit:
            raise HTTPException(503, "busy", headers=BUSY_HEADERS)
        self.running += 1
        try:
            yield
        finally:
            self.running -= 1


async def pool_exhausted(_request: Request, _exc: Exception) -> JSONResponse:
    """No database connection came free in time: the server is overloaded, not broken."""
    return JSONResponse({"detail": "busy"}, status_code=503, headers=BUSY_HEADERS)
