"""Idempotent taxonomy seed from seeds/taxonomy.json.

Identity: section.key, sector (section, slug.es), profession (section, slug.es, under any sector),
attribute (category, key). Existing rows are updated in place, so ids stay stable and slug changes land in
slug_history. A profession written under another sector moves there with its ads; a category whose Spanish
slug changes says so with "renamed_from" (the old slug.es), so it is renamed instead of created anew.
"""

import asyncio
import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from sqlalchemy import ColumnElement, and_, case, cast, delete, func, not_, or_, select, update
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import spoken_languages
from app.models import AttributeDefinition, Category, Listing, Section
from app.models.contact_request import REQUEST_KINDS
from app.models.i18n import LANGS
from app.models.taxonomy import REQUEST_KIND_OVERRIDES, SECTION_KINDS

SEED_FILE = Path(__file__).resolve().parents[2] / "seeds" / "taxonomy.json"
# the words people really type, kept in a file of their own so taxonomy.json stays readable
SLANG_FILE = Path(__file__).resolve().parents[2] / "seeds" / "search_slang.json"
ATTRIBUTE_TYPES = {"bool", "enum", "multi_enum", "int_range", "int", "text"}


class SeedError(ValueError):
    pass


@dataclass
class SeedReport:
    sections: int = 0
    categories: int = 0
    attributes: int = 0
    slang_words: int = 0
    warnings: list[str] = field(default_factory=list)


def load_slang(path: Path = SLANG_FILE) -> dict[str, dict[str, list[str]]]:
    """Keyed "<section>/<category slug.es>": several sections share a slug (limpieza, mudanzas...)."""
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8")).get("categories", {})


def merge_words(
    from_taxonomy: dict[str, list[str]], from_slang: dict[str, list[str]]
) -> tuple[dict[str, list[str]], int]:
    """Both files feed the same field; a word written twice is kept once, in the order it was written."""
    merged: dict[str, list[str]] = {}
    added = 0
    for lang in {*from_taxonomy, *from_slang}:
        seen: dict[str, None] = {}
        for word in [*from_taxonomy.get(lang, []), *from_slang.get(lang, [])]:
            seen.setdefault(word.strip(), None)
        merged[lang] = [word for word in seen if word]
        added += len([w for w in from_slang.get(lang, []) if w.strip()])
    return merged, added


def _require_langs(value: dict[str, Any] | None, where: str) -> dict[str, Any]:
    missing = [lang for lang in LANGS if not (value or {}).get(lang)]
    if missing:
        raise SeedError(f"{where}: missing translations {missing}")
    return value  # type: ignore[return-value]


async def _upsert_attribute(
    session: AsyncSession,
    data: dict[str, Any],
    *,
    category: Category | None = None,
    section: Section | None = None,
) -> None:
    """An attribute of a category (tier 3) or a tag of a whole section (tier 2)."""
    owner = f"category {category.slug['es']}" if category else f"section {section.key}"  # type: ignore[union-attr]
    where = f"attribute {data.get('key')} of {owner}"
    if data.get("type") not in ATTRIBUTE_TYPES:
        raise SeedError(f"{where}: unknown type {data.get('type')!r}")
    options = data.get("options", [])
    if data["type"] in {"enum", "multi_enum"} and not options:
        raise SeedError(f"{where}: enum attributes need options")
    for option in options:
        _require_langs(option.get("label"), f"{where} option {option.get('value')}")
    if data["type"] == "text" and data.get("filterable", True):
        # free words have no values to count or tick: they are found by the search box instead
        raise SeedError(f"{where}: a text attribute cannot be a filter (set filterable: false)")

    owner_condition = (
        AttributeDefinition.category_id == category.id
        if category
        else AttributeDefinition.section_id == section.id  # type: ignore[union-attr]
    )
    attr = await session.scalar(
        select(AttributeDefinition).where(owner_condition, AttributeDefinition.key == data["key"])
    )
    if attr is None:
        attr = AttributeDefinition(
            category_id=category.id if category else None,
            section_id=section.id if section and not category else None,
            key=data["key"],
        )
        session.add(attr)
    attr.type = data["type"]
    attr.label = _require_langs(data.get("label"), where)
    attr.unit = _require_langs(data["unit"], f"{where} unit") if data.get("unit") else None
    attr.options = options
    attr.filterable = data.get("filterable", True)
    attr.facet_order = data.get("facet_order", 0)
    attr.match_all = data.get("match_all", False)
    attr.required = data.get("required", False)
    attr.seo_indexable = data.get("seo_indexable", False)


