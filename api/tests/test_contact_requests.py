"""Viewing and quote requests to an ad's author: who may take which step, and what the chat shows."""

import base64
from datetime import UTC, datetime, timedelta
from io import BytesIO

from PIL import Image
from sqlalchemy import event, select

from app.models import Category, ContactRequest, Section
from app.services import contact_requests


def a_photo() -> str:
    out = BytesIO()
    Image.new("RGB", (40, 30), "orange").save(out, "PNG")
    return base64.b64encode(out.getvalue()).decode()


def soon(days: int = 3) -> str:
    return (datetime.now(UTC) + timedelta(days=days)).replace(microsecond=0).isoformat()


async def an_ad(db, make, login, kind: str | None):
    """An active ad by its own author in a section that takes `kind` requests."""
    seller = await login.user()
    category = await make.category()
    section = await db.get(Section, category.section_id)
    section.request_kind = kind
    listing = await make.listing(seller)
    await db.commit()
    return seller, listing


async def test_a_viewing_goes_proposed_countered_confirmed(api, db, make, login):
    seller, listing = await an_ad(db, make, login, "viewing")
    buyer = await login.user()
    as_buyer, as_seller = await login.headers(buyer), await login.headers(seller)

    sent = await api.post(
        f"/v1/my/listings/{listing.id}/requests",
        json={"kind": "viewing", "proposed_at": soon()},
        headers=as_buyer,
    )
    assert sent.status_code == 201, sent.text
    chat = sent.json()
    [request] = chat["requests"]
    assert (request["status"], request["version"], request["actions"]) == ("proposed", 1, ["withdraw"])
    assert chat["messages"][-1]["type"] == "request_event"
    assert chat["messages"][-1]["event"]["action"] == "create"

    seen = (await api.get(f"/v1/my/chats/{chat['id']}", headers=as_seller)).json()
    assert seen["requests"][0]["actions"] == ["confirm", "counter", "decline"]

    step = f"/v1/my/chats/{chat['id']}/requests/{request['id']}/actions"
    other_time = soon(5)
    countered = await api.post(
        step, json={"action": "counter", "expected_version": 1, "proposed_at": other_time}, headers=as_seller
    )
    assert countered.status_code == 200, countered.text
    after = countered.json()["requests"][0]
    assert after["status"] == "countered" and after["version"] == 2
    assert datetime.fromisoformat(after["proposed_at"]) == datetime.fromisoformat(other_time)

    # the seller cannot confirm their own counter; the buyer can
    refused = await api.post(step, json={"action": "confirm", "expected_version": 2}, headers=as_seller)
    assert refused.status_code == 409 and refused.json()["detail"] == "request_step_not_allowed"
    done = await api.post(step, json={"action": "confirm", "expected_version": 2}, headers=as_buyer)
    assert done.json()["requests"][0]["status"] == "confirmed"
    assert done.json()["requests"][0]["actions"] == []


async def test_a_step_on_a_stale_screen_is_refused(api, db, make, login):
    seller, listing = await an_ad(db, make, login, "viewing")
    buyer = await login.user()
    chat = (
        await api.post(
            f"/v1/my/listings/{listing.id}/requests",
            json={"kind": "viewing", "proposed_at": soon()},
            headers=await login.headers(buyer),
        )
    ).json()
    step = f"/v1/my/chats/{chat['id']}/requests/{chat['requests'][0]['id']}/actions"
    as_seller = await login.headers(seller)
    stale = await api.post(step, json={"action": "decline", "expected_version": 7}, headers=as_seller)
    assert stale.status_code == 409 and stale.json()["detail"] == "request_changed"


async def test_one_open_request_of_a_kind_per_chat(api, db, make, login):
    _, listing = await an_ad(db, make, login, "viewing")
    as_buyer = await login.headers(await login.user())
    body = {"kind": "viewing", "proposed_at": soon()}
    first = await api.post(f"/v1/my/listings/{listing.id}/requests", json=body, headers=as_buyer)
    assert first.status_code == 201
    again = await api.post(f"/v1/my/listings/{listing.id}/requests", json=body, headers=as_buyer)
    assert again.status_code == 409 and again.json()["detail"] == "request_open"


