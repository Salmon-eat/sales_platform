"""Data checks for seeds/ that run in CI without a database."""

import json
from collections import Counter

from app.core.slug import slugify
from app.importers.locations import OVERRIDES_FILE, REGIONS_FILE
from app.importers.taxonomy import ATTRIBUTE_TYPES, load_seed
from app.models.i18n import LANGS

SLUG_RE = r"^[a-z0-9]+(-[a-z0-9]+)*$"


def _walk(categories, parent=None):  # noqa: ANN001, ANN202
    for category in categories:
        yield category, parent
        yield from _walk(category.get("children", []), category)


def test_taxonomy_translations_and_slugs() -> None:
    import re

    data = load_seed()
    for section in data["sections"]:
        assert set(section["slug"]) == set(LANGS) and set(section["name"]) == set(LANGS)
        seen = {lang: Counter() for lang in LANGS}
        for category, parent in _walk(section["categories"]):
            where = category["slug"].get("es")
            assert all(category["slug"].get(lang) for lang in LANGS), f"{where}: slug translations"
            assert all(category["name"].get(lang) for lang in LANGS), f"{where}: name translations"
            for lang in LANGS:
                assert re.match(SLUG_RE, category["slug"][lang]), f"{where}: bad {lang} slug"
                seen[lang][category["slug"][lang]] += 1
            assert parent is None or not category.get("children"), f"{where}: too deep"
            for attr in category.get("attributes", []):
                assert attr["type"] in ATTRIBUTE_TYPES
                assert all(attr["label"].get(lang) for lang in LANGS)
                for option in attr.get("options", []):
                    assert all(option["label"].get(lang) for lang in LANGS), (
                        f"{attr['key']}.{option['value']}"
                    )
        duplicates = {lang: [s for s, n in c.items() if n > 1] for lang, c in seen.items()}
        assert not any(duplicates.values()), f"duplicate slugs in {section['key']}: {duplicates}"


def test_category_slugs_do_not_clash_with_regions() -> None:
    regions = json.loads(REGIONS_FILE.read_text(encoding="utf-8"))
    region_slugs = {f"comunidad-{c['slug']}" for c in regions["comunidades"]} | {
        f"provincia-{p['slug']}" for p in regions["provincias"]
    }
    category_slugs = {
        slug
        for section in load_seed()["sections"]
        for category, _ in _walk(section["categories"])
        for slug in category["slug"].values()
    }
    assert not category_slugs & region_slugs


def test_regions_are_complete() -> None:
    regions = json.loads(REGIONS_FILE.read_text(encoding="utf-8"))
    assert len(regions["comunidades"]) == 19
    assert len(regions["provincias"]) == 52
    for item in regions["comunidades"] + regions["provincias"]:
        assert all(item["names"].get(lang) for lang in LANGS), item["code"]
        assert slugify(item["slug"]) == item["slug"]


def test_overrides_are_well_formed() -> None:
    overrides = json.loads(OVERRIDES_FILE.read_text(encoding="utf-8"))["municipios"]
    for code, override in overrides.items():
        if code.startswith("_"):
            continue
        assert len(code) == 5 and code.isdigit(), code
        assert override.get("expect"), f"{code}: 'expect' guards against a wrong INE code"
        assert set(override) <= {"expect", "es", "en", "uk", "ru", "aliases", "geonames_id", "coords_near"}


def test_required_fields_name_attributes_of_their_category() -> None:
    """A category can only require a field it has: the section's, its sector's or its own."""
    data = load_seed()
    for section in data["sections"]:
        section_keys = {a["key"] for a in section.get("attributes", [])}
        for category, parent in _walk(section["categories"]):
            known = section_keys | {a["key"] for a in category.get("attributes", [])}
            if parent:
                known |= {a["key"] for a in parent.get("attributes", [])}
            unknown = set(category.get("required", [])) - known
            assert not unknown, f"{category['slug']['es']}: requires unknown {sorted(unknown)}"


def test_cars_and_flats_ask_for_their_key_facts() -> None:
    """Phase 2 acceptance posts a car and a flat: these must not go out without the facts people filter by."""
    data = load_seed()
    sections = {s["key"]: s for s in data["sections"]}
    cars = next(c for c in sections["motor"]["categories"] if c["slug"]["es"] == "coches")
    assert {"brand", "year", "km", "fuel", "gearbox"} <= set(cars["required"])
    spare_parts = next(c for c in sections["motor"]["categories"] if c["slug"]["es"] == "recambios")
    # a spare part has no year or mileage; its own condition is asked of every one (master spec 1.2)
    assert spare_parts.get("required") == ["part_condition"]
    # brakes are compared with brakes, not with tyres (the compare endpoint reads it)
    assert spare_parts.get("compare_by") == "part_kind"
    operation = next(a for a in sections["inmobiliaria"]["attributes"] if a["key"] == "operation")
    assert operation.get("required") is True


