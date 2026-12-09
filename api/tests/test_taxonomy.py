from collections import defaultdict
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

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
    flat = SimpleNamespace(
        id=99,
        section_id=3,
        parent_id=None,
        slug={"es": "pisos"},
        name={"es": "Pisos"},
        icon=None,
        synonyms={},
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
