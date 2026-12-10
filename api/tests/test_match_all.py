"""Equipment filters: a car must have every chosen extra (match_all), other list filters match any."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Listing
from app.search.postgres import attr_condition
from tests.factories import Make


async def matching(db: AsyncSession, ids: set[int], *chosen: str, match_all: bool) -> set[int]:
    condition = attr_condition("eq_confort", chosen, match_all)
    found = await db.scalars(select(Listing.id).where(Listing.id.in_(ids), condition))
    return set(found)


async def test_all_chosen_extras_versus_any_of_them(db: AsyncSession, make: Make) -> None:
    both = await make.listing(None, attributes={"eq_confort": ["climatizador", "techo_solar"]})
    one = await make.listing(None, attributes={"eq_confort": ["climatizador"]})
    none = await make.listing(None, attributes={})
    await db.flush()
    ids = {both.id, one.id, none.id}

    assert await matching(db, ids, "climatizador", "techo_solar", match_all=True) == {both.id}
    assert await matching(db, ids, "climatizador", "techo_solar", match_all=False) == {both.id, one.id}
    assert await matching(db, ids, "climatizador", match_all=True) == {both.id, one.id}
