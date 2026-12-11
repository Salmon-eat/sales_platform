"""The sitemap of list pages leaves out a page whose category is gone (folded into another): without its
category it would come out as a second copy of the section's own page."""

from app.models import Category, Section
from app.models.pages import SeoPage
from app.seo.resolver import seo_path_key
from tests.factories import everywhere


async def test_a_page_of_a_category_that_is_gone_is_left_out(api, db):
    section = Section(key="test-sitemap", slug=everywhere("test-sitemap"), name=everywhere("Sitemap"))
    db.add(section)
    await db.flush()
    db.add(Category(section_id=section.id, slug=everywhere("test-kept"), name=everywhere("Kept")))
    for category in (None, "test-kept", "test-gone"):
        db.add(
            SeoPage(
                path_key=seo_path_key("es", section.key, category, None, None),
                lang="es",
                section_key=section.key,
                category_key=category,
                tier="L1",
                indexable=True,
            )
        )
    await db.commit()

    items = (await api.get("/v1/sitemaps/es/lists")).json()["items"]
    paths = sorted(item["path"] for item in items if item["path"].startswith("test-sitemap"))
    assert paths == ["test-sitemap", "test-sitemap/test-kept"]
