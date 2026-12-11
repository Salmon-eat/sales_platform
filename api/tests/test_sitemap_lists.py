"""The sitemap of list pages leaves out a page whose category is gone (folded into another): without its
category it would come out as a second copy of the section's own page. A category is looked up within its
own section: the same Spanish slug can name a job and a vehicle."""

from app.models import Category, Section
from app.models.pages import SeoPage
from app.seo.resolver import seo_path_key
from tests.factories import everywhere


async def test_a_page_of_a_category_that_is_gone_is_left_out(api, db):
    section = Section(key="test-sitemap", slug=everywhere("test-sitemap"), name=everywhere("Sitemap"))
    db.add(section)
    await db.flush()
    db.add(Category(section_id=section.id, slug=everywhere("test-kept"), name=everywhere("Kept")))
    # the same Spanish slug in another section, with other addresses in every language
    other = Section(key="test-sitemap-other", slug=everywhere("test-other"), name=everywhere("Other"))
    db.add(other)
    await db.flush()
    elsewhere = everywhere("test-kept") | {"en": "test-elsewhere"}
    db.add(Category(section_id=other.id, slug=elsewhere, name=everywhere("Kept")))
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
    mine = [item for item in items if item["path"].startswith("test-sitemap")]
    assert sorted(item["path"] for item in mine) == ["test-sitemap", "test-sitemap/test-kept"]
    kept = next(item for item in mine if item["path"].endswith("test-kept"))
    assert kept["alternates"]["en"] == "test-sitemap/test-kept"
