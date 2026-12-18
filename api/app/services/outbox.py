"""The way every letter leaves the site, and its trace in the history (models.email).

- `deliver`: a notice to a person who can be reached (active, has an address, letters switched on).
- `record`: send a ready letter now and write down how it went (the sign-in code, the worker's notices).
- `queue`: an event letter, written in the transaction of the event; the worker sends it (`send_due`).
"""

import logging
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Email, User
from app.models.email import IS_BULK, NOT_BULK
from app.services import letter_texts, mail
from app.services.event_letters import KINDS, Consent
from app.services.letters import Letter, render
from app.services.notify import language_of, reachable

log = logging.getLogger("bazarcito.outbox")

# a letter the mail service refused is tried again later, then given up
MAX_ATTEMPTS = 3
RETRY_AFTER = timedelta(minutes=15)
BATCH = 50
INSERT_CHUNK = 1000


async def record(
    session: AsyncSession, letter: Letter, to: str, *, user_id: int | None = None, ref: str | None = None
) -> bool:
    """Send now; True if the mail service took it. The row is added to the caller's session."""
    error = await mail.try_send(to, render(letter), letter.sender)
    now = datetime.now(UTC)
    session.add(
        Email(
            kind=letter.kind or "other",
            sender=letter.sender,
            user_id=user_id,
            to_email=to,
            lang=letter.lang,
            subject=letter.subject[:300],
            ref=ref,
            status="sent" if error is None else "failed",
            attempts=1,
            error=error,
            next_at=now,
            sent_at=now if error is None else None,
        )
    )
    await session.flush()
    return error is None


@dataclass(frozen=True)
class Queued:
    """One event letter to queue: see `queue`."""

    kind: str
    user: User
    payload: Mapping[str, Any]
    ref: str | None = None
    delay: timedelta | None = None


async def queue_many(session: AsyncSession, letters: list[Queued]) -> int:
    """Event letters, sent by the worker once the event is committed, in one statement. With a ref,
    the same event never queues a second letter (a repeated payment callback, a second click on
    approve). Returns how many were new."""
    if not letters:
        return 0
    unknown = {item.kind for item in letters} - set(KINDS)
    if unknown:
        raise ValueError(f"unknown letter kind {sorted(unknown)!r}")
    now = datetime.now(UTC)
    rows = [
        {
            "kind": item.kind,
            "sender": KINDS[item.kind].sender,
            "user_id": item.user.id,
            "lang": language_of(item.user),
            "payload": dict(item.payload),
            "ref": item.ref,
            "next_at": now + (item.delay or timedelta()),
        }
        for item in letters
    ]
    added = 0
    # a statement has at most 32 767 parameters (asyncpg); a row here uses seven
    for start in range(0, len(rows), INSERT_CHUNK):
        chunk = rows[start : start + INSERT_CHUNK]
        ids = await session.scalars(
            insert(Email).values(chunk).on_conflict_do_nothing(index_elements=["ref"]).returning(Email.id)
        )
        added += len(ids.all())
    return added


async def queue(
    session: AsyncSession,
    kind: str,
    user: User,
    payload: Mapping[str, Any],
    *,
    ref: str | None = None,
    delay: timedelta | None = None,
) -> None:
    """One event letter (see `queue_many`)."""
    await queue_many(session, [Queued(kind, user, payload, ref, delay)])


async def deliver(session: AsyncSession, user: User, letter: Letter) -> bool:
    """A notice to a person: True if it went out; False when they cannot be reached by email."""
    if not reachable(user):
        return False
    return await record(session, letter, user.email, user_id=user.id)


def _can_receive(user: User | None, consent: Consent) -> bool:
    if user is None or not user.is_active or not user.email:
        return False
    if consent == "newsletter":
        return user.marketing == "on"
    return consent == "always" or user.notify_email


async def send_due(session: AsyncSession) -> int:
    """Worker job: send the queued letters that are due, one at a time. Returns how many went out.

    Each letter is taken under a row lock (SKIP LOCKED) and keeps it until its result is committed:
    another run skips it, and erasing an application's data waits instead of the letter going out
    with what was just erased. The mail service gets an idempotency key, so even a crash between
    sending and committing does not deliver it twice through Resend. A refused letter waits
    RETRY_AFTER and is given up after MAX_ATTEMPTS."""
    sent = 0
    # the team's wording, read once per kind and language in a run
    wording: dict[tuple[str, str], dict[str, str]] = {}
    for _ in range(BATCH):
        # a newsletter of thousands must not hold back a receipt or a reply from support
        row = await _next_due(session, NOT_BULK) or await _next_due(session, IS_BULK)
        if row is None:
            break
        # one person per letter, read inside its own transaction: a queue, not a page of rows
        user = await session.get(User, row.user_id) if row.user_id else None
        key = (row.kind, row.lang)
        if key not in wording:
            wording[key] = await letter_texts.overrides(session, *key)
        sent += await _send_one(row, user, wording[key])
        await session.commit()
    return sent


async def _next_due(session: AsyncSession, which: str) -> Email | None:
    """The oldest due letter of one group, locked; `which` is the literal condition of its index."""
    return await session.scalar(
        select(Email)
        .where(Email.status == "queued", text(which), Email.next_at <= datetime.now(UTC))
        .order_by(Email.next_at, Email.id)
        .limit(1)
        .with_for_update(skip_locked=True)
    )


async def _send_one(row: Email, user: User | None, overrides: dict[str, str]) -> int:
    kind = KINDS.get(row.kind)
    if kind is None:
        _finish(row, "failed", "unknown kind")
        return 0
    if not _can_receive(user, kind.consent):
        _finish(row, "skipped", "no address, account closed or letters switched off")
        return 0
    assert user is not None
    letter = kind.build(row.lang, row.payload, overrides)
    error = await mail.try_send(user.email, render(letter), letter.sender, key=f"email-{row.id}")
    row.to_email, row.subject, row.attempts = user.email, letter.subject[:300], row.attempts + 1
    if error is None:
        _finish(row, "sent", None)
        row.sent_at = datetime.now(UTC)
        return 1
    if row.attempts >= MAX_ATTEMPTS:
        _finish(row, "failed", error)
    else:
        row.error, row.next_at = error, datetime.now(UTC) + RETRY_AFTER * row.attempts
    return 0


def _finish(row: Email, status: str, error: str | None) -> None:
    """A letter that will not be tried again keeps no copy of what it was built from: support texts,
    a candidate's name and chat links are personal data with no use left."""
    row.status, row.error, row.payload = status, error, {}
