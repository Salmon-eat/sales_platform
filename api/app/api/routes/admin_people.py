"""Site visitors for the admin: search, a card per person. Blocking goes through the existing
/admin/reports/users/{id}/block and /unblock, so there is one way to block somebody."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import SessionDep, require_admin
from app.models import User, UserRole
from app.services import people

# names, emails and the history of a person: admins only, and every read lands in the audit journal
router = APIRouter(prefix="/admin/people", tags=["admin: people"], dependencies=[Depends(require_admin)])


@router.get("")
async def search(
    session: SessionDep,
    q: Annotated[str | None, Query(max_length=100)] = None,
    state: Literal["all", "active", "blocked", "deleted"] = "all",
    page: Annotated[int, Query(ge=1, le=1000)] = 1,
) -> dict:
    return await people.search(session, q, state, page)


async def _visitor(session: AsyncSession, user_id: int) -> User:
    user = await session.get(User, user_id)
    if user is None or user.role != UserRole.USER:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    return user


@router.get("/{user_id}")
async def card(user_id: int, session: SessionDep) -> dict:
    return await people.card(session, await _visitor(session, user_id))
