"""Event letters: queued with the event, sent once by the worker, written down in the history."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update

from app.models import ApplicationMessage, Email, Plan, Subscription
from app.models.enums import UserRole
from app.models.i18n import LANGS
from app.services import companies, event_letters, event_notices, outbox, payments
from app.services.letter_samples import EVENT_PAYLOADS


async def _emails(db, kind: str | None = None) -> list[Email]:
    query = select(Email).order_by(Email.id)
    if kind:
        query = query.where(Email.kind == kind)
    return list(await db.scalars(query))


async def _due_now(db) -> None:
    await db.execute(update(Email).values(next_at=datetime.now(UTC) - timedelta(seconds=1)))


def test_every_event_letter_has_its_words_in_every_language() -> None:
    for kind, texts in event_letters.TEXTS.items():
        assert set(texts) == set(LANGS), kind
        for lang in LANGS:
            letter = event_letters.KINDS[kind].build(lang, EVENT_PAYLOADS[kind], None)
            assert letter.kind == kind and letter.subject and letter.button, (kind, lang)
            assert "{" not in letter.subject + letter.title + letter.paragraphs[0], (kind, lang)


def test_the_teams_wording_replaces_ours_field_by_field() -> None:
    letter = event_letters.ad_rejected("uk", {"title": "Диван"}, {"title": "Виправте, будь ласка"})
    assert letter.title == "Виправте, будь ласка"
    assert letter.subject == "Оголошення потрібно виправити: Диван"


def test_a_receipt_shows_the_sum_the_way_people_write_it() -> None:
    letter = event_letters.payment_ok("uk", EVENT_PAYLOADS["payment_ok"], None)
    assert ("Сума", "4,99 €") in letter.facts and ("Термін", "7 дн.") in letter.facts
    assert event_letters.money(1999, "en") == "19.99 €"


def test_support_writes_from_its_own_address_so_people_can_answer() -> None:
    letter = event_letters.support_reply("es", {"number": 7, "text": "Hola", "token": "abc"}, None)
    assert letter.sender == "support"
    assert letter.button is not None and letter.button.url.endswith("/es?support=abc")


async def test_a_payment_queues_one_receipt_even_if_the_callback_comes_twice(
    db, make, login, letters
) -> None:
    buyer = await login.user()
    order = await make.order(buyer, await make.listing(buyer))
    await payments.mark_paid(db, order, "manual")
    await payments.mark_paid(db, order, "manual")
    [row] = await _emails(db, "payment_ok")
    assert (row.status, row.user_id, row.ref) == ("queued", buyer.id, f"order:{order.id}")

    assert await outbox.send_due(db) == 1
    await db.refresh(row)
    assert (row.status, row.to_email, row.attempts) == ("sent", buyer.email, 1)
    assert [to for to, _, _ in letters] == [buyer.email]
    assert await outbox.send_due(db) == 0  # sent once


async def test_moderation_tells_the_author_about_both_outcomes(api, db, make, login, letters) -> None:
    author = await login.user()
    published = await make.listing(author, status="pending")
    refused = await make.listing(author, status="pending")
    moderator = await login.user(UserRole.MODERATOR)
    headers = await login.headers(moderator)
    assert (
        await api.post(f"/v1/admin/moderation/{published.id}/approve", headers=headers)
    ).status_code == 200
    answer = await api.post(
        f"/v1/admin/moderation/{refused.id}/reject",
        json={"reason": "duplicate", "note": None},
        headers=headers,
    )
    assert answer.status_code == 200, answer.text
    rows = await _emails(db)
    assert [(r.kind, r.payload["title"]) for r in rows] == [
        ("ad_published", "Test ad"),
        ("ad_rejected", "Test ad"),
    ]
    assert rows[0].payload["url"].startswith("/") and str(published.id) in rows[0].payload["url"]


async def test_a_firm_hears_when_its_page_is_published_and_when_it_is_verified(db, make, login) -> None:
    owner = await login.user()
    staff = await login.user()
    firm = await make.company(owner, status="pending")
    await companies.approve(db, firm.id, staff)
    await companies.set_verified(db, firm.id, True)
    await companies.set_verified(db, firm.id, True)  # confirming it again is no news
    await companies.set_verified(db, firm.id, False)  # taking the check back sends nothing
    assert [r.kind for r in await _emails(db)] == ["company_approved", "company_verified"]
    assert (await _emails(db))[0].payload["slug"] == firm.slug


async def test_a_notice_the_person_switched_off_is_skipped_a_receipt_is_not(db, make, login, letters) -> None:
    person = await login.user(notify_email=False)
    await outbox.queue(db, "job_response", person, {"title": "Chófer", "name": "Ana"}, ref="t:1")
    await outbox.queue(db, "payment_ok", person, EVENT_PAYLOADS["payment_ok"], ref="t:2")
    await outbox.send_due(db)
    assert [(r.kind, r.status) for r in await _emails(db)] == [
        ("job_response", "skipped"),
        ("payment_ok", "sent"),
    ]
    assert len(letters) == 1


async def test_a_refused_letter_is_tried_again_then_given_up(db, make, login, monkeypatch) -> None:
    from app.services import mail

    async def refused(*_args, **_kwargs):
        return "HTTP 500"

    monkeypatch.setattr(mail, "try_send", refused)
    person = await login.user()
    await outbox.queue(db, "payment_ok", person, EVENT_PAYLOADS["payment_ok"], ref="t:3")
    for _ in range(outbox.MAX_ATTEMPTS):
        await _due_now(db)
        await outbox.send_due(db)
    [row] = await _emails(db)
    assert (row.status, row.attempts, row.error) == ("failed", outbox.MAX_ATTEMPTS, "HTTP 500")


async def test_a_burst_of_support_answers_makes_one_letter_a_while_later(db, make, login) -> None:
    visitor = await login.user()
    listing = await make.listing(None)
    application = await make.application(listing, visitor)
    application.chat_token = "tok"
    for text in ("Hola", "Un momento", "Ya está"):
        message = ApplicationMessage(application_id=application.id, author="staff", text=text)
        db.add(message)
        await db.flush()
        await event_notices.support_replied(db, application, message)
    [row] = await _emails(db, "support_reply")
    assert row.payload == {"number": application.id, "text": "Hola", "token": "tok"}
    assert row.next_at > datetime.now(UTC) + timedelta(minutes=2)


async def test_an_answer_to_a_persons_vacancy_tells_its_author(db, make, login) -> None:
    author = await login.user()
    vacancy = await make.listing(author, category=await make.profession())
    candidate = await login.user()
    application = await make.application(vacancy, candidate)
    await event_notices.vacancy_answered(db, application, vacancy)
    [row] = await _emails(db, "job_response")
    assert (row.user_id, row.payload) == (author.id, {"title": "Test ad", "name": "Ana Candidate"})


async def test_a_plan_ending_soon_is_announced_once_per_end_date(db, make, login) -> None:
    person = await login.user()
    plan = await db.scalar(select(Plan).limit(1))
    today = datetime.now(UTC).date()
    sub = Subscription(user_id=person.id, plan_id=plan.id, starts_on=today, ends_on=today + timedelta(days=5))
    db.add(sub)
    await db.flush()
    assert await event_notices.subscriptions_ending(db, today) == 1
    assert await event_notices.subscriptions_ending(db, today) == 0
    sub.ends_on = today + timedelta(days=6)  # extended: a new end, a new reminder
    await db.flush()
    await event_notices.subscriptions_ending(db, today)
    rows = await _emails(db, "subscription_ending")
    assert [r.payload["ends_on"] for r in rows] == [
        str(today + timedelta(days=5)),
        str(today + timedelta(days=6)),
    ]


async def test_a_signed_in_visitors_chat_brings_the_teams_reply_by_email(api, db, login) -> None:
    visitor = await login.user()
    started = await api.post(
        "/v1/applications",
        json={"name": "Olena", "lang": "uk", "comment": "Привіт", "consent": True, "channel": "chat"},
    )
    token = started.json()["chat_token"]
    claimed = await api.post(f"/v1/account/support-chat/{token}", headers=await login.headers(visitor))
    assert claimed.status_code == 204
    # somebody else holding the token cannot take the chat over
    other = await login.user()
    await api.post(f"/v1/account/support-chat/{token}", headers=await login.headers(other))

    manager = await login.user(UserRole.MANAGER)
    application_id = started.json()["id"]
    answer = await api.post(
        f"/v1/admin/applications/{application_id}/messages",
        json={"text": "Добрий день!"},
        headers=await login.headers(manager),
    )
    assert answer.status_code == 200, answer.text
    [row] = await _emails(db, "support_reply")
    assert (row.user_id, row.payload["token"]) == (visitor.id, token)


async def test_an_answer_from_the_public_form_tells_the_vacancys_author(api, db, make, login) -> None:
    author = await login.user()
    vacancy = await make.listing(author, category=await make.profession())
    form = {"name": "Ana", "phone": "+34600222333", "lang": "es", "listing_id": vacancy.id, "consent": True}
    assert (await api.post("/v1/applications", json=form)).status_code == 201
    assert (await api.post("/v1/applications", json=form)).status_code == 201  # a repeat: no second letter
    [row] = await _emails(db, "job_response")
    assert (row.user_id, row.payload["name"]) == (author.id, "Ana")


async def test_a_sent_letter_keeps_no_personal_data_and_erasure_drops_waiting_ones(
    db, make, login, letters
) -> None:
    from app.services.gdpr import anonymize

    author = await login.user()
    vacancy = await make.listing(author, category=await make.profession())
    first = await make.application(vacancy)
    await event_notices.vacancy_answered(db, first, vacancy)
    await outbox.send_due(db)
    [sent] = await _emails(db, "job_response")
    assert (sent.status, sent.payload) == ("sent", {})

    second = await make.application(vacancy)
    await event_notices.vacancy_answered(db, second, vacancy)
    await anonymize(db, [second])
    assert [r.ref for r in await _emails(db, "job_response")] == [f"application:{first.id}"]


async def test_an_answer_to_an_ad_that_is_no_live_vacancy_tells_nobody(db, make, login) -> None:
    author = await login.user()
    sofa = await make.listing(author)  # goods, not a job
    closed = await make.listing(author, status="closed", category=await make.profession())
    for listing in (sofa, closed):
        await event_notices.vacancy_answered(db, await make.application(listing), listing)
    assert await _emails(db, "job_response") == []
