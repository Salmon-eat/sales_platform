"""Splitting a category: only ads that clearly name the new kind move; doubtful ones are left and listed."""

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Category, Listing, ListingTranslation
from app.services.category_move import Split, move_listings
from tests.factories import Make, everywhere


async def titled(db: AsyncSession, make: Make, title: str) -> Listing:
    listing = await make.listing(None)
    await db.execute(
        update(ListingTranslation).where(ListingTranslation.listing_id == listing.id).values(title=title)
    )
    return listing


async def test_clear_caravans_move_doubtful_ones_stay(db: AsyncSession, make: Make) -> None:
    old = await make.category()
    new = Category(section_id=old.section_id, slug=everywhere("test-caravans"), name=everywhere("Caravans"))
    db.add(new)
    caravan = await titled(db, make, "Autocaravana Hymer B 544, 2015")
    trailer = await titled(db, make, "Remolque portacaravanas 750 kg")  # a trailer, word inside a word
    both = await titled(db, make, "Caravana con remolque de carga")  # names both kinds
    plain = await titled(db, make, "Semirremolque frigorífico Schmitz")
    await db.flush()
    split = Split(
        source=old.slug["es"],
        target="test-caravans",
        words=("caravanas?", "autocaravanas?"),
        doubt=("remolques?",),
    )

    dry = await move_listings(db, split, apply=False)
    assert (dry.moved, dry.unsure) == ([caravan.id], [both.id])
    assert await db.scalar(select(Listing.category_id).where(Listing.id == caravan.id)) == old.id

    done = await move_listings(db, split, apply=True)
    assert done.moved == [caravan.id]
    homes = dict((await db.execute(select(Listing.id, Listing.category_id))).all())
    assert homes[caravan.id] == new.id
    assert {homes[trailer.id], homes[both.id], homes[plain.id]} == {old.id}
