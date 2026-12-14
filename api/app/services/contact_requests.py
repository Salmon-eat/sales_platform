"""Viewing and quote requests to an ad's author (owner, 2026-12-14; spec §13, item 4).

A direct request lives in the buyer–seller chat: creating it and every later step write one chat message,
so the chat is the history and the unread counters and email notices work as for any message. An agency's
own ad (no author account) sends the request to the managers as an Application instead.

Steps, who takes them and where they lead:
  viewing  proposed   the author: confirm -> confirmed, counter (another time) -> countered, decline
  viewing  countered  the visitor: confirm -> confirmed, decline
  quote    submitted  the author: answer (a text) -> answered, decline
  the visitor may withdraw what still waits for the author (proposed, submitted) -> withdrawn.
A viewing whose time passed before anyone confirmed it is expired when the visitor asks again, so an
unanswered old proposal never blocks a new one. confirmed, answered, declined, withdrawn and expired
are final. Each step raises the version; a step sent with an older one
(another tab, the other side was quicker) is refused with 409.
"""

from datetime import UTC, datetime, timedelta

import anyio
from fastapi import HTTPException, status
from redis.asyncio import Redis
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import (
    OPEN_REQUEST_STATUSES,
    Application,
    Category,
    ContactRequest,
    ContactRequestPhoto,
    Conversation,
    ConversationMessage,
    Listing,
    Section,
    User,
)
from app.schemas.contact_request import (
    PHOTO_MAX_BYTES,
    AgencyRequestCreated,
    AgencyRequestIn,
    ManagersRequestOut,
    RequestActionIn,
    RequestIn,
    RequestOut,
    RequestPhotoOut,
    RequestStep,
)
from app.schemas.pages import RequestAction
from app.services import chats
from app.services import photos as photo_files
from app.services.applications import check_rate_limit
from app.services.listing_contact import request_action, request_kind

# a proposed viewing is a real appointment: in the future, and not further than a season ahead
MAX_AHEAD = timedelta(days=90)
# re-encoding photos is CPU work: done off the event loop, a couple at a time for the whole worker
PHOTO_WORK = anyio.CapacityLimiter(2)

TRANSITIONS: dict[tuple[str, str, str], dict[RequestStep, str]] = {
    ("viewing", "proposed", "seller"): {
        "confirm": "confirmed",
        "counter": "countered",
        "decline": "declined",
    },
    ("viewing", "proposed", "buyer"): {"withdraw": "withdrawn"},
    ("viewing", "countered", "buyer"): {"confirm": "confirmed", "decline": "declined"},
    ("quote", "submitted", "seller"): {"answer": "answered", "decline": "declined"},
    ("quote", "submitted", "buyer"): {"withdraw": "withdrawn"},
}
FIRST_STATUS = {"viewing": "proposed", "quote": "submitted"}


def _conflict(detail: str) -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, detail)


def _unprocessable(detail: str) -> HTTPException:
    return HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, detail)


def check_time(moment: datetime | None, now: datetime) -> datetime:
    if moment is None or moment.tzinfo is None:
        raise _unprocessable("proposed_at_required")
    if not now < moment <= now + MAX_AHEAD:
        raise _unprocessable("proposed_at_out_of_range")
    return moment


def side_of(chat: Conversation, user_id: int) -> str:
    return "seller" if chat.is_seller(user_id) else "buyer"


def allowed_steps(request: ContactRequest, side: str) -> list[RequestStep]:
    return list(TRANSITIONS.get((request.kind, request.status or "", side), {}))


async def offered(session: AsyncSession, listing: Listing) -> RequestAction | None:
    """The request this ad takes now, by the same rule its page uses (app.services.listing_contact)."""
    section = await session.get(Section, listing.section_id)
    category = await session.get(Category, listing.category_id)
    if section is None or category is None:
        return None
    chain = [category]
    if category.parent_id is not None and (parent := await session.get(Category, category.parent_id)):
        chain.insert(0, parent)
    owner = await session.get(User, listing.owner_id) if listing.owner_id else None
    return request_action(listing, request_kind(section, chain), owner)


def _clean_photos(data: RequestIn) -> list[tuple[bytes, int, int]]:
    return [photo_files.private_jpeg(photo.data, PHOTO_MAX_BYTES) for photo in data.photos]


async def checked_photos(data: RequestIn) -> list[tuple[bytes, int, int]]:
    """Each photo of a quote must be a real picture; it is kept as a clean JPEG without its metadata.
    How many and for which kind the schema has already checked."""
    if not data.photos:
        return []
    return await anyio.to_thread.run_sync(_clean_photos, data, limiter=PHOTO_WORK)


