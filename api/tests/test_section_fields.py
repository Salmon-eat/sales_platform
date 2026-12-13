"""A category that takes only some of its section's fields: spare parts have no mileage (master spec 1.2)."""

import json
from pathlib import Path

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.importers.taxonomy import SeedError, seed_taxonomy
from app.models import AttributeDefinition, Category, Listing, Section
from app.models.i18n import LANGS
from app.services.attributes import attribute_definitions, attribute_specs
from app.services.listing_rules import validate_attributes
from app.services.taxonomy import build_taxonomy
from tests.factories import everywhere


def _all(text: str) -> dict[str, str]:
    return {lang: text for lang in LANGS}


KM = {"key": "km", "type": "int", "label": _all("Km")}
WARRANTY = {"key": "warranty", "type": "bool", "label": _all("Warranty")}


def _seed(path: Path, part: dict) -> Path:
    car = {"slug": _all("test-car"), "name": _all("Car")}
    section = {
        "key": "test-motor",
        "slug": _all("test-motor"),
        "name": _all("Motor"),
        "attributes": [KM, WARRANTY],
        "categories": [car, {"slug": _all("test-part"), "name": _all("Part"), **part}],
    }
    path.write_text(json.dumps({"sections": [section]}), encoding="utf-8")
    return path


async def _kind(db: AsyncSession, es: str) -> Category:
    return await db.scalar(select(Category).where(Category.slug["es"].astext == es))


async def test_a_kind_offers_only_the_section_fields_it_names(db: AsyncSession, tmp_path: Path) -> None:
    await seed_taxonomy(db, _seed(tmp_path / "a.json", {"section_fields": ["warranty"]}))
    car, part = await _kind(db, "test-car"), await _kind(db, "test-part")

    async def keys(category: Category) -> list[str]:
        defs = await attribute_definitions(db, section_id=category.section_id, category=category)
        return [d.key for d in defs]

    # search filters, the ad's page and the post form all read these definitions
    assert await keys(car) == ["km", "warranty"]
    assert await keys(part) == ["warranty"]
    # the section's own list (no kind chosen) still has every field
    defs = await attribute_definitions(db, section_id=car.section_id, category=None)
    assert sorted(d.key for d in defs) == ["km", "warranty"]

    taxonomy = await build_taxonomy(db, "es")
    nodes = {c.slugs["es"]: c for s in taxonomy.sections if s.key == "test-motor" for c in s.categories}
    assert nodes["test-car"].section_fields is None
    assert nodes["test-part"].section_fields == ["warranty"]


async def test_a_field_left_out_goes_from_that_kinds_ads_only(db: AsyncSession, tmp_path: Path) -> None:
    await seed_taxonomy(db, _seed(tmp_path / "a.json", {}))
    car, part = await _kind(db, "test-car"), await _kind(db, "test-part")
    ads = []
    for kind in (car, part):
        listing = Listing(
            section_id=kind.section_id,
            category_id=kind.id,
            location_scope="spain_wide",
            status="draft",
            original_lang="es",
            source="private",
            contact={"phone": "+34600000000"},
            attributes={"km": 1200, "warranty": True},
        )
        db.add(listing)
        ads.append(listing)
    await db.flush()

    report = await seed_taxonomy(db, _seed(tmp_path / "b.json", {"section_fields": ["warranty"]}))

    for listing in ads:
        await db.refresh(listing)
    # an old part's mileage would still be filtered and counted where parts have none
    assert ads[0].attributes == {"km": 1200, "warranty": True}
    assert ads[1].attributes == {"warranty": True}
    assert any("lost 'km'" in w for w in report.warnings)
    km = await db.scalar(select(AttributeDefinition).where(AttributeDefinition.key == "km"))
    assert not part.takes(km)


@pytest.mark.parametrize(
    ("part", "message"),
    [
        ({"section_fields": ["colour"]}, "section_fields ['colour'] are not fields"),
        ({"section_fields": ["warranty"], "required": ["km"]}, "required ['km'] are not attributes"),
    ],
)
async def test_a_kind_naming_a_field_it_does_not_take_stops_the_seed(
    db: AsyncSession, tmp_path: Path, part: dict, message: str
) -> None:
    with pytest.raises(SeedError, match=message.replace("[", r"\[").replace("]", r"\]")):
        await seed_taxonomy(db, _seed(tmp_path / "a.json", part))


async def test_an_old_ad_sending_a_field_left_out_is_saved_without_it(
    db: AsyncSession, tmp_path: Path
) -> None:
    await seed_taxonomy(db, _seed(tmp_path / "a.json", {"section_fields": ["warranty"]}))
    part = await _kind(db, "test-part")

    clean, errors = validate_attributes(await attribute_specs(db, part), {"km": 1200, "warranty": True})

    # the form sends back what the ad had: no error, the field just goes
    assert errors == []
    assert clean == {"warranty": True}
    # a field nobody defines is still refused
    _, errors = validate_attributes(await attribute_specs(db, part), {"colour": "red"})
    assert errors == ["attr_foreign:colour"]


async def test_kinds_chosen_together_filter_by_the_section_fields_one_of_them_takes(api, db, make) -> None:
    first = await make.category()
    section = await db.get(Section, first.section_id)
    flag = AttributeDefinition(section_id=section.id, key="test_flag", type="bool", label=everywhere("Flag"))
    db.add(flag)
    first.section_fields = []
    second = Category(
        section_id=section.id, slug=everywhere("test-second"), name=everywhere("s"), section_fields=[]
    )
    taker = Category(section_id=section.id, slug=everywhere("test-taker"), name=everywhere("t"))
    db.add_all([second, taker])
    await db.flush()
    ad = await make.listing(None)
    ad.category_id, ad.attributes = first.id, {"test_flag": True}
    await db.commit()
    base = f"/v1/listings?lang=es&section={section.key}&a.test_flag=1"

    # neither kind takes the flag: the filter is no filter, and the old ad's card does not show it
    page = (await api.get(f"{base}&kinds={first.slug['es']},test-second")).json()
    assert "test_flag" not in page["canonical_query"]
    assert [item["id"] for item in page["items"]] == [ad.id]
    assert all(not tag["key"].startswith("test_flag") for tag in page["items"][0]["tags"])

    # one kind that takes it keeps the filter
    kept = (await api.get(f"{base}&kinds={first.slug['es']},test-taker")).json()
    assert "a.test_flag=1" in kept["canonical_query"]
