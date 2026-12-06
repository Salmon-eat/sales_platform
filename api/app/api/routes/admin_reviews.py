"""Reviews of sellers as the team sees them, and taking an abusive one down.

A review is the only text one person writes about another on the site, so a person on the team can
hide it (and bring it back). Nothing is deleted: the journal shows who hid what."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.api.deps import RedisDep, SessionDep, require_staff
from app.services import reviews
from app.services.cache import bump_cache_version

router = APIRouter(prefix="/admin/reviews", tags=["admin: reviews"], dependencies=[Depends(require_staff)])


@router.get("")
async def all_reviews(
    session: SessionDep,
    hidden: bool = False,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=100)] = 30,
) -> dict:
    return await reviews.for_staff(session, hidden=hidden, page=page, per_page=per_page)


@router.post("/{review_id}/hide", status_code=204)
async def hide(review_id: int, session: SessionDep, redis: RedisDep) -> None:
    await reviews.set_hidden(session, review_id, True)
    await bump_cache_version(redis)


@router.post("/{review_id}/show", status_code=204)
async def show(review_id: int, session: SessionDep, redis: RedisDep) -> None:
    await reviews.set_hidden(session, review_id, False)
    await bump_cache_version(redis)
