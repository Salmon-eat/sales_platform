"""Checking a firm's page before it appears, and marking one as verified."""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel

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
) -> list[dict[str, Any]]:
    return await companies.firms(session, verified, q)


class VerificationIn(BaseModel):
    verified: bool


@router.post("/{company_id}/verification", status_code=204)
async def verification(
    company_id: int, body: VerificationIn, session: SessionDep, redis: RedisDep, user: Staff
) -> None:
    """Mark the firm as checked, or take the check back; the journal records who did it."""
    await companies.set_verified(session, company_id, user, body.verified)
    # cards and the seller filter read the check: cached lists must not keep the old badge
    await bump_cache_version(redis)


@router.post("/{company_id}/approve", status_code=204)
async def approve(
    company_id: int,
    session: SessionDep,
    redis: RedisDep,
    user: Staff,
    verified: bool = False,
) -> None:
    """`verified=true` means a staff member has checked the firm's documents."""
    await companies.approve(session, company_id, user, verified)
    await bump_cache_version(redis)


@router.post("/{company_id}/reject", status_code=204)
async def reject(
    company_id: int, body: CompanyRejectIn, session: SessionDep, user: Staff
) -> None:
    await companies.reject(session, company_id, user, body.reason, body.note)
