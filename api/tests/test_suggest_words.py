"""How word hints are ordered: the visitor's language first, the category a phrase names, totals once."""

from app.search.suggest import _words, with_children
from app.search.text import normalize
from app.search.understanding import CategoryEntry, Dictionary, SectionEntry

JOBS = SectionEntry(1, "empleo", {"es": "empleo", "en": "jobs"}, {"es": "Empleo", "en": "Jobs"})


def entry(id_: int, name: dict[str, str], parent: int | None = None, is_name: bool = True) -> CategoryEntry:
    slug = {lang: f"c{id_}" for lang in name}
    return CategoryEntry(id_, 1, "empleo", parent, slug, name, is_name)


def dictionary(phrases: list[tuple[str, str, CategoryEntry]]) -> Dictionary:
    """(language, phrase as written, the category it leads to), in the order the seeds write them."""
    d = Dictionary({}, {}, {}, "1", 0.0, sections={1: JOBS})
    langs: dict[str, set[str]] = {}
    for lang, written, e in phrases:
        phrase = normalize(written)
        d.categories.setdefault(phrase, []).append(e)
        d.by_category_id.setdefault(e.id, e)
        d.display.setdefault(phrase, written)
        d.phrase_order.setdefault(phrase, len(d.phrase_order))
        langs.setdefault(phrase, set()).add(lang)
    d.phrase_langs = {p: frozenset(ls) for p, ls in langs.items()}
    return d


COOK = entry(1, {"en": "Cook", "es": "Cocinero"})
COURIER_LEAD = entry(2, {"es": "Coordinador de reparto", "en": "Delivery coordinator"})


def test_the_visitors_own_language_comes_first_even_with_fewer_ads() -> None:
    d = dictionary([("en", "Cook", COOK), ("es", "Coordinador de reparto", COURIER_LEAD)])
    totals = {COOK.id: 5, COURIER_LEAD.id: 40}
    assert [w.text for w in _words(d, "coo", totals, "en")] == ["Cook", "Coordinador de reparto"]
    # a Spanish visitor gets the Spanish word first; the English one still shows
    assert [w.text for w in _words(d, "coo", totals, "es")] == ["Coordinador de reparto", "Cook"]


def test_a_phrase_two_categories_share_leads_to_the_one_it_names() -> None:
    caravans = entry(3, {"es": "Caravanas"})
    trailers = entry(4, {"es": "Remolques"})
    d = dictionary(
        [
            ("fr", "camping-car", entry(4, {"es": "Remolques"}, is_name=False)),
            ("fr", "camping-car", entry(3, {"es": "Caravanas"})),
        ]
    )
    words = _words(d, "camp", {caravans.id: 1, trailers.id: 99}, "fr")
    assert [(w.text, w.category) for w in words] == [("camping-car", "Caravanas")]


def test_a_sector_counts_its_professions_ads_too() -> None:
    sector = entry(10, {"es": "Hostelería"})
    cook = entry(11, {"es": "Cocinero"}, parent=10)
    waiter = entry(12, {"es": "Camarero"}, parent=10)
    d = dictionary(
        [("es", n["es"], e) for e, n in ((sector, sector.name), (cook, cook.name), (waiter, waiter.name))]
    )
    assert with_children(d, {10: 1, 11: 2, 12: 3}) == {10: 6, 11: 2, 12: 3}
