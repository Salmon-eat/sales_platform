"""Trades people wrote in "Other": the team sees which ones keep coming and adds them to the catalogue.

Nothing here changes an ad. Adding the trade is a taxonomy change (seed), then the ads are moved by hand.
"""

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import aggregate_order_by, array_agg

from app.api.deps import SessionDep, require_staff
from app.models import Listing, User

router = APIRouter(prefix="/admin/other-professions", tags=["admin: other professions"])

Staff = Annotated[User, Depends(require_staff)]

# ads that never went out are not suggestions yet
COUNTED = ("pending", "active", "paused", "expired", "closed")
SAMPLE = 5


class OtherProfessionOut(BaseModel):
    name: str  # as the latest ad wrote it
    count: int
    listing_ids: list[int]  # the latest few, to open and move
    last_at: datetime


@router.get("", response_model=list[OtherProfessionOut])
async def other_professions(_: Staff, session: SessionDep) -> list[OtherProfessionOut]:
    """The names, most frequent first; "Soldador" and "soldador " are one."""
    key = func.lower(func.trim(Listing.other_profession))
    latest = func.max(Listing.created_at)
    rows = await session.execute(
        select(
            array_agg(aggregate_order_by(Listing.other_profession, Listing.id.desc()))[1],
            func.count(),
            array_agg(aggregate_order_by(Listing.id, Listing.id.desc()))[1:SAMPLE],
            latest,
        )
        .where(Listing.other_profession.isnot(None), Listing.status.in_(COUNTED))
        .group_by(key)
        .order_by(func.count().desc(), latest.desc())
        .limit(200)
    )
    return [
        OtherProfessionOut(name=name, count=count, listing_ids=ids, last_at=last)
        for name, count, ids, last in rows
    ]
