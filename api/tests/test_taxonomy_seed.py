"""The taxonomy seed against a real database: what happens to ads when a field moves or goes."""

import json
from pathlib import Path

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.importers.taxonomy import SeedError, load_seed, seed_taxonomy
from app.models import AttributeDefinition, Category, Listing
from app.models.i18n import LANGS


def _all(text: str) -> dict[str, str]:
    return {lang: text for lang in LANGS}


ADR = {"key": "adr", "type": "bool", "label": _all("ADR")}


def _seed(
    path: Path,
    sector_attrs: list[dict],
    profession_attrs: list[dict],
    section_attrs: list[dict] | None = None,
) -> Path:
    profession = {"slug": _all("test-driver"), "name": _all("Driver"), "attributes": profession_attrs}
    sector = {
        "slug": _all("test-transport"),
        "name": _all("Transport"),
        "attributes": sector_attrs,
        "children": [profession],
    }
    section = {
        "key": "test-moves",
        "slug": _all("test-moves"),
        "name": _all("Moves"),
        "attributes": section_attrs or [],
        "categories": [sector],
    }
    path.write_text(json.dumps({"sections": [section]}), encoding="utf-8")
    return path


async def _ad_with_adr(db: AsyncSession) -> Listing:
    profession = await db.scalar(select(Category).where(Category.slug["es"].astext == "test-driver"))
    listing = Listing(
        section_id=profession.section_id,
        category_id=profession.id,
        location_scope="spain_wide",
        status="draft",
        original_lang="es",
        source="private",
        contact={"phone": "+34600000000"},
        attributes={"adr": True},
    )
    db.add(listing)
    await db.flush()
    return listing


async def _owners(db: AsyncSession) -> set[str]:
    rows = await db.execute(
        select(Category.slug["es"].astext)
        .join(AttributeDefinition, AttributeDefinition.category_id == Category.id)
        .where(AttributeDefinition.key == "adr")
        # the real taxonomy has its own ADR field (transport): only this test's categories count
        .where(Category.slug["es"].astext.startswith("test-"))
    )
    return {slug for (slug,) in rows}


async def test_a_field_moved_up_to_the_sector_keeps_the_ads_values(db: AsyncSession, tmp_path: Path) -> None:
    await seed_taxonomy(db, _seed(tmp_path / "a.json", [], [ADR]))
    listing = await _ad_with_adr(db)

    report = await seed_taxonomy(db, _seed(tmp_path / "b.json", [ADR], []))

    await db.refresh(listing)
    assert listing.attributes == {"adr": True}
    assert await _owners(db) == {"test-transport"}
    assert any("now comes from higher up" in w for w in report.warnings)


async def test_a_field_moved_up_to_the_whole_section_keeps_the_ads_values(
    db: AsyncSession, tmp_path: Path
) -> None:
    """Motor: power, engine size and colour went from Coches/Motos to every vehicle."""
    await seed_taxonomy(db, _seed(tmp_path / "a.json", [], [ADR]))
    listing = await _ad_with_adr(db)

    await seed_taxonomy(db, _seed(tmp_path / "b.json", [], [], section_attrs=[ADR]))

    await db.refresh(listing)
    assert listing.attributes == {"adr": True}
    assert await _owners(db) == set()  # only the section's definition is left


async def test_a_field_taken_out_goes_from_the_ads_too(db: AsyncSession, tmp_path: Path) -> None:
    await seed_taxonomy(db, _seed(tmp_path / "a.json", [], [ADR]))
    listing = await _ad_with_adr(db)

    await seed_taxonomy(db, _seed(tmp_path / "b.json", [], []))

    await db.refresh(listing)
    assert listing.attributes == {}
    assert await _owners(db) == set()


def _choice(key: str, kind: str, values: list[str]) -> dict:
    return {
        "key": key,
        "type": kind,
        "label": _all(key),
        "options": [{"value": v, "label": _all(v)} for v in values],
    }


