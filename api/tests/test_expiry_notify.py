from datetime import UTC, datetime
from types import SimpleNamespace

from app.models.i18n import LANGS
from app.services.expiry_notify import BODY, DATE, SUBJECT, message_for, title_of


def _ad(id_: int, title: str, day: int, lang: str = "es") -> SimpleNamespace:
    return SimpleNamespace(
        id=id_,
        original_lang=lang,
        translations=[SimpleNamespace(lang="en", title="Other"), SimpleNamespace(lang=lang, title=title)],
        expires_at=datetime(2026, 12, day, 9, tzinfo=UTC),
    )


def test_every_language_has_its_texts() -> None:
    assert set(SUBJECT) == set(BODY) == set(DATE) == set(LANGS)


def test_the_title_is_the_one_the_author_wrote() -> None:
    assert title_of(_ad(1, "Seat León", 5, lang="es")) == "Seat León"
    assert title_of(SimpleNamespace(id=7, original_lang="es", translations=[])) == "#7"


def test_one_message_lists_every_ad_by_its_end_date_with_a_link_to_the_ads() -> None:
    subject, body = message_for("uk", [_ad(1, "Квартира", 6, "uk"), _ad(2, "Диван", 4, "uk")])
    assert subject == SUBJECT["uk"]
    assert body.index("Диван (04.12)") < body.index("Квартира (06.12)")
    assert "/ua/kabinet?tab=ads" in body
