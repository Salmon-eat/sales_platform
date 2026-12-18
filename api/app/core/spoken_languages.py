"""The languages people speak (seeds/spoken_languages.json): one list, in the client's order, for every
field that picks one (a team's language, a service's, a translation's two ends, a CV). Adding a language
is one entry in that file; nothing else names them.

Not to be confused with the site's own languages (app.models.i18n.LANGS): a person may speak Urdu on a
site they read in Spanish.
"""

import json
from functools import cache
from pathlib import Path
from typing import Any

from app.models.i18n import LANGS

CATALOG_FILE = Path(__file__).resolve().parents[2] / "seeds" / "spoken_languages.json"
# the name taxonomy attributes use to take this list: "options_ref": "spoken_languages"
REF = "spoken_languages"


class CatalogError(ValueError):
    pass


@cache
def spoken_languages() -> tuple[dict[str, Any], ...]:
    """Each language as {"value", "label", "name"}: label is the form after "we speak" (Ukrainian and
    Russian say it differently from the bare name), name the language itself, both in every site
    language. Checked once when first read: a broken file stops the seed and the API, not a page."""
    entries = json.loads(CATALOG_FILE.read_text(encoding="utf-8"))["languages"]
    values = [e.get("value") for e in entries]
    if len(set(values)) != len(values) or not all(values):
        raise CatalogError(f"{CATALOG_FILE.name}: every language needs its own value")
    for entry in entries:
        for field in ("label", "name"):
            if missing := [lang for lang in LANGS if not (entry.get(field) or {}).get(lang)]:
                raise CatalogError(f"{CATALOG_FILE.name}: {entry['value']} has no {field} in {missing}")
    return tuple(entries)


@cache
def spoken_codes() -> frozenset[str]:
    return frozenset(e["value"] for e in spoken_languages())
