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

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Email, User
from app.services import mail
from app.services.event_letters import KINDS
from app.services.letters import Letter, render
from app.services.notify import language_of, reachable

log = logging.getLogger("bazarcito.outbox")

# a letter the mail service refused is tried again later, then given up
MAX_ATTEMPTS = 3
RETRY_AFTER = timedelta(minutes=15)
BATCH = 50
# how long a run holds the letters it took; longer than sending a whole batch can take
LEASE = timedelta(minutes=10)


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
    added = await session.scalars(
        insert(Email).values(rows).on_conflict_do_nothing(index_elements=["ref"]).returning(Email.id)
    )
    return len(added.all())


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


def _can_receive(user: User | None, optional: bool) -> bool:
    if user is None or not user.is_active or not user.email:
        return False
    return user.notify_email or not optional


async def send_due(session: AsyncSession) -> int:
    """Worker job: send the queued letters that are due. Returns how many went out.

    The batch is first leased (pushed LEASE into the future) and committed, so no other run takes it;
    then every letter is sent and committed on its own. A crash loses at most the letter in flight,
    which comes back when the lease ends, and the mail service drops the repeat by its idempotency
    key. A letter the service refused waits RETRY_AFTER and is given up after MAX_ATTEMPTS."""
    now = datetime.now(UTC)
    rows = list(
        await session.scalars(
            select(Email)
            .where(Email.status == "queued", Email.next_at <= now)
            .order_by(Email.next_at, Email.id)
            .limit(BATCH)
            .with_for_update(skip_locked=True)
        )
    )
    if not rows:
        return 0
    for row in rows:
        row.next_at = now + LEASE
    await session.commit()

    people = {
        u.id: u
        for u in await session.scalars(
            select(User).where(User.id.in_({r.user_id for r in rows if r.user_id}))
        )
    }
    sent = 0
    for row in rows:
        sent += await _send_one(row, people.get(row.user_id) if row.user_id else None)
        await session.commit()
    return sent


async def _send_one(row: Email, user: User | None) -> int:
    kind = KINDS.get(row.kind)
    if kind is None:
        _finish(row, "failed", "unknown kind")
        return 0
    if not _can_receive(user, kind.optional):
        _finish(row, "skipped", "no address, account closed or letters switched off")
        return 0
    assert user is not None
    letter = kind.build(row.lang, row.payload, None)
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
