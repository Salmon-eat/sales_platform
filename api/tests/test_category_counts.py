"""A section's page counts each kind; a kind split further (rooms: single, shared) brings its own kinds'
counts, so the page can show every kind with its number without a search per kind."""

from app.models import Category, Section
from tests.factories import everywhere


async def test_a_split_kind_brings_the_counts_of_its_kinds(api, db, make):
    plain = await make.category()
    section_id = plain.section_id
    rooms = Category(section_id=section_id, slug=everywhere("test-rooms"), name=everywhere("Rooms"))
    db.add(rooms)
    await db.flush()
    single, shared = (
        Category(section_id=section_id, parent_id=rooms.id, slug=everywhere(f"test-{k}"), name=everywhere(k))
        for k in ("single", "shared")
    )
    db.add_all([single, shared])
    await db.flush()
    for category in (single, single, rooms, plain):
        ad = await make.listing(None)
        ad.category_id = category.id
    await db.commit()
    section_key = (await db.get(Section, section_id)).key

    page = (await api.get(f"/v1/listings?lang=es&section={section_key}")).json()
    counts = page["category_counts"]
    assert (counts["test-rooms"], counts["test-single"], counts["test-shared"]) == (3, 2, 0)
    assert counts[plain.slug["es"]] == 1

    # a chosen kind's page still counts every kind of the section
    chosen = (await api.get(f"/v1/listings?lang=es&section={section_key}&category=test-single")).json()
    assert chosen["category_counts"] == counts