async def _prune(
    session: AsyncSession,
    report: SeedReport,
    owner: ColumnElement[bool],
    keep: set[str],
    listings: ColumnElement[bool],
    where: str,
    inherited: frozenset[str] = frozenset(),
    below: frozenset[str] = frozenset(),
) -> list[str]:
    """An attribute taken out of the seed goes from the site too, and its value from the ads that had
    it: a key no definition knows would block every later save of those ads ("attr_foreign").
    A key defined higher up now (a profession's field moved to its sector, a category's field to the
    whole section) still has a definition, so the ads keep their values and only the lower copy goes.
    A section's field moved down to some of its kinds (`below`) keeps its values for now too; the keys
    are returned, and _drop_moved_down() clears them from the ads of the other kinds once they are in."""
    gone = (
        await session.scalars(
            select(AttributeDefinition.key).where(owner, AttributeDefinition.key.not_in(keep or {""}))
        )
    ).all()
    moved_down = []
    for key in gone:
        if key in below:
            await session.execute(delete(AttributeDefinition).where(owner, AttributeDefinition.key == key))
            report.warnings.append(f"{where}: attribute {key!r} now belongs to the kinds that use it")
            moved_down.append(key)
            continue
        if key in inherited:
            await session.execute(delete(AttributeDefinition).where(owner, AttributeDefinition.key == key))
            report.warnings.append(f"{where}: attribute {key!r} now comes from higher up")
            continue
        await session.execute(
            update(Listing)
            .where(listings, Listing.attributes.has_key(key))
            .values(attributes=Listing.attributes - key)
        )
        await session.execute(delete(AttributeDefinition).where(owner, AttributeDefinition.key == key))
        report.warnings.append(f"{where}: attribute {key!r} removed (no longer in the seed)")
    return moved_down


def _keys_below(categories: list[dict[str, Any]]) -> frozenset[str]:
    """Every attribute key the seed gives a section's kinds, sectors and professions alike."""
    return frozenset(
        attribute["key"]
        for category in categories
        for node in (category, *category.get("children", []))
        for attribute in node.get("attributes", [])
    )


async def _drop_moved_down(
    session: AsyncSession, report: SeedReport, section: Section, keys: list[str]
) -> None:
    """A section's field that now belongs to some of its kinds only (real estate's rooms: homes, not land)
    goes from the ads of the kinds without it, or they could not be saved again ("attr_foreign").
    One statement per field."""
    # a profession's fields include its sector's
    sector = (
        select(Category.parent_id)
        .where(Category.id == Listing.category_id)
        .correlate(Listing)
        .scalar_subquery()
    )
    for key in keys:
        defined_here = (
            select(AttributeDefinition.id)
            .where(
                AttributeDefinition.key == key,
                or_(
                    AttributeDefinition.category_id == Listing.category_id,
                    AttributeDefinition.category_id == sector,
                ),
            )
            .correlate(Listing)
            .exists()
        )
        result = await session.execute(
            update(Listing)
            .where(Listing.section_id == section.id, Listing.attributes.has_key(key), not_(defined_here))
            .values(attributes=Listing.attributes - key)
        )
        if result.rowcount:
            report.warnings.append(
                f"section {section.key}: {result.rowcount} ads lost {key!r}, their kind has none"
            )


async def _drop_untaken_section_fields(
    session: AsyncSession, report: SeedReport, section: Section, category: Category, section_keys: set[str]
) -> None:
    """A section field a kind no longer takes goes from that kind's ads, as a field taken out does: an
    old part's mileage would otherwise still be filtered and counted where parts have no mileage. One
    statement per field (a seed runs at deploy), never one per ad."""
    if category.section_fields is None:
        return
    kind = or_(
        Listing.category_id == category.id,
        Listing.category_id.in_(select(Category.id).where(Category.parent_id == category.id)),
    )
    for key in sorted(section_keys - set(category.section_fields)):
        result = await session.execute(
            update(Listing)
            .where(kind, Listing.attributes.has_key(key))
            .values(attributes=Listing.attributes - key)
        )
        if result.rowcount:
            report.warnings.append(
                f"{section.key}/{category.slug['es']}: {result.rowcount} ads lost {key!r}, "
                "the kind takes it no more"
            )


