import logging
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.exc import TimeoutError as PoolTimeout

from app.api.router import api_router
from app.core import busy, ratelimit
from app.core.config import settings
from app.core.db import audit_engine, engine
from app.core.redis import redis
from app.services import audit

API_PREFIX = "/v1"

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
action_log = logging.getLogger("bazarcito.actions")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    yield
    await redis.aclose()
    await engine.dispose()
    await audit_engine.dispose()


CallNext = Callable[[Request], Awaitable[Response]]


async def log_admin_actions(request: Request, call_next: CallNext) -> Response:
    """Every change in /admin goes to the server log, and, when a signed-in staff member made it, to
    the action journal in the database (app.services.audit), together with opening candidates' data."""
    admin = request.url.path.startswith(f"{API_PREFIX}/admin")
    # read before the handler (Starlette keeps it for the handler); only field names are kept
    body = await audit.readable_body(request) if admin else b""
    response = await call_next(request)
    if not admin:
        return response
    if request.method != "GET":
        action_log.info(
            "user_id=%s %s %s -> %s",
            getattr(request.state, "user_id", None),
            request.method,
            request.url.path,
            response.status_code,
        )
    # tests point the journal at their own session; the app opens a fresh one per entry
    sessions = getattr(request.app.state, "audit_sessions", None)
    written = await audit.journal(request, response.status_code, body, sessions)
    if not written and request.method == "GET" and response.status_code < 400:
        # a candidate's data is not shown unless the look is on record; a change cannot be taken
        # back here, so for those the loud server log is what is left
        return JSONResponse({"detail": "audit_unavailable"}, status_code=503)
    return response


NO_STORE = (f"{API_PREFIX}/admin", f"{API_PREFIX}/auth", f"{API_PREFIX}/chat", f"{API_PREFIX}/internal")


async def protect(request: Request, call_next: CallNext) -> Response:
    """Per-IP limits before any work is done; private answers are never cached on the way."""
    path = request.url.path
    ip = ratelimit.client_ip(request)
    outside = ip is not None and not ratelimit.is_internal(ip)
    if outside and await ratelimit.is_banned(redis, ip):
        return ratelimit.banned()
    rule = ratelimit.rule_for(path, request.method) if outside else None
    if rule and await ratelimit.over_limit(redis, ip, *rule):
        ratelimit.log.warning("rate limit %s %s %s", ip, request.method, path)
        await ratelimit.strike(redis, ip, f"limit {path}")
        return ratelimit.too_many()
    response = await call_next(request)
    if path.startswith(NO_STORE):
        response.headers["Cache-Control"] = "no-store"
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    return response


def create_app() -> FastAPI:
    docs = not settings.is_production
    app = FastAPI(
        title="Citobazar API",
        version="0.1.0",
        lifespan=lifespan,
        docs_url=f"{API_PREFIX}/docs" if docs else None,
        redoc_url=None,
        openapi_url=f"{API_PREFIX}/openapi.json" if docs else None,
    )
    app.middleware("http")(log_admin_actions)
    app.middleware("http")(protect)  # added last = runs first
    app.include_router(api_router, prefix=API_PREFIX)
    app.add_exception_handler(PoolTimeout, busy.pool_exhausted)
    # Photos of ads. In production Caddy serves the same folder itself and never gets here; this mount
    # is what makes the photos work in local development, and a fallback if the file server is off.
    media = Path(settings.media_root)
    media.mkdir(parents=True, exist_ok=True)
    app.mount("/media", StaticFiles(directory=media), name="media")
    return app


app = create_app()
