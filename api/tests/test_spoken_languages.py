"""One list of the languages people speak: the client's 20 in their order, every field that picks a
language gets exactly that list, and a broken reference stops the seed."""

import json

import pytest

from app.core.spoken_languages import CATALOG_FILE, spoken_codes, spoken_languages
from app.importers.taxonomy import SeedError, _with_option_lists, load_seed
from app.models.i18n import LANGS

CLIENT_ORDER = [
    "es", "en", "ca", "ca-valencia", "fr", "uk", "ro", "ru", "ar", "de",
    "pt", "it", "pl", "bg", "nl", "zh", "gl", "eu", "lt", "ur",
]  # fmt: skip
LANGUAGE_FIELDS = {"team_language", "service_language", "source_language", "target_language"}


def test_the_catalog_is_the_clients_list_in_every_site_language():
    assert [e["value"] for e in spoken_languages()] == CLIENT_ORDER
    for entry in spoken_languages():
        assert all(entry["label"][lang] and entry["name"][lang] for lang in LANGS), entry["value"]
    assert spoken_languages()[16]["name"]["es"] == "Gallego"
    # the ten keys stored before the list grew are all still there
    assert {"es", "en", "pt", "fr", "de", "ru", "uk", "ro", "pl", "it"} <= spoken_codes()


def test_every_language_field_of_the_seed_gets_the_whole_list():
    found: list[list[str]] = []

    def walk(node):
        if isinstance(node, dict):
            if node.get("key") in LANGUAGE_FIELDS and "options" in node:
                found.append([o["value"] for o in node["options"]])
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(load_seed())
    assert found and all(values == CLIENT_ORDER for values in found)
    # written once: the seed file itself names the list instead of copying it
    raw = json.loads((CATALOG_FILE.parent / "taxonomy.json").read_text(encoding="utf-8"))
    assert "Ucraniano" not in json.dumps(raw, ensure_ascii=False)


def test_a_bad_reference_stops_the_seed():
    with pytest.raises(SeedError, match="no option list"):
        _with_option_lists({"key": "x", "options_ref": "nope"})
    with pytest.raises(SeedError, match="both given"):
        _with_option_lists({"key": "x", "options_ref": "spoken_languages", "options": []})
