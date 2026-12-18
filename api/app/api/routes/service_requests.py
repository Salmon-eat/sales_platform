"""Public requests to the Citobazar team: a company's request for staff (the PRO page), a direction's form
(the blocks of specialists in the sections), and which directions take requests now."""

from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, Request, status
from redis.exceptions import RedisError

from app.api.deps import RedisDep, SessionDep
from app.core.config import settings
from app.models import ServiceRequest
from app.schemas.pages import EmployerRequestIn
from app.schemas.service_request import DirectionOut, ServiceRequestIn
from app.services import antibot, service_requests

router = APIRouter(tags=["requests"])


async def _is_bot(website: str | None, captcha: str | None, request: Request) -> bool:
    """True for a bot caught by the honeypot: it gets a normal-looking answer and nothing is stored, so it
    does not learn it was caught. A failed human check ends the request with an error."""
    ip = request.client.host if request.client else None
    if antibot.is_honeypot(website):
        antibot.log.info("honeypot: request from %s dropped", ip)
        return True
    await antibot.require_human(captcha, ip)
    return False


async def _limit(request: Request, redis: RedisDep) -> None:
    """Requests that would be stored, per address and hour; a form refused as invalid does not count."""
    ip = request.client.host if request.client else None
    if not ip:
        return
    try:
        key = f"rl:requests:{ip}"
        count = await redis.incr(key)
        if count == 1:
            await redis.expire(key, 3600)
    except RedisError:
        return
    if count > settings.applications_per_ip_per_hour:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many requests, try again later")


async def _store(row: ServiceRequest, request: Request, session: SessionDep) -> dict[str, int]:
    row.consent_at = datetime.now(UTC)
    row.consent_version = settings.privacy_policy_version
    row.ip = request.client.host if request.client else None
    session.add(row)
    await session.commit()
    return {"id": row.id}


@router.get("/request-directions", response_model=list[DirectionOut])
async def request_directions(session: SessionDep) -> list[DirectionOut]:
    """The directions taking requests now and their forms: the site shows a block only for these."""
    return await service_requests.open_directions(session)


@router.post("/service-requests", status_code=status.HTTP_201_CREATED)
async def service_request(
    body: ServiceRequestIn, request: Request, session: SessionDep, redis: RedisDep
) -> dict[str, int]:
    """A direction's form; the answer's id is the number the person is shown."""
    if await _is_bot(body.website, body.captcha, request):
        return {"id": 0}
    row = await service_requests.build_request(session, body)
    await _limit(request, redis)
    return await _store(row, request, session)


@router.post("/employer-requests", status_code=status.HTTP_201_CREATED)
async def employer_request(
    body: EmployerRequestIn, request: Request, session: SessionDep, redis: RedisDep
) -> dict[str, int]:
    """A company's request for staff (the PRO page), the staff direction of the same queue."""
    if await _is_bot(body.website, body.captcha, request):
        return {"id": 0}
    await service_requests.check_needs(session, body)
    await _limit(request, redis)
    row = ServiceRequest(direction="staff", **body.model_dump(exclude={"consent", "website", "captcha"}))
    return await _store(row, request, session)
