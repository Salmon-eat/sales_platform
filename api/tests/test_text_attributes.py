"""Text characteristics (owner's decision 2026-12-14): a spare part's model, years and OEM number are
typed by hand into fields of their own, searched and compared, never a filter."""

import json
from pathlib import Path

import pytest
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.importers.taxonomy import SeedError, seed_taxonomy
from app.models import AttributeDefinition, Category, Listing, Section
from app.models.i18n import LANGS
from app.services.listing_rules import MAX_TEXT_VALUE, AttributeSpec, validate_attributes


def _all(words: str) -> dict[str, str]:
    return {lang: words for lang in LANGS}


def test_a_text_value_is_trimmed_and_kept_short() -> None:
    specs = [AttributeSpec("oem_ref", "text", (), False), AttributeSpec("compat_model", "text", (), True)]
    clean, errors = validate_attributes(specs, {"oem_ref": "  1K0  615 301AA ", "compat_model": "Golf VII"})
    assert errors == [] and clean == {"oem_ref": "1K0 615 301AA", "compat_model": "Golf VII"}

    _, errors = validate_attributes(specs, {"oem_ref": 12345, "compat_model": "x" * (MAX_TEXT_VALUE + 1)})
    assert errors == ["attr_text:oem_ref", "attr_text:compat_model"]
    _, errors = validate_attributes(specs, {"oem_ref": "1K0\x00", "compat_model": "Golf"})
    assert errors == ["attr_text:oem_ref"]
    # spaces alone are nothing: a required field is still missing
    _, errors = validate_attributes(specs, {"compat_model": "   "})
    assert errors == ["attr_required:compat_model"]


def _seed(path: Path, attribute: dict) -> Path:
    part = {"slug": _all("test-part"), "name": _all("Part"), "attributes": [attribute]}
    section = {"key": "test-motor", "slug": _all("test-motor"), "name": _all("Motor"), "categories": [part]}
    path.write_text(json.dumps({"sections": [section]}), encoding="utf-8")
    return path


OEM = {"key": "oem_ref", "type": "text", "filterable": False, "label": _all("OEM")}


async def test_a_text_field_cannot_be_a_filter(db: AsyncSession, tmp_path: Path) -> None:
    with pytest.raises(SeedError, match="cannot be a filter"):
        await seed_taxonomy(db, _seed(tmp_path / "a.json", {**OEM, "filterable": True}))


async def test_the_search_finds_an_ad_by_its_oem_number(db: AsyncSession, tmp_path: Path) -> None:
    await seed_taxonomy(db, _seed(tmp_path / "a.json", OEM))
    part = await db.scalar(select(Category).where(Category.slug["es"].astext == "test-part"))
    listing = Listing(
        section_id=part.section_id,
        category_id=part.id,
        location_scope="spain_wide",
        status="draft",
        original_lang="es",
        source="private",
        contact={"phone": "+34600000000"},
        attributes={},
    )
    db.add(listing)
    await db.flush()

    async def found(code: str) -> bool:
        query = text(
            "SELECT count(*) FROM listing_search WHERE listing_id = :id "
            "AND tsv_body @@ to_tsquery('simple', :code)"
        )
        return bool(await db.scalar(query, {"id": listing.id, "code": code}))

    assert not await found("1k0615301aa")
    # typed in later: the ad's characteristics changing rebuilds its search document
    listing.attributes = {"oem_ref": "1K0615301AA"}
    await db.flush()
    assert await found("1k0615301aa")


async def test_the_list_finds_a_model_with_or_without_its_accent(api, db, make) -> None:
    part_kind = await make.category()
    db.add(
        AttributeDefinition(
            category_id=part_kind.id, key="compat_model", type="text", label=_all("Model"), options=[],
            filterable=False,
        )
    )
    await db.flush()
    fits = await make.listing(None, attributes={"compat_model": "Mégane III"})
    await make.listing(None)
    await db.commit()
    section = (await db.get(Section, part_kind.section_id)).key

    for words in ("Mégane", "megane"):
        page = (await api.get(f"/v1/listings?lang=es&section={section}&q={words}")).json()
        assert [item["id"] for item in page["items"]] == [fits.id], words


async def test_an_oem_number_is_found_with_or_without_its_dots(api, db, make) -> None:
    part_kind = await make.category()
    other_kind = await make.profession()
    for category, kind in ((part_kind, "text"), (other_kind, "int")):
        db.add(
            AttributeDefinition(
                category_id=category.id, key="oem_ref", type=kind, label=_all("OEM"),
                options=[], filterable=False,
            )
        )
    await db.flush()
    fits = await make.listing(None, attributes={"oem_ref": "123.456.789"})
    await db.commit()
    section = (await db.get(Section, part_kind.section_id)).key

    for words in ("123.456.789", "123456789", "123-456-789"):
        page = (await api.get(f"/v1/listings?lang=es&section={section}&q={words}")).json()
        assert [item["id"] for item in page["items"]] == [fits.id], words
