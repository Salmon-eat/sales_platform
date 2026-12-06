"""The real estate page lists the estate agents on the site: firms with a category of the section."""

from app.models import Section


async def test_only_working_firms_of_the_section_are_listed(api, db, login, make):
    category = await make.category()
    section = await db.get(Section, category.section_id)
    other = await make.profession()
    agency = await make.company(await login.user(), category_ids=[category.id])
    await make.company(await login.user(), category_ids=[other.id])  # another trade
    await make.company(await login.user(), status="pending", category_ids=[category.id])  # not approved
    await make.company(await login.user(is_active=False), category_ids=[category.id])  # owner blocked

    found = (await api.get(f"/v1/companies?section={section.key}")).json()
    assert [item["slug"] for item in found["items"]] == [agency.slug]

    nothing = (await api.get("/v1/companies?section=no-such-section")).json()
    assert nothing["total"] == 0