def test_every_page_text_exists_in_every_language() -> None:
    """A missing language silently shows the Spanish text (en and ru lacked eight pages until 2026-12)."""
    from app.importers.content import SEED_FILE

    blocks = json.loads(SEED_FILE.read_text(encoding="utf-8"))["blocks"]
    for key, langs in blocks.items():
        assert set(langs) == set(LANGS), f"{key}: missing {sorted(set(LANGS) - set(langs))}"
        shapes = {lang: sorted(value.get("data", {})) for lang, value in langs.items()}
        assert len({tuple(s) for s in shapes.values()}) == 1, f"{key}: data fields differ {shapes}"


def test_other_seeds_name_only_sections_and_categories_that_exist() -> None:
    """A removed section must leave no words or demo ads behind (five sections went on 2026-12-03)."""
    from app.importers.ads_demo import SEED_FILE as ADS_FILE
    from app.importers.taxonomy import SLANG_FILE

    known = {
        (section["key"], category["slug"]["es"])
        for section in load_seed()["sections"]
        for category, _ in _walk(section["categories"])
    }
    slang = json.loads(SLANG_FILE.read_text(encoding="utf-8"))["categories"]
    assert not [key for key in slang if tuple(key.split("/", 1)) not in known]
    ads = json.loads(ADS_FILE.read_text(encoding="utf-8"))["ads"]
    assert not [(ad["section"], ad["category"]) for ad in ads if (ad["section"], ad["category"]) not in known]


def test_transport_vacancies_say_which_licence_they_need() -> None:
    """Every profession of the transport sector inherits the licence class (EMP-003)."""
    jobs = next(s for s in load_seed()["sections"] if s["key"] == "empleo")
    transport = next(c for c in jobs["categories"] if c["slug"]["es"] == "transporte")
    licence = next(a for a in transport["attributes"] if a["key"] == "licence_class")
    # the client's ten classes (2026-12-08); the first four are the ones ads already carry
    values = [o["value"] for o in licence["options"]]
    assert values == ["b", "be", "c1", "c1e", "c", "ce", "d1", "d1e", "d", "de"]
    assert licence["type"] == "multi_enum"


def test_vehicles_carry_their_specs() -> None:
    """The client's Motor spec (2026-12-10): what every vehicle has lives on the section, each of the nine
    kinds adds its own type and fields, and equipment is searched as "has all of the chosen extras"."""
    motor = next(s for s in load_seed()["sections"] if s["key"] == "motor")
    common = {a["key"] for a in motor["attributes"]}
    assert {"year", "km", "fuel", "gearbox", "power_cv", "engine_cc", "colour", "dgt_label"} <= common
    assert [c["slug"]["es"] for c in motor["categories"]] == [
        "coches",
        "furgonetas",
        "camiones",
        "motos",
        "remolques",
        "caravanas-y-autocaravanas",
        "maquinaria-agricola",
        "maquinaria-industrial",
        "recambios",
    ]
    keys = {c["slug"]["es"]: {a["key"] for a in c.get("attributes", [])} for c in motor["categories"]}
    assert {"brand", "body", "doors", "seats"} <= keys["coches"]
    assert {"brand", "van_body", "seats"} <= keys["furgonetas"]
    assert "doors" not in keys["motos"]
    for kind in keys.values():
        assert not kind & common, "one key, one meaning: a kind does not repeat a section field"
    equipment = [a for c in motor["categories"] for a in c["attributes"] if a["key"].startswith("eq_")]
    assert equipment and all(a["type"] == "multi_enum" and a.get("match_all") for a in equipment)


def test_drivers_fields_live_on_the_transport_sector() -> None:
    """Every speciality of the drivers' search inherits the driver's fields (client spec, 2026-12-08)."""
    jobs = next(s for s in load_seed()["sections"] if s["key"] == "empleo")
    transport = next(c for c in jobs["categories"] if c["slug"]["es"] == "transporte")
    keys = {a["key"] for a in transport["attributes"]}
    assert {"adr", "cap_95", "route_scope", "route_countries", "weeks_on_off", "crew", "pay_extras"} <= keys
    for profession in transport["children"]:
        assert not keys & {a["key"] for a in profession.get("attributes", [])}, profession["slug"]["es"]
    assert len(transport["children"]) >= 36
