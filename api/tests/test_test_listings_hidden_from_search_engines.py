"""Test ads (seed-fake-listings) may sit on the live site, but search engines never see them: no sitemap
entry, a noindex card, and they never lift a list page over its threshold (is_test_listing)."""

from sqlalchemy import select

from app.models import Section
from app.models.listing import TEST_MARKER
from app.models.pages import SeoPage
from app.seo.counts import recount_seo_pages
from app.seo.paths import listing_path


async def test_a_test_ad_is_left_out_of_the_sitemap_and_not_indexed(api, db, make):
    real = await make.listing(None)
    test = await make.listing(None, contact=dict(TEST_MARKER))
    section = await db.get(Section, real.section_id)

    def path_of(listing_id: int) -> str:
        return listing_path(section.slug["es"], "es", "test-ad", listing_id, section.key)

    paths = {item["path"] for item in (await api.get("/v1/sitemaps/es/listings")).json()["items"]}
    assert path_of(real.id) in paths
    assert path_of(test.id) not in paths

    def resolved(listing_id: int):
        return api.get("/v1/resolve", params={"lang": "es", "path": path_of(listing_id)})

    real_page, test_page = (await resolved(real.id)).json(), (await resolved(test.id)).json()
    assert real_page["type"] == test_page["type"] == "listing"
    assert real_page["indexable"] is True
    assert test_page["indexable"] is False


async def test_test_ads_do_not_count_towards_list_pages(db, make):
    category = await make.category()
    await make.listing(None, category=category, contact=dict(TEST_MARKER))
    await make.listing(None, category=category, contact=dict(TEST_MARKER))
    section = await db.get(Section, category.section_id)
    await db.commit()

    await recount_seo_pages(db)

    pages = (await db.scalars(select(SeoPage).where(SeoPage.section_key == section.key))).all()
    assert all(page.active_count == 0 for page in pages)
