"""A kind that became a category of its own (translations left the lawyers' category, 2026-12-12): its old
address under the former parent redirects to the category's own page; an unknown kind is still a 404."""

from app.models import Category, Section
from tests.factories import everywhere


async def test_the_old_address_of_a_promoted_kind_redirects_to_the_category(api, db):
    section = Section(key="test-promoted", slug=everywhere("test-promoted"), name=everywhere("Promoted"))
    db.add(section)
    await db.flush()
    db.add(Category(section_id=section.id, slug=everywhere("test-legal"), name=everywhere("Legal")))
    db.add(
        Category(section_id=section.id, slug=everywhere("test-translations"), name=everywhere("Translations"))
    )
    await db.commit()

    moved = (
        await api.get(
            "/v1/resolve", params={"lang": "es", "path": "test-promoted/test-legal/test-translations"}
        )
    ).json()
    assert moved["type"] == "redirect"
    assert moved["redirect"] == "test-promoted/test-translations"

    unknown = (
        await api.get("/v1/resolve", params={"lang": "es", "path": "test-promoted/test-legal/test-nothing"})
    ).json()
    assert unknown["type"] == "not_found"