async def _drop_retired_options(session: AsyncSession, report: SeedReport) -> None:
    """A value taken out of a list ("tipper" vans) goes from the ads too, for the same reason a field
    does: the ad could not be saved again with a value its field no longer knows. Run once the whole
    seed is in, so a profession that moved to another sector is judged by its new sector's lists.
    One statement per field (a seed runs at deploy), never one per ad."""
    lists = await session.scalars(
        select(AttributeDefinition).where(AttributeDefinition.type.in_(("enum", "multi_enum")))
    )
    for defn in lists.all():
        if defn.section_id is not None:
            listings: ColumnElement[bool] = Listing.section_id == defn.section_id
        else:  # a sector's fields are its professions' too
            listings = or_(
                Listing.category_id == defn.category_id,
                Listing.category_id.in_(select(Category.id).where(Category.parent_id == defn.category_id)),
            )
        where = f"attribute {defn.key} (#{defn.id})"
        values = [o["value"] for o in defn.options]
        key, field = defn.key, Listing.attributes[defn.key]
        if defn.type == "enum":
            stale = and_(listings, Listing.attributes.has_key(key), field.astext.not_in(values))
            result = await session.execute(
                update(Listing).where(stale).values(attributes=Listing.attributes - key)
            )
            count = result.rowcount
        else:  # keep the values still offered, drop the key when none is left; one statement
            offered = cast(values, JSONB)
            stale = and_(
                listings,
                func.jsonb_typeof(field) == "array",
                not_(field.op("<@")(offered)),
            )
            element = func.jsonb_array_elements(field).table_valued("value").alias("chosen")
            kept = (
                select(func.coalesce(func.jsonb_agg(element.c.value), cast([], JSONB)))
                .where(element.c.value.op("<@")(offered))
                .scalar_subquery()
            )
            fixed = case(
                (kept == cast([], JSONB), Listing.attributes - key),
                else_=func.jsonb_set(Listing.attributes, [key], kept),
            )
            result = await session.execute(update(Listing).where(stale).values(attributes=fixed))
            count = result.rowcount
        if count:
            report.warnings.append(f"{where}: {count} ads lost values no longer offered in {key!r}")


async def _find_category(
    session: AsyncSession, section: Section, slug_es: str, *, profession: bool
) -> Category | None:
    """Sectors and professions are looked up apart: the same word may name both (ganaderia)."""
    level = Category.parent_id.is_not(None) if profession else Category.parent_id.is_(None)
    return await session.scalar(
        select(Category).where(
            Category.section_id == section.id, level, Category.slug["es"].astext == slug_es
        )
    )


async def _apply_renames(session: AsyncSession, section: Section, categories: list[dict[str, Any]]) -> None:
    """Runs before any upsert of the section: a new category may take a slug an old one is giving up."""
    for sector in categories:
        for data, profession in [(sector, False), *((child, True) for child in sector.get("children", []))]:
            old = data.get("renamed_from")
            if not old:
                continue
            category = await _find_category(session, section, old, profession=profession)
            done = await _find_category(session, section, data["slug"]["es"], profession=profession)
            if category is not None and done is None:
                category.slug = data["slug"]
    await session.flush()


