from collections import defaultdict
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from app.models import Category
from app.services import taxonomy


async def test_a_section_without_a_newer_language_falls_back_to_spanish() -> None:
    """Production kept a disabled section from before pt/fr/de, and /taxonomy?lang=de answered 500."""
    old = SimpleNamespace(
        id=3,
        key="vivienda",
        slug={"es": "vivienda", "uk": "zhytlo"},
        name={"es": "Vivienda"},
        is_enabled=False,
        kind="listings",
    )
    flat = Category(
        id=99,
        section_id=3,
        parent_id=None,
        slug={"es": "pisos"},
        name={"es": "Pisos"},
        icon=None,
        synonyms={},
        extra_synonyms={},
        required_attributes=[],
        asks_name=False,
        open_for_posts=True,
    )
    children = defaultdict(list, {None: [flat]})
    loaded = ([old], children, defaultdict(list), defaultdict(list))
    with patch.object(taxonomy, "_load", AsyncMock(return_value=loaded)):
        out = await taxonomy.build_taxonomy(None, "de")  # type: ignore[arg-type]
    assert out.sections[0].slug == "vivienda"
    assert out.sections[0].categories[0].slug == "pisos"


async def test_a_category_offers_every_word_that_means_it_to_the_quick_filter() -> None:
    """Names, seeded synonyms and approved slang, in every language, each spelling once."""
    section = SimpleNamespace(
        id=1, key="empleo", slug={"es": "empleo"}, name={"es": "Empleo"}, is_enabled=True, kind="listings"
    )
    reefer = Category(
        id=7,
        section_id=1,
        parent_id=None,
        slug={"es": "frigorificos"},
        name={"es": "Frigoríficos", "uk": "Рефрижератори"},
        icon=None,
        synonyms={"es": ["frigorífico", "frigoríficos"], "uk": ["реф"]},
        extra_synonyms={"ru": ["рефка"]},
        required_attributes=[],
        asks_name=False,
        open_for_posts=True,
    )
    loaded = ([section], defaultdict(list, {None: [reefer]}), defaultdict(list), defaultdict(list))
    with patch.object(taxonomy, "_load", AsyncMock(return_value=loaded)):
        out = await taxonomy.build_taxonomy(None, "uk")  # type: ignore[arg-type]
    words = out.sections[0].categories[0].search_words
    assert words == ["Frigoríficos", "Рефрижератори", "frigorífico", "реф", "рефка"]