async def test_a_viewing_in_the_past_or_too_far_is_refused(api, db, make, login):
    _, listing = await an_ad(db, make, login, "viewing")
    as_buyer = await login.headers(await login.user())
    for moment in (soon(-1), soon(200)):
        sent = await api.post(
            f"/v1/my/listings/{listing.id}/requests",
            json={"kind": "viewing", "proposed_at": moment},
            headers=as_buyer,
        )
        assert sent.status_code == 422 and sent.json()["detail"] == "proposed_at_out_of_range"


async def test_a_quote_with_photos_is_seen_only_by_the_two_sides(api, db, make, login):
    seller, listing = await an_ad(db, make, login, "quote")
    buyer, stranger = await login.user(), await login.user()
    as_buyer = await login.headers(buyer)
    sent = await api.post(
        f"/v1/my/listings/{listing.id}/requests",
        json={
            "kind": "quote",
            "description": "  Paint two rooms  ",
            "location": "Valencia,\n Ruzafa",
            "photos": [{"data": a_photo()}, {"data": a_photo()}],
        },
        headers=as_buyer,
    )
    assert sent.status_code == 201, sent.text
    chat = sent.json()
    [request] = chat["requests"]
    assert (request["description"], request["location"]) == ("Paint two rooms", "Valencia, Ruzafa")
    assert len(request["photos"]) == 2
    photo = f"/v1/my/chats/{chat['id']}/requests/{request['id']}/photos/{request['photos'][0]['id']}"

    for who in (buyer, seller):
        got = await api.get(photo, headers=await login.headers(who))
        assert got.status_code == 200
        assert got.headers["content-type"] == "image/jpeg"
        assert got.headers["cache-control"] == "private, no-store"
    assert (await api.get(photo, headers=await login.headers(stranger))).status_code == 404

    step = f"/v1/my/chats/{chat['id']}/requests/{request['id']}/actions"
    as_seller = await login.headers(seller)
    empty = await api.post(step, json={"action": "answer", "expected_version": 1}, headers=as_seller)
    assert empty.status_code == 422
    answered = await api.post(
        step, json={"action": "answer", "expected_version": 1, "text": "About 400 euros"}, headers=as_seller
    )
    assert answered.json()["requests"][0]["status"] == "answered"
    assert answered.json()["messages"][-1]["text"] == "About 400 euros"


async def test_photos_are_checked(api, db, make, login):
    _, listing = await an_ad(db, make, login, "quote")
    as_buyer = await login.headers(await login.user())
    url = f"/v1/my/listings/{listing.id}/requests"
    base = {"kind": "quote", "description": "Fix a tap", "location": "Madrid"}
    too_many = await api.post(url, json={**base, "photos": [{"data": a_photo()}] * 4}, headers=as_buyer)
    assert too_many.status_code == 422
    not_a_picture = base64.b64encode(b"%PDF-1.4 hello").decode()
    fake = await api.post(url, json={**base, "photos": [{"data": not_a_picture}]}, headers=as_buyer)
    assert fake.status_code == 415
    assert await db.scalar(select(ContactRequest.id)) is None


async def test_only_what_the_ad_offers_can_be_asked(api, db, make, login):
    _, listing = await an_ad(db, make, login, "viewing")
    as_buyer = await login.headers(await login.user())
    url = f"/v1/my/listings/{listing.id}/requests"
    wrong_kind = await api.post(
        url, json={"kind": "quote", "description": "x", "location": "y"}, headers=as_buyer
    )
    assert wrong_kind.status_code == 409 and wrong_kind.json()["detail"] == "request_not_offered"

    # a category may switch requests off inside a section that takes them (spare parts in motor)
    category = await db.get(Category, listing.category_id)
    category.request_kind_override = "none"
    await db.commit()
    off = await api.post(url, json={"kind": "viewing", "proposed_at": soon()}, headers=as_buyer)
    assert off.status_code == 409


async def test_a_section_without_requests_takes_none(api, db, make, login):
    _, listing = await an_ad(db, make, login, None)
    sent = await api.post(
        f"/v1/my/listings/{listing.id}/requests",
        json={"kind": "viewing", "proposed_at": soon()},
        headers=await login.headers(await login.user()),
    )
    assert sent.status_code == 409


