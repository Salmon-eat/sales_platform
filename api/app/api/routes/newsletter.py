"""The links in newsletter letters: confirm the subscription, or leave it. No sign-in needed: the token
in the link is signed (app.services.marketing). Both are POST, so a mail scanner that opens links
confirms nothing; the leave address also takes the one-click POST of mail apps (RFC 8058)."""

from fastapi import APIRouter, Query, Request

from app.api.deps import SessionDep
from app.core.ratelimit import client_ip
from app.services import marketing

router = APIRouter(prefix="/newsletter", tags=["newsletter"])

Token = Query(min_length=10, max_length=200)


@router.post("/confirm")
async def confirm(request: Request, session: SessionDep, t: str = Token) -> dict[str, bool]:
    return {"done": await marketing.confirm(session, t, ip=client_ip(request))}


@router.post("/unsubscribe")
async def unsubscribe(request: Request, session: SessionDep, t: str = Token) -> dict[str, bool]:
    return {"done": await marketing.unsubscribe(session, t, ip=client_ip(request))}
