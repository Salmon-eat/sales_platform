from typing import Any, Literal, get_args

# Internal codes are ISO 639-1 ("uk" = Ukrainian); the website shows Ukrainian under /ua/.
# The order is the fallback order when a text is missing in the visitor's language.
Lang = Literal["es", "en", "pt", "fr", "de", "uk", "ru"]
LANGS: tuple[str, ...] = get_args(Lang)
DEFAULT_LANG = "es"


THOUSANDS = {"es": ".", "en": ",", "pt": " ", "fr": " ", "de": ".", "uk": " ", "ru": " "}


def url_prefix(lang: str) -> str:
    """The language segment of a site address: Ukrainian is /ua/, the others use their own code."""
    return "ua" if lang == "uk" else lang


def tr(value: dict[str, Any] | None, lang: str) -> Any:
    """Pick a translation with the spec's fallback: the requested language, then Spanish."""
    if not value:
        return None
    return value.get(lang) or value.get(DEFAULT_LANG) or next(iter(value.values()), None)


def format_number(value: int, lang: str) -> str:
    """189000 -> "189.000" (es), "189,000" (en), "189 000" (pt, fr, uk, ru). Years stay as they are."""
    if value < 10_000:
        return str(value)
    return f"{value:,}".replace(",", THOUSANDS.get(lang, " "))
