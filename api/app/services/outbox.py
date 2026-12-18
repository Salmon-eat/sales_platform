"""The way every letter leaves the site, and its trace in the history (models.email).

- `deliver`: a notice to a person who can be reached (active, has an address, letters switched on).
- `record`: send a ready letter now and write down how it went (the sign-in code, the worker's notices).
- `queue`: an event letter, written in the transaction of the event; the worker sends it (`send_due`).
"""

import logging
from collections.abc import Mapping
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


async def queue(
    session: AsyncSession,
    kind: str,
    user: User,
    payload: Mapping[str, Any],
    *,
    ref: str | None = None,
    delay: timedelta | None = None,
) -> None:
    """A letter about an event, sent by the worker once the event is committed. With a ref, the same
    event never queues a second letter (a repeated payment callback, a second click on approve)."""
    if kind not in KINDS:
        raise ValueError(f"unknown letter kind {kind!r}")
    await session.execute(
        insert(Email)
        .values(
            kind=kind,
            sender=KINDS[kind].sender,
            user_id=user.id,
            lang=language_of(user),
            payload=dict(payload),
            ref=ref,
            next_at=datetime.now(UTC) + (delay or timedelta()),
        )
        .on_conflict_do_nothing(index_elements=["ref"])
    )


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

    The rows are locked while they are sent, so two workers never send the same letter; a letter the
    mail service refused waits RETRY_AFTER and is given up after MAX_ATTEMPTS."""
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
    people = {
        u.id: u
        for u in await session.scalars(
            select(User).where(User.id.in_({r.user_id for r in rows if r.user_id}))
        )
    }
    sent = 0
    for row in rows:
        kind = KINDS.get(row.kind)
        user = people.get(row.user_id) if row.user_id else None
        if kind is None:
            row.status, row.error = "failed", "unknown kind"
            continue
        if not _can_receive(user, kind.optional):
            row.status, row.error = "skipped", "no address, account closed or letters switched off"
            continue
        assert user is not None
        letter = kind.build(row.lang, row.payload, None)
        error = await mail.try_send(user.email, render(letter), letter.sender)
        row.to_email, row.subject, row.attempts = user.email, letter.subject[:300], row.attempts + 1
        if error is None:
            row.status, row.sent_at, row.error = "sent", datetime.now(UTC), None
            sent += 1
        elif row.attempts >= MAX_ATTEMPTS:
            row.status, row.error = "failed", error
        else:
            row.error, row.next_at = error, datetime.now(UTC) + RETRY_AFTER * row.attempts
    await session.commit()
    return sent