async def test_a_value_taken_out_of_a_list_goes_from_the_ads(db: AsyncSession, tmp_path: Path) -> None:
    """Motor vans lost "tipper" (not in the client's list): the ad keeps what is still offered."""
    before = [
        _choice("body", "enum", ["box", "tipper"]),
        _choice("extras", "multi_enum", ["rack", "hook", "tow"]),
    ]
    after = [_choice("body", "enum", ["box"]), _choice("extras", "multi_enum", ["rack", "hook"])]
    await seed_taxonomy(db, _seed(tmp_path / "a.json", [], before))
    tipper = await _ad_with_adr(db)
    tipper.attributes = {"body": "tipper", "extras": ["rack", "tow"]}
    box = await _ad_with_adr(db)
    box.attributes = {"body": "box", "extras": ["tow"]}
    await db.flush()

    report = await seed_taxonomy(db, _seed(tmp_path / "b.json", [], after))

    await db.refresh(tipper)
    await db.refresh(box)
    assert tipper.attributes == {"extras": ["rack"]}
    assert box.attributes == {"body": "box"}
    assert any("no longer offered in 'body'" in w for w in report.warnings)


async def test_a_section_field_moved_down_stays_only_with_the_kinds_that_have_it(
    db: AsyncSession, tmp_path: Path
) -> None:
    """Real estate: rooms went from the whole section to the homes; land has no rooms."""

    def seed(name: str, section_attrs: list[dict], home_attrs: list[dict]) -> Path:
        kinds = [
            {"slug": _all("test-home"), "name": _all("Home"), "attributes": home_attrs},
            {"slug": _all("test-land"), "name": _all("Land")},
        ]
        section = {
            "key": "test-moves",
            "slug": _all("test-moves"),
            "name": _all("Moves"),
            "attributes": section_attrs,
            "categories": kinds,
        }
        path = tmp_path / name
        path.write_text(json.dumps({"sections": [section]}), encoding="utf-8")
        return path

    await seed_taxonomy(db, seed("a.json", [ADR], []))
    ads = {}
    for slug in ("test-home", "test-land"):
        kind = await db.scalar(select(Category).where(Category.slug["es"].astext == slug))
        ads[slug] = Listing(
            section_id=kind.section_id,
            category_id=kind.id,
            location_scope="spain_wide",
            status="draft",
            original_lang="es",
            source="private",
            contact={"phone": "+34600000000"},
            attributes={"adr": True},
        )
        db.add(ads[slug])
    await db.flush()

    report = await seed_taxonomy(db, seed("b.json", [], [ADR]))

    for ad in ads.values():
        await db.refresh(ad)
    assert ads["test-home"].attributes == {"adr": True}
    assert ads["test-land"].attributes == {}
    assert await _owners(db) == {"test-home"}
    assert any("now belongs to the kinds that use it" in w for w in report.warnings)


def test_a_kind_gets_the_fields_of_the_sets_it_names(tmp_path: Path) -> None:
    rooms = {"key": "rooms", "type": "bool", "label": _all("Rooms")}
    section = {
        "key": "test-sets",
        "slug": _all("test-sets"),
        "name": _all("Sets"),
        "field_sets": {"home": [rooms], "rent": [ADR]},
        "categories": [
            {"slug": _all("test-flat"), "name": _all("Flat"), "field_sets": ["home", "rent"]},
            {
                "slug": _all("test-rooms"),
                "name": _all("Rooms"),
                "field_sets": ["rent"],
                "attributes": [rooms],
                "children": [{"slug": _all("test-single"), "name": _all("Single")}],
            },
        ],
    }
    path = tmp_path / "sets.json"
    path.write_text(json.dumps({"sections": [section]}), encoding="utf-8")

    flat, shared = load_seed(path)["sections"][0]["categories"]

    assert [a["key"] for a in flat["attributes"]] == ["rooms", "adr"]
    assert [a["key"] for a in shared["attributes"]] == ["adr", "rooms"]
    assert "attributes" not in shared["children"][0] and "field_sets" not in flat


def test_a_kind_naming_an_unknown_set_or_a_field_twice_stops_the_seed(tmp_path: Path) -> None:
    for kind, error in [
        ({"field_sets": ["nope"]}, "no field sets"),
        ({"field_sets": ["rent"], "attributes": [ADR]}, "twice"),
    ]:
        section = {
            "key": "test-sets",
            "slug": _all("test-sets"),
            "name": _all("Sets"),
            "field_sets": {"rent": [ADR]},
            "categories": [{"slug": _all("test-flat"), "name": _all("Flat"), **kind}],
        }
        path = tmp_path / "bad.json"
        path.write_text(json.dumps({"sections": [section]}), encoding="utf-8")
        with pytest.raises(SeedError, match=error):
            load_seed(path)
