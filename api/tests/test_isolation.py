"""One person can never read or change another person's things through the API by guessing an id.

Every request below is signed in as an outsider and names an id that belongs to somebody else. The
answer must be "not found" (never "forbidden", which would confirm the id exists), and nothing may
change."""

import pytest
from sqlalchemy import func, select

from app.models import ConversationMessage, ListingPhoto


@pytest.fixture
async def world(db, login, make):
    """An owner with an ad, a photo, a chat with a buyer, an applicant, an order and a saved search,
    and an outsider signed in as somebody else entirely."""
    owner, buyer, outsider = await login.user(), await login.user(), await login.user()
    listing = await make.listing(owner)
    photo = ListingPhoto(listing_id=listing.id, path="test/photo.webp", width=10, height=10, size=10)
    db.add(photo)
    await db.flush()
    return {
        "owner": owner,
        "listing": listing,
        "photo": photo,
        "chat": await make.chat(buyer, listing),
        "application": await make.application(listing, candidate=buyer),
        "order": await make.order(owner, listing),
        "search": await make.search(owner),
        "outsider": await login.headers(outsider),
    }


# (method, path, json body): {name} is filled from the world above
FOREIGN_REQUESTS = [
    ("GET", "/v1/my/listings/{listing}", None),
    ("POST", "/v1/my/listings/{listing}/actions", {"action": "close"}),
    ("DELETE", "/v1/my/listings/{listing}", None),
    ("PUT", "/v1/my/listings/{listing}/photos/order", {"ids": ["{photo}"]}),
    ("DELETE", "/v1/my/listings/{listing}/photos/{photo}", None),
    ("GET", "/v1/my/chats/{chat}", None),
    ("POST", "/v1/my/chats/{chat}/messages", {"text": "hello from outside"}),
    ("POST", "/v1/my/chats/{chat}/hide", None),
    ("POST", "/v1/my/candidates/{application}/status", {"status": "rejected"}),
    ("POST", "/v1/my/candidates/{application}/notes", {"text": "outsider note"}),
    ("GET", "/v1/my/candidates/{application}/cv", None),
    ("POST", "/v1/my/orders/{order}/checkout", None),
    ("POST", "/v1/my/searches/{search}/notify", {"notify": False}),
    ("DELETE", "/v1/my/searches/{search}", None),
]


def fill(template, world):
    ids = {
        name: getattr(world[name], "id", None)
        for name in ("listing", "photo", "chat", "application", "order", "search")
    }
    if isinstance(template, str):
        return template.format(**ids)
    if isinstance(template, dict):
        return {key: fill(value, world) for key, value in template.items()}
    if isinstance(template, list):
        return [int(fill(item, world)) if item == "{photo}" else fill(item, world) for item in template]
    return template


@pytest.mark.parametrize(
    ("method", "path", "body"), FOREIGN_REQUESTS, ids=[f"{m} {p}" for m, p, _ in FOREIGN_REQUESTS]
)
async def test_somebody_elses_id_is_not_found(api, db, world, method, path, body):
    response = await api.request(method, fill(path, world), json=fill(body, world), headers=world["outsider"])
    assert response.status_code == 404, response.text


async def test_nothing_changed_after_all_the_foreign_attempts(api, db, world):
    for method, path, body in FOREIGN_REQUESTS:
        await api.request(method, fill(path, world), json=fill(body, world), headers=world["outsider"])
    for name in ("listing", "chat", "application", "order", "search"):
        await db.refresh(world[name])
    assert world["listing"].status == "active"
    assert world["chat"].seller_hidden is False and world["chat"].buyer_hidden is False
    assert world["application"].status == "new"
    assert world["search"].notify is True
    messages = await db.scalar(
        select(func.count()).where(ConversationMessage.conversation_id == world["chat"].id)
    )
    assert messages == 1
    assert await db.get(ListingPhoto, world["photo"].id) is not None


async def test_lists_show_only_ones_own(api, world):
    headers = world["outsider"]
    for path in ("/v1/my/listings", "/v1/my/chats", "/v1/my/candidates", "/v1/my/orders", "/v1/my/searches"):
        response = await api.get(path, headers=headers)
        assert response.status_code == 200
        assert response.json() == [], path
    assert (await api.get("/v1/my/company", headers=headers)).json() is None
    assert (await api.get("/v1/my/resume", headers=headers)).json() is None
