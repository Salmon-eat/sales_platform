"""The one letter layout: safe with any text, complete in every language, the same in HTML and plain text."""

from types import SimpleNamespace

from sqlalchemy import select

from app.models import Email
from app.models.enums import UserRole
from app.models.i18n import LANGS
from app.services import event_letters
from app.services.letter_samples import EVENT_PAYLOADS, KINDS, PLAIN
from app.services.letters import Button, Item, Letter, absolute, render
from app.services.searches import _money


def _letter(**fields: object) -> Letter:
    base: dict[str, object] = {"lang": "uk", "subject": "Тема", "title": "Заголовок"}
    return Letter(**(base | fields))  # type: ignore[arg-type]


def test_text_from_people_cannot_break_out_of_the_html() -> None:
    letter = render(
        _letter(
            title="<script>alert(1)</script>",
            items=(Item(title="<b>Van</b>", meta="a & b", url='https://x.test/"onmouseover="x'),),
        )
    )
    assert "<script>" not in letter.html and "&lt;script&gt;" in letter.html
    assert "<b>Van</b>" not in letter.html
    assert '"onmouseover="' not in letter.html
    # the plain copy is plain: nothing to escape there
    assert "<script>alert(1)</script>" in letter.text


def test_the_plain_copy_carries_everything_needed_without_html() -> None:
    letter = render(
        _letter(
            code="684696",
            code_note="Код дійсний 10 хвилин.",
            items=(Item(title="Квартира", meta="900 €", url="https://site.test/ua/a-1"),),
            button=Button("Відкрити", "https://site.test/ua/kabinet"),
            notes=("Нікому не передавайте код.",),
        )
    )
    for part in (
        "684696",
        "Код дійсний",
        "Квартира — 900 €",
        "https://site.test/ua/a-1",
        "Відкрити: https://site.test/ua/kabinet",
        "Нікому",
        "support@",
    ):
        assert part in letter.text


def test_a_site_path_becomes_a_full_address_and_a_full_one_stays() -> None:
    assert absolute("/media/2026/12/a.jpg").endswith("/media/2026/12/a.jpg")
    assert absolute("/media/a.jpg").startswith("http")
    assert absolute("https://cdn.test/a.jpg") == "https://cdn.test/a.jpg"
    assert absolute(None) is None


def test_every_letter_is_written_in_every_language() -> None:
    assert set(PLAIN) | {"new_ads"} | set(EVENT_PAYLOADS) == set(KINDS)
    # every queued kind has a sample, except campaigns: their text is the team's, previewed on their own page
    assert set(EVENT_PAYLOADS) == set(event_letters.KINDS) - {"campaign"} == set(event_letters.EDITABLE)
    builders = {
        **PLAIN,
        **{
            k: (lambda lang, k=k: event_letters.KINDS[k].build(lang, EVENT_PAYLOADS[k], None))
            for k in EVENT_PAYLOADS
        },
    }
    for kind, build in builders.items():
        for lang in LANGS:
            letter = build(lang)
            assert letter.subject and letter.title, (kind, lang)
            assert "\n" not in letter.subject, (kind, lang)
            assert render(letter).html.startswith("<!DOCTYPE html>"), (kind, lang)


async def test_the_team_sees_each_letter_and_gets_a_test_copy_only_itself(api, db, login, letters) -> None:
    manager = await login.user(UserRole.MANAGER, email="team@example.com")
    headers = await login.headers(manager)

    shown = await api.get("/v1/admin/letters/code", params={"lang": "uk"}, headers=headers)
    assert shown.status_code == 200 and "684696" in shown.json()["html"]
    assert (
        await api.get("/v1/admin/letters/new_ads", params={"lang": "es"}, headers=headers)
    ).status_code == 200

    test = await api.post("/v1/admin/letters/messages/test", params={"lang": "en"}, headers=headers)
    assert test.json() == {"sent_to": "team@example.com"}
    assert [(to, subject) for to, subject, _ in letters] == [
        ("team@example.com", "You have 2 new messages on Citobazar")
    ]
    # the test copy is in the history like any letter
    row = await db.scalar(select(Email).where(Email.to_email == "team@example.com"))
    assert (row.kind, row.status) == ("messages", "sent")


async def test_a_visitor_cannot_open_the_letters(api, login) -> None:
    visitor = await login.user()
    answer = await api.get(
        "/v1/admin/letters/code", params={"lang": "es"}, headers=await login.headers(visitor)
    )
    assert answer.status_code in (401, 403)


def test_a_line_without_a_photo_spans_the_photo_column_too() -> None:
    html = render(_letter(items=(Item(title="A", photo="/media/a.jpg"), Item(title="B")))).html
    assert html.count('colspan="2"') == 1


def test_a_price_keeps_its_period_and_a_pay_its_range() -> None:
    def card(**fields: object) -> SimpleNamespace:
        empty = dict.fromkeys(("price", "price_period", "salary_min", "salary_max", "salary_period"))
        return SimpleNamespace(**(empty | fields))

    assert _money(card(price=100, price_period="day"), "uk") == "100 €/день"
    assert _money(card(price=189000), "es") == "189.000 €"
    assert _money(card(salary_min=1800, salary_max=2400, salary_period="month"), "en") == "1800–2400 €/mo"
    assert _money(card(salary_max=2400, salary_period="month"), "es") == "≤ 2400 €/mes"
    assert _money(card(salary_min=0, salary_max=2400, salary_period="month"), "es") == "≤ 2400 €/mes"
    assert _money(card(), "uk") == ""