async def _upsert_category(
    session: AsyncSession,
    report: SeedReport,
    section: Section,
    parent: Category | None,
    data: dict[str, Any],
    sort: int,
    section_keys: set[str],
    slang: dict[str, dict[str, list[str]]],
) -> None:
    slug = _require_langs(data.get("slug"), f"category in {section.key}")
    where = f"category {slug['es']}"

    category = await _find_category(session, section, slug["es"], profession=parent is not None)
    if category is None:
        category = Category(section_id=section.id)
        session.add(category)
    category.parent_id = parent.id if parent else None
    category.slug = slug
    category.name = _require_langs(data.get("name"), where)
    # taken out as it is used, so a key that matches no category is reported instead of silently lost
    extra = slang.pop(f"{section.key}/{slug['es']}", {})
    category.synonyms, added = merge_words(data.get("synonyms", {}), extra)
    report.slang_words += added
    category.icon = data.get("icon")
    category.sort = data.get("sort", sort)
    category.is_enabled = data.get("is_enabled", True)
    category.asks_name = data.get("asks_name", False)
    category.pays_per_trip = data.get("pays_per_trip", False)
    category.request_kind_override = data.get("request_kind_override")
    if category.request_kind_override not in (None, *REQUEST_KIND_OVERRIDES):
        raise SeedError(f"{where}: unknown request_kind_override {category.request_kind_override!r}")
    category.open_for_posts = data.get("open_for_posts", True)
    category.section_fields = data.get("section_fields")
    unknown = sorted(set(category.section_fields or []) - section_keys)
    if unknown:
        raise SeedError(f"{where}: section_fields {unknown} are not fields of {section.key}")
    category.seo_text = data.get("seo_text", {})
    await session.flush()
    report.categories += 1
    await _drop_untaken_section_fields(session, report, section, category, section_keys)

    # the parent's fields are seeded before its professions, so a field moved up is already there
    parent_keys: frozenset[str] = frozenset()
    if parent is not None:
        of_parent = select(AttributeDefinition.key).where(AttributeDefinition.category_id == parent.id)
        parent_keys = frozenset((await session.scalars(of_parent)).all())
    for attribute in data.get("attributes", []):
        if attribute.get("key") in parent_keys:
            # a profession inherits its sector's fields: a second definition of one key would be ambiguous
            raise SeedError(f"{where}: attribute {attribute['key']!r} is already a field of its sector")
        if attribute.get("key") in section_keys:
            # both live in listings.attributes: one key, one meaning
            raise SeedError(f"{where}: attribute {attribute['key']!r} clashes with a tag of {section.key}")
        await _upsert_attribute(session, attribute, category=category)
        report.attributes += 1
    await _prune(
        session,
        report,
        AttributeDefinition.category_id == category.id,
        {a["key"] for a in data.get("attributes", [])},
        # a sector's attributes are inherited by its professions, so their ads carry them too
        or_(
            Listing.category_id == category.id,
            Listing.category_id.in_(select(Category.id).where(Category.parent_id == category.id)),
        ),
        where,
        # a field moved up to the sector or to the whole section keeps its values in the ads
        inherited=parent_keys | frozenset(section_keys),
    )

    # what an ad here must fill can only name fields that exist here
    taken = section_keys if category.section_fields is None else set(category.section_fields)
    known = taken | {a["key"] for a in data.get("attributes", [])}
    known |= parent_keys
    category.compare_by = data.get("compare_by")
    single_choices = {a["key"] for a in data.get("attributes", []) if a.get("type") == "enum"}
    if category.compare_by is not None and category.compare_by not in single_choices:
        # one value per ad, or an ad would sit in several groups at once
        raise SeedError(f"{where}: compare_by {category.compare_by!r} is not a single-choice field of it")
    required = data.get("required", [])
    if unknown := sorted(set(required) - known):
        raise SeedError(f"{where}: required {unknown} are not attributes of this category")
    category.required_attributes = list(dict.fromkeys(required))

    for i, child in enumerate(data.get("children", []), start=1):
        if parent is not None:
            raise SeedError(f"{where}: professions cannot have children (max depth is sector -> profession)")
        await _upsert_category(session, report, section, category, child, i, section_keys, slang)