async def test_the_requests_of_a_chat_cost_the_same_however_many(db, make, login):
    seller, listing = await an_ad(db, make, login, "quote")
    buyer = await login.user()
    chat = await make.chat(buyer, listing)
    for n in range(3):
        db.add(
            ContactRequest(
                kind="quote",
                conversation_id=chat.id,
                status="answered" if n < 2 else "submitted",
                description=f"Job {n}",
                location="Madrid",
            )
        )
    await db.commit()

    seen: list[object] = []
    event.listen(db.sync_session, "do_orm_execute", seen.append)
    out = await contact_requests.requests_of_chat(db, chat, seller)
    assert [r.description for r in out] == ["Job 0", "Job 1", "Job 2"]
    assert [r.actions for r in out] == [[], [], ["answer", "decline"]]
    assert len(seen) == 2
    assert await contact_requests.photos_by_request(db, []) == {}


def test_the_most_exact_category_decides_the_request() -> None:
    from app.services.listing_contact import request_kind

    section = Section(key="motor", request_kind="viewing")
    parts = Category(request_kind_override="none")
    car = Category(request_kind_override=None)
    quote_here = Category(request_kind_override="quote")
    assert request_kind(section, [car]) == "viewing"
    assert request_kind(section, [parts, car]) is None  # a child of spare parts inherits "none"
    assert request_kind(section, [car, parts]) is None
    assert request_kind(section, [quote_here, parts]) is None
    assert request_kind(Section(key="x", request_kind=None), [quote_here]) == "quote"


# ---------------------------------------------------------------------------- an agency's own ad


def agency_form(**fields: object) -> dict[str, object]:
    return {
        "kind": "quote",
        "description": "Renovate a kitchen",
        "location": "Sevilla",
        "name": "Lucía",
        "phone": "612 345 678",
        "lang": "es",
        "consent": True,
        **fields,
    }


async def an_agency_ad(db, make, kind: str):
    category = await make.category()
    (await db.get(Section, category.section_id)).request_kind = kind
    listing = await make.listing(None, source="agency")
    await db.commit()
    return listing


async def test_an_agency_ad_sends_the_request_to_the_managers(api, db, make, login):
    from app.models import UserRole

    listing = await an_agency_ad(db, make, "quote")
    # signed-in or not, an agency ad has no author to chat with
    direct = await api.post(
        f"/v1/my/listings/{listing.id}/requests",
        json={"kind": "quote", "description": "x", "location": "y"},
        headers=await login.headers(await login.user()),
    )
    assert direct.status_code == 409

    sent = await api.post(
        f"/v1/listings/{listing.id}/agency-requests", json=agency_form(photos=[{"data": a_photo()}])
    )
    assert sent.status_code == 201, sent.text
    application_id = sent.json()["application_id"]

    staff = await login.headers(await login.user(UserRole.MANAGER))
    quotes = (await api.get("/v1/admin/applications?kind=quote", headers=staff)).json()["items"]
    assert [a["id"] for a in quotes] == [application_id]
    assert quotes[0]["kind"] == "quote"
    assert (await api.get("/v1/admin/applications?kind=viewing", headers=staff)).json()["items"] == []

    card = (await api.get(f"/v1/admin/applications/{application_id}", headers=staff)).json()
    assert card["phone"] == "+34612345678"
    assert card["request"]["description"] == "Renovate a kitchen"
    [photo] = card["request"]["photos"]
    photo_path = f"request/photos/{photo['id']}"
    got = await api.get(f"/v1/admin/applications/{application_id}/{photo_path}", headers=staff)
    assert got.status_code == 200 and "no-store" in got.headers["cache-control"]
    other = await api.get(f"/v1/admin/applications/{application_id + 1}/{photo_path}", headers=staff)
    assert other.status_code == 404


async def test_a_private_ad_takes_no_request_through_the_managers(api, db, make, login):
    _, listing = await an_ad(db, make, login, "quote")
    sent = await api.post(f"/v1/listings/{listing.id}/agency-requests", json=agency_form())
    assert sent.status_code == 409 and sent.json()["detail"] == "request_not_offered"


async def test_a_bot_filling_the_trap_gets_nothing_stored(api, db, make):
    listing = await an_agency_ad(db, make, "quote")
    sent = await api.post(f"/v1/listings/{listing.id}/agency-requests", json=agency_form(website="x"))
    assert sent.status_code == 201 and sent.json()["application_id"] == 0
    assert await db.scalar(select(ContactRequest.id)) is None


async def test_erasing_the_person_removes_what_they_asked(db, make, api):
    from app.models import Application, ContactRequestPhoto
    from app.services.gdpr import anonymize, export_person

    listing = await an_agency_ad(db, make, "quote")
    sent = await api.post(
        f"/v1/listings/{listing.id}/agency-requests", json=agency_form(photos=[{"data": a_photo()}])
    )
    application = await db.get(Application, sent.json()["application_id"])
    exported = await export_person(db, application)
    assert exported["applications"][0]["request"]["photos"] == 1

    await anonymize(db, [application])
    assert await db.scalar(select(ContactRequest.id)) is None
    assert await db.scalar(select(ContactRequestPhoto.id)) is None
    assert (await db.get(Application, application.id)).kind == "quote"


