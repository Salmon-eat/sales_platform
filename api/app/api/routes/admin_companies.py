"""Checking a firm's page before it appears, and marking one as verified."""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query

from app.api.deps import AdminLang, RedisDep, SessionDep, require_staff
from app.models import User
from app.schemas.company import CompanyRejectIn
from app.services import companies
from app.services.cache import bump_cache_version

router = APIRouter(prefix="/admin/companies", tags=["admin: companies"])

Staff = Annotated[User, Depends(require_staff)]


@router.get("/queue")
async def queue(session: SessionDep, user: Staff, lang: AdminLang) -> list[dict[str, Any]]:
    return await companies.queue(session, lang)


@router.get("")
async def firms(
    session: SessionDep,
    user: Staff,
    verified: bool | None = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
    page: Annotated[int, Query(ge=1)] = 1,
) -> dict[str, Any]:
    return await companies.firms(session, verified, q, page)


# two routes, not one with a flag: the staff journal keeps the route, not the body's values, so it
# shows who verified and who took the check back
@router.post("/{company_id}/verify", status_code=204)
async def verify(company_id: int, session: SessionDep, redis: RedisDep, user: Staff) -> None:
    """A staff member has checked the firm's papers."""
    await companies.set_verified(session, company_id, True)
    # cards and the seller filter read the check: cached lists must not keep the old badge
    await bump_cache_version(redis)


@router.post("/{company_id}/unverify", status_code=204)
async def unverify(company_id: int, session: SessionDep, redis: RedisDep, user: Staff) -> None:
    """The check is taken back: the firm's ads stop showing as a business's."""
    await companies.set_verified(session, company_id, False)
    await bump_cache_version(redis)


@router.post("/{company_id}/approve", status_code=204)
async def approve(
    company_id: int,
    session: SessionDep,
    redis: RedisDep,
    user: Staff,
) -> None:
    """The page may appear in the directory. Checking the papers is a step of its own (/verify), so the
    journal tells the two apart."""
    await companies.approve(session, company_id, user)
    await bump_cache_version(redis)


@router.post("/{company_id}/reject", status_code=204)
async def reject(
    company_id: int, body: CompanyRejectIn, session: SessionDep, user: Staff
) -> None:
    await companies.reject(session, company_id, user, body.reason, body.note)
