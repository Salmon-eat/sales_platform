"""The load-test generator puts ads where real ones go: a category with no kinds under it."""

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.importers.loadtest_data import create_fake_listings
from app.models import Category, Listing, Section
from tests.factories import Make, everywhere


async def test_fake_ads_fill_every_leaf_category_of_the_chosen_section(db: AsyncSession, make: Make) -> None:
    await make.town(40.4, -3.7)
    section = Section(key="test-services", slug=everywhere("test-services"), name=everywhere("Services"))
    db.add(section)
    await db.flush()

    def category(slug: str, parent: Category | None = None) -> Category:
        return Category(
            section_id=section.id, parent_id=parent.id if parent else None,
            slug=everywhere(slug), name=everywhere(slug),
        )  # fmt: skip

    cleaning, legal = category("cleaning"), category("legal")
    db.add_all([cleaning, legal])
    await db.flush()
    visas = category("visas", legal)
    db.add(visas)
    await db.flush()

    created = await create_fake_listings(db, 60, with_photos=False, section_keys=["test-services"])

    assert created == 60
    used = dict(
        (await db.execute(select(Listing.category_id, func.count()).group_by(Listing.category_id))).all()
    )
    # the split category gets its ads through its kind; the one with no kinds gets its own
    assert set(used) == {cleaning.id, visas.id}