def _add_photos(session: AsyncSession, request_id: int, photos: list[tuple[bytes, int, int]]) -> None:
    for position, (data, width, height) in enumerate(photos):
        session.add(
            ContactRequestPhoto(
                request_id=request_id,
                position=position,
                width=width,
                height=height,
                size=len(data),
                data=data,
            )
        )


async def _listing_for_request(session: AsyncSession, listing_id: int, kind: str, route: str) -> Listing:
    listing = await session.get(Listing, listing_id)
    if listing is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    action = await offered(session, listing)
    if action is None or action.kind != kind or action.route != route:
        raise _conflict("request_not_offered")
    return listing


async def create_direct(
    session: AsyncSession, user: User, listing_id: int, data: RequestIn
) -> tuple[ContactRequest, Conversation]:
    """The visitor's request in the chat with the ad's author: the request, its photos and its first line
    in the chat are saved together, or nothing is."""
    listing = await _listing_for_request(session, listing_id, data.kind, "direct")
    photos = await checked_photos(data)
    if data.kind == "viewing":
        check_time(data.proposed_at, datetime.now(UTC))
    chat = await chats.open_conversation(session, user, listing.id)
    await _expire_passed(session, chat.id)

    request = ContactRequest(
        kind=data.kind,
        conversation_id=chat.id,
        status=FIRST_STATUS[data.kind],
        proposed_at=data.proposed_at,
        description=data.description,
        location=data.location,
    )
    session.add(request)
    try:
        await session.flush()
    except IntegrityError as exc:
        await session.rollback()
        raise _conflict("request_open") from exc
    _add_photos(session, request.id, photos)
    await chats.append(session, chat, user, _event(request, "create", data.description or ""))
    await session.commit()
    await session.refresh(chat)
    return request, chat


async def _expire_passed(session: AsyncSession, chat_id: int) -> None:
    """Viewings of this chat still waiting for an answer whose time is gone: they make room for a new one."""
    await session.execute(
        update(ContactRequest)
        .where(
            ContactRequest.conversation_id == chat_id,
            ContactRequest.kind == "viewing",
            ContactRequest.status.in_(OPEN_REQUEST_STATUSES),
            ContactRequest.proposed_at <= datetime.now(UTC),
        )
        .values(status="expired", version=ContactRequest.version + 1, updated_at=datetime.now(UTC))
        .execution_options(synchronize_session=False)
    )


def _event(request: ContactRequest, action: str, text: str) -> ConversationMessage:
    # a viewing's line names the time it is about: proposed, offered instead, or agreed
    names_time = request.kind == "viewing" and action in ("create", "counter", "confirm")
    moment = request.proposed_at if names_time else None
    return ConversationMessage(
        text=text,
        type="request_event",
        request_id=request.id,
        request_event={"action": action, "proposed_at": moment.isoformat() if moment else None},
    )


async def act(
    session: AsyncSession, user: User, chat: Conversation, request_id: int, data: RequestActionIn
) -> None:
    request = await session.scalar(
        select(ContactRequest).where(
            ContactRequest.id == request_id, ContactRequest.conversation_id == chat.id
        )
    )
    if request is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    moves = TRANSITIONS.get((request.kind, request.status or "", side_of(chat, user.id)), {})
    if data.action not in moves:
        raise _conflict("request_step_not_allowed")
    if data.expected_version != request.version:
        raise _conflict("request_changed")

    now = datetime.now(UTC)
    moment = request.proposed_at
    if data.action == "counter":
        moment = check_time(data.proposed_at, now)
    elif data.action == "confirm" and request.kind == "viewing" and (moment is None or moment <= now):
        raise _conflict("proposed_at_passed")
    if data.action == "answer" and not data.text:
        raise _unprocessable("answer_required")

    # only if nobody moved it meanwhile: two quick clicks, or both sides at once, take one step, not two
    moved = await session.execute(
        update(ContactRequest)
        .where(ContactRequest.id == request.id, ContactRequest.version == data.expected_version)
        .values(
            status=moves[data.action],
            version=ContactRequest.version + 1,
            proposed_at=moment,
            updated_at=now,
        )
        .execution_options(synchronize_session=False)
    )
    if moved.rowcount != 1:
        await session.rollback()
        raise _conflict("request_changed")
    request.proposed_at = moment
    await chats.append(session, chat, user, _event(request, data.action, data.text or ""))
    await session.commit()
    await session.refresh(chat)


# ---------------------------------------------------------------------------- the managers' route