async def test_a_passed_viewing_makes_room_for_a_new_one(api, db, make, login):
    _, listing = await an_ad(db, make, login, "viewing")
    buyer = await login.user()
    as_buyer = await login.headers(buyer)
    url = f"/v1/my/listings/{listing.id}/requests"
    first = (await api.post(url, json={"kind": "viewing", "proposed_at": soon()}, headers=as_buyer)).json()
    old = await db.get(ContactRequest, first["requests"][0]["id"])
    old.proposed_at = datetime.now(UTC) - timedelta(hours=1)  # nobody answered and the day went by
    await db.commit()

    again = await api.post(url, json={"kind": "viewing", "proposed_at": soon()}, headers=as_buyer)
    assert again.status_code == 201, again.text
    assert [r["status"] for r in again.json()["requests"]] == ["expired", "proposed"]


async def test_the_visitor_may_take_back_what_waits_for_the_author(api, db, make, login):
    seller, listing = await an_ad(db, make, login, "quote")
    as_buyer = await login.headers(await login.user())
    url = f"/v1/my/listings/{listing.id}/requests"
    body = {"kind": "quote", "description": "Fix a door", "location": "Madrid"}
    chat = (await api.post(url, json=body, headers=as_buyer)).json()
    assert chat["requests"][0]["actions"] == ["withdraw"]
    step = f"/v1/my/chats/{chat['id']}/requests/{chat['requests'][0]['id']}/actions"
    as_seller = await login.headers(seller)
    refused = await api.post(step, json={"action": "withdraw", "expected_version": 1}, headers=as_seller)
    assert refused.status_code == 409
    taken_back = await api.post(step, json={"action": "withdraw", "expected_version": 1}, headers=as_buyer)
    assert taken_back.json()["requests"][0]["status"] == "withdrawn"
    assert (await api.post(url, json=body, headers=as_buyer)).status_code == 201


async def test_two_first_messages_at_once_share_one_chat(db, make, login, monkeypatch):
    from app.services import chats

    seller, listing = await an_ad(db, make, login, None)
    buyer = await login.user()
    existing = await make.chat(buyer, listing)  # the other request won the insert
    await db.commit()
    real = chats._buyers_chat
    calls = 0

    async def first_finds_nothing(session, listing_id, buyer_id):
        nonlocal calls
        calls += 1
        return None if calls == 1 else await real(session, listing_id, buyer_id)

    monkeypatch.setattr(chats, "_buyers_chat", first_finds_nothing)
    chat = await chats.open_conversation(db, buyer, listing.id)
    assert chat.id == existing.id and calls == 2


async def test_any_ad_the_team_posted_goes_to_the_managers(api, db, make):
    category = await make.category()
    (await db.get(Section, category.section_id)).request_kind = "viewing"
    listing = await make.listing(None, source="partner")
    await db.commit()
    moment = soon()
    sent = await api.post(
        f"/v1/listings/{listing.id}/agency-requests",
        json=agency_form(kind="viewing", proposed_at=moment, description=None, location=None),
    )
    assert sent.status_code == 201, sent.text


async def test_a_blocked_chat_offers_no_steps(api, db, make, login):
    seller, listing = await an_ad(db, make, login, "viewing")
    as_buyer = await login.headers(await login.user())
    chat = (
        await api.post(
            f"/v1/my/listings/{listing.id}/requests",
            json={"kind": "viewing", "proposed_at": soon()},
            headers=as_buyer,
        )
    ).json()
    as_seller = await login.headers(seller)
    assert (await api.post(f"/v1/my/chats/{chat['id']}/block", headers=as_seller)).status_code == 204
    seen = (await api.get(f"/v1/my/chats/{chat['id']}", headers=as_seller)).json()
    assert seen["can_write"] is False and seen["requests"][0]["actions"] == []
    step = f"/v1/my/chats/{chat['id']}/requests/{chat['requests'][0]['id']}/actions"
    refused = await api.post(step, json={"action": "confirm", "expected_version": 1}, headers=as_seller)
    assert refused.status_code in (403, 409)
