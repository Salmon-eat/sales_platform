"""Several kinds chosen at once ("cars and motorbikes"): the list holds the ads of each, with the kinds
inside each; unknown kinds and kinds of another section are dropped from the canonical query."""

from app.models import Category, Section
from tests.factories import everywhere


async def test_several_kinds_list_the_ads_of_each(api, db, make):
    cars = await make.category()
    section_id = cars.section_id
    bikes, vans = (
        Category(section_id=section_id, slug=everywhere(f"test-{k}"), name=everywhere(k))
        for k in ("bikes", "vans")
    )
    db.add_all([bikes, vans])
    await db.flush()
    scooters = Category(
        section_id=section_id, parent_id=bikes.id, slug=everywhere("test-scooters"), name=everywhere("s")
    )
    db.add(scooters)
    await db.flush()
    other = Section(key="test-other-goods", slug=everywhere("test-other-goods"), name=everywhere("Other"))
    db.add(other)
    await db.flush()
    elsewhere = Category(section_id=other.id, slug=everywhere("test-elsewhere"), name=everywhere("e"))
    db.add(elsewhere)
    await db.flush()
    stray = await make.listing(None)  # an ad of the other section's kind: never in this list
    stray.category_id, stray.section_id = elsewhere.id, other.id
    ads = {}
    for category in (cars, bikes, scooters, vans):
        ad = await make.listing(None)
        ad.category_id = category.id
        ads[category.id] = ad
    await db.commit()
    section_key = (await db.get(Section, section_id)).key
    cars_key = cars.slug["es"]
    base = f"/v1/listings?lang=es&section={section_key}"

    page = (await api.get(f"{base}&kinds=test-bikes,{cars_key},nope,{elsewhere.slug['es']}")).json()
    assert {item["id"] for item in page["items"]} == {ads[c].id for c in (cars.id, bikes.id, scooters.id)}
    assert ("kinds=" + ",".join(sorted([cars_key, "test-bikes"]))) in page["canonical_query"]
    assert {c["key"] for c in page["categories"] if c["selected"]} == {cars_key, "test-bikes"}
    assert "test-elsewhere" not in page["canonical_query"]
    # the counts of the kinds not chosen stay, so their tiles keep their numbers
    assert page["category_counts"]["test-vans"] == 1

    # a kind from deeper down chosen with others is listed beside the results too, to be let go
    deeper = (await api.get(f"{base}&kinds=test-scooters,{cars_key}")).json()
    assert {c["key"] for c in deeper["categories"] if c["selected"]} == {cars_key, "test-scooters"}

    unknown = (await api.get(f"{base}&kinds=nope")).json()
    assert "kinds" not in unknown["canonical_query"]
    assert unknown["total"] == 4


async def test_kinds_on_a_category_page_stay_inside_it(api, db, make):
    sector = await make.category()
    section_id = sector.section_id
    a, b = (
        Category(
            section_id=section_id, parent_id=sector.id, slug=everywhere(f"test-in-{k}"), name=everywhere(k)
        )
        for k in ("a", "b")
    )
    outside = Category(section_id=section_id, slug=everywhere("test-outside"), name=everywhere("o"))
    db.add_all([a, b, outside])
    await db.flush()
    ads = {}
    for category in (a, b, outside):
        ad = await make.listing(None)
        ad.category_id = category.id
        ads[category.id] = ad
    await db.commit()
    section_key = (await db.get(Section, section_id)).key
    base = f"/v1/listings?lang=es&section={section_key}&category={sector.slug['es']}"
    url = f"{base}&kinds=test-in-a,test-outside"

    page = (await api.get(url)).json()
    assert {item["id"] for item in page["items"]} == {ads[a.id].id}
    assert "kinds=test-in-a" in page["canonical_query"]