async def create_for_agency(
    session: AsyncSession, redis: Redis, listing_id: int, data: AgencyRequestIn, ip: str | None
) -> AgencyRequestCreated:
    """An ad the team posted: the request becomes an application the managers answer by phone. It counts
    against the same hourly limit per address as any application."""
    await check_rate_limit(redis, ip)
    listing = await _listing_for_request(session, listing_id, data.kind, "agency")
    photos = await checked_photos(data)
    if data.kind == "viewing":
        check_time(data.proposed_at, datetime.now(UTC))
    now = datetime.now(UTC)
    application = Application(
        listing_id=listing.id,
        category_id=listing.category_id,
        location_id=listing.location_id,
        name=data.name,
        phone=data.phone,
        messenger="phone",
        answers={},
        lang=data.lang,
        source="site",
        kind=data.kind,
        consent_at=now,
        consent_version=settings.privacy_policy_version,
        ip=ip,
    )
    session.add(application)
    await session.flush()
    request = ContactRequest(
        kind=data.kind,
        application_id=application.id,
        proposed_at=data.proposed_at,
        description=data.description,
        location=data.location,
    )
    session.add(request)
    await session.flush()
    _add_photos(session, request.id, photos)
    await session.commit()
    return AgencyRequestCreated(application_id=application.id, request_id=request.id)


# ---------------------------------------------------------------------------- output


async def photos_by_request(
    session: AsyncSession, request_ids: list[int]
) -> dict[int, list[RequestPhotoOut]]:
    """The photos' sizes of many requests in one query (the bytes stay unread)."""
    out: dict[int, list[RequestPhotoOut]] = {rid: [] for rid in request_ids}
    if not request_ids:
        return out
    rows = await session.execute(
        select(
            ContactRequestPhoto.id,
            ContactRequestPhoto.request_id,
            ContactRequestPhoto.width,
            ContactRequestPhoto.height,
        )
        .where(ContactRequestPhoto.request_id.in_(request_ids))
        .order_by(ContactRequestPhoto.request_id, ContactRequestPhoto.position)
    )
    for row in rows:
        out[row.request_id].append(RequestPhotoOut(id=row.id, width=row.width, height=row.height))
    return out


async def requests_of_chat(
    session: AsyncSession, chat: Conversation, user: User, can_act: bool = True
) -> list[RequestOut]:
    """The chat's requests with the steps this person may take; none while either side blocks the
    other, as every step is also a message (app.services.chats.append refuses it then)."""
    requests = (
        await session.scalars(
            select(ContactRequest)
            .where(ContactRequest.conversation_id == chat.id)
            .order_by(ContactRequest.id)
            # steps change rows with UPDATE ... WHERE version: read what the database holds now
            .execution_options(populate_existing=True)
        )
    ).all()
    photos = await photos_by_request(session, [r.id for r in requests])
    side = side_of(chat, user.id)
    return [
        RequestOut(
            id=r.id,
            kind=r.kind,  # type: ignore[arg-type]
            status=r.status,  # type: ignore[arg-type]
            version=r.version,
            proposed_at=r.proposed_at,
            description=r.description,
            location=r.location,
            photos=photos[r.id],
            actions=allowed_steps(r, side) if can_act else [],
        )
        for r in requests
    ]


async def photo_of_chat(session: AsyncSession, chat: Conversation, request_id: int, photo_id: int) -> bytes:
    """A photo for one of the two sides of the chat only; anything else is "not found"."""
    data = await session.scalar(
        select(ContactRequestPhoto.data)
        .join(ContactRequest, ContactRequest.id == ContactRequestPhoto.request_id)
        .where(
            ContactRequestPhoto.id == photo_id,
            ContactRequest.id == request_id,
            ContactRequest.conversation_id == chat.id,
        )
    )
    if data is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    return data


async def request_of_application(session: AsyncSession, application_id: int) -> ManagersRequestOut | None:
    request = await session.scalar(
        select(ContactRequest).where(ContactRequest.application_id == application_id)
    )
    if request is None:
        return None
    photos = await photos_by_request(session, [request.id])
    return ManagersRequestOut(
        id=request.id,
        kind=request.kind,  # type: ignore[arg-type]
        proposed_at=request.proposed_at,
        description=request.description,
        location=request.location,
        photos=photos[request.id],
    )


async def photo_of_application(session: AsyncSession, application_id: int, photo_id: int) -> bytes:
    data = await session.scalar(
        select(ContactRequestPhoto.data)
        .join(ContactRequest, ContactRequest.id == ContactRequestPhoto.request_id)
        .where(ContactRequestPhoto.id == photo_id, ContactRequest.application_id == application_id)
    )
    if data is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    return data
