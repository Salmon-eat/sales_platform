"""Cars side by side: the cards and their characteristics, only ads on show (CORE-053)."""

from app.api.routes.listings import parse_ids
from app.models import AttributeDefinition
from tests.factories import everywhere


async def test_two_ads_come_with_their_characteristics_in_order(api, db, login, make):
    owner = await login.user()
    category = await make.category()
    db.add(
        AttributeDefinition(
            category_id=category.id, key="year", type="int", label=everywhere("Year"), options=[]
        )
    )
    first = await make.listing(owner, attributes={"year": 2019})
    second = await make.listing(owner, attributes={"year": 2021})
    hidden = await make.listing(owner, status="draft", attributes={"year": 2020})
    await db.flush()

    got = (await api.get(f"/v1/listings/compare?ids={second.id},{hidden.id},{first.id}&lang=en")).json()
    assert [item["card"]["id"] for item in got] == [second.id, first.id]
    assert got[0]["attributes"][0]["label"] == "Year"
    assert got[0]["attributes"][0]["values"] == ["2021"]


async def test_no_more_than_four(api, login, make):
    owner = await login.user()
    ids = [(await make.listing(owner)).id for _ in range(5)]
    got = (await api.get(f"/v1/listings/compare?ids={','.join(map(str, ids))}")).json()
    assert len(got) == 4


def test_only_plain_ids_in_range_are_read():
    assert parse_ids("12, 7,31,7,²,٣,99999999999,-1,0", 10) == [12, 7, 31]
    assert parse_ids("1,2,3,4,5", 4) == [1, 2, 3, 4]


async def test_only_ads_of_the_first_ones_category(api, db, login, make):
    owner = await login.user()
    car = await make.listing(owner)
    other_kind = await make.profession()
    van = await make.listing(owner)
    van.category_id, van.section_id = other_kind.id, other_kind.section_id
    await db.flush()
    second_car = await make.listing(owner)

    got = (await api.get(f"/v1/listings/compare?ids={car.id},{van.id},{second_car.id}")).json()
    assert [item["card"]["id"] for item in got] == [car.id, second_car.id]


async def test_a_kind_compared_by_a_field_keeps_one_value_of_it(api, db, login, make):
    # picks a browser kept from before the rule, or an ad whose part kind changed since, are left out too
    owner = await login.user()
    parts = await make.category()
    parts.compare_by = "part_kind"
    brakes = await make.listing(owner, attributes={"part_kind": "frenos"})
    tyres = await make.listing(owner, attributes={"part_kind": "neumaticos"})
    more_brakes = await make.listing(owner, attributes={"part_kind": "frenos"})
    await db.flush()

    got = (await api.get(f"/v1/listings/compare?ids={brakes.id},{tyres.id},{more_brakes.id}")).json()
    assert [item["card"]["id"] for item in got] == [brakes.id, more_brakes.id]
    assert {item["card"]["compare_group"] for item in got} == {f"{parts.id}:frenos"}


async def test_kinds_with_one_slug_in_two_sections_are_not_compared(api, db, login, make):
    owner = await login.user()
    machine = await make.listing(owner)
    namesake = await make.profession()
    namesake.slug = (await make.category()).slug
    job = await make.listing(owner)
    job.category_id, job.section_id = namesake.id, namesake.section_id
    await db.flush()

    got = (await api.get(f"/v1/listings/compare?ids={machine.id},{job.id}")).json()
    assert [item["card"]["id"] for item in got] == [machine.id]
