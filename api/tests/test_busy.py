"""Overload answers "busy" at once: the excess search and a full connection pool get 503, nothing queues."""

import httpx
import pytest
from fastapi import HTTPException
from sqlalchemy.exc import TimeoutError as PoolTimeout

from app.api.routes import listings
from app.core.busy import Gate
from app.core.db import get_session
from app.main import app


async def test_gate_refuses_past_its_limit_and_frees_the_place():
    gate = Gate(1)
    async with gate.enter():
        with pytest.raises(HTTPException) as refused:
            async with gate.enter():
                pass
        assert refused.value.status_code == 503
        assert refused.value.headers["Retry-After"]
    async with gate.enter():  # the first one left: there is room again
        assert gate.running == 1
    assert gate.running == 0


async def test_gate_frees_the_place_when_the_work_fails():
    gate = Gate(1)
    with pytest.raises(RuntimeError):
        async with gate.enter():
            raise RuntimeError("search failed")
    assert gate.running == 0


async def test_a_search_past_the_limit_is_answered_busy(monkeypatch):
    monkeypatch.setattr(listings.SEARCHES, "running", listings.SEARCHES.limit)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as client:
        response = await client.get("/v1/listings", params={"section": "empleo"})
    assert response.status_code == 503
    assert response.headers["Retry-After"]
    assert response.headers["Cache-Control"] == "no-store"


async def test_a_full_connection_pool_is_answered_busy():
    async def no_connection():
        raise PoolTimeout("QueuePool limit reached")

    app.dependency_overrides[get_session] = no_connection
    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as client:
            response = await client.get("/v1/listings", params={"section": "empleo"})
    finally:
        app.dependency_overrides.pop(get_session, None)
    assert response.status_code == 503
    assert response.json() == {"detail": "busy"}