def _with_field_sets(section: dict[str, Any]) -> dict[str, Any]:
    """A section's named sets of fields ("flat", "rent"), written once and named by each kind that has
    them (real estate: 33 kinds share ten sets), become those kinds' own attributes; the rest of the seed
    sees no difference. A kind's own attributes follow its sets'."""
    sets: dict[str, list[dict[str, Any]]] = section.get("field_sets", {})

    def expand(node: dict[str, Any]) -> dict[str, Any]:
        names = node.get("field_sets", [])
        if unknown := sorted(set(names) - set(sets)):
            raise SeedError(f"category {node['slug']['es']} of {section['key']}: no field sets {unknown}")
        attributes = [*(a for name in names for a in sets[name]), *node.get("attributes", [])]
        keys = [a["key"] for a in attributes]
        if twice := sorted({k for k in keys if keys.count(k) > 1}):
            raise SeedError(f"category {node['slug']['es']} of {section['key']}: {twice} given twice")
        expanded = {k: v for k, v in node.items() if k != "field_sets"}
        if attributes:
            expanded["attributes"] = attributes
        if "children" in node:
            expanded["children"] = [expand(child) for child in node["children"]]
        return expanded

    return {**section, "categories": [expand(c) for c in section.get("categories", [])]}


# option lists kept in files of their own, named by "options_ref" (one list of languages, not four copies)
OPTION_LISTS = {spoken_languages.REF: spoken_languages.spoken_languages}


def _with_option_lists(node: Any) -> Any:
    """Every attribute that names a shared list ("options_ref") gets that list as its options; the rest of
    the seed sees ordinary options."""
    if isinstance(node, list):
        return [_with_option_lists(item) for item in node]
    if not isinstance(node, dict):
        return node
    out = {key: _with_option_lists(value) for key, value in node.items()}
    if ref := out.pop("options_ref", None):
        if "options" in out:
            raise SeedError(f"attribute {out.get('key')}: options and options_ref both given")
        if ref not in OPTION_LISTS:
            raise SeedError(f"attribute {out.get('key')}: no option list {ref!r}")
        out["options"] = [dict(option) for option in OPTION_LISTS[ref]()]
    return out


def load_seed(path: Path = SEED_FILE) -> dict[str, Any]:
    """The seed as every reader needs it: shared option lists filled in, field sets already given to the
    kinds that name them."""
    data = _with_option_lists(json.loads(path.read_text(encoding="utf-8")))
    return {**data, "sections": [_with_field_sets(section) for section in data["sections"]]}


async def seed_taxonomy(session: AsyncSession, path: Path = SEED_FILE) -> SeedReport:
    data = await asyncio.to_thread(load_seed, path)
    slang = dict(await asyncio.to_thread(load_slang))
    report = SeedReport()

    for i, item in enumerate(data["sections"], start=1):
        section = await session.scalar(select(Section).where(Section.key == item["key"]))
        if section is None:
            section = Section(key=item["key"])
            session.add(section)
        section.slug = _require_langs(item.get("slug"), f"section {item['key']}")
        section.name = _require_langs(item.get("name"), f"section {item['key']}")
        section.is_enabled = item.get("is_enabled", True)
        section.kind = item.get("kind", "listings")
        if section.kind not in SECTION_KINDS:
            raise SeedError(f"section {item['key']}: unknown kind {section.kind!r}")
        section.sort = item.get("sort", i)
        section.home_strip = item.get("home_strip", False)
        section.request_kind = item.get("request_kind")
        if section.request_kind not in (None, *REQUEST_KINDS):
            raise SeedError(f"section {item['key']}: unknown request_kind {section.request_kind!r}")
        await session.flush()
        report.sections += 1

        # listing tags of the whole section ("for students", "temporary protection"...)
        section_keys = set()
        for attribute in item.get("attributes", []):
            await _upsert_attribute(session, attribute, section=section)
            section_keys.add(attribute["key"])
            report.attributes += 1
        moved_down = await _prune(
            session,
            report,
            AttributeDefinition.section_id == section.id,
            section_keys,
            Listing.section_id == section.id,
            f"section {section.key}",
            below=_keys_below(item.get("categories", [])),
        )

        await _apply_renames(session, section, item.get("categories", []))
        for j, category in enumerate(item.get("categories", []), start=1):
            await _upsert_category(session, report, section, None, category, j, section_keys, slang)
        await session.flush()
        await _drop_moved_down(session, report, section, moved_down)

    for unused in sorted(slang):
        report.warnings.append(f"search_slang.json: no category {unused!r}")

    await session.flush()
    await _drop_retired_options(session, report)

    await session.commit()
    return report
