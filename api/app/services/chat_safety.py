"""Keeping a conversation safe: blocking the other side, and reporting one message to the team.

A block works both ways: while it stands, neither person can write to the other in any conversation,
so the blocked one cannot keep answering. Only the person who blocked can lift it. A message can be
reported only by the person it was written to; the team sees the text and may block the sender's
account, exactly as with a reported ad."""

from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import and_, delete, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Conversation, ConversationMessage, MessageReport, User, UserBlock
from app.services.reports import block_user


async def blocked_between(session: AsyncSession, one: int, other: int) -> bool:
    return bool(
        await session.scalar(
            select(func.count())
            .select_from(UserBlock)
            .where(
                or_(
                    and_(UserBlock.blocker_id == one, UserBlock.blocked_id == other),
                    and_(UserBlock.blocker_id == other, UserBlock.blocked_id == one),
                )
            )
        )
    )


async def i_blocked(session: AsyncSession, me: int, other: int) -> bool:
    return await session.get(UserBlock, (me, other)) is not None


async def ensure_can_write(session: AsyncSession, me: int, other: int) -> None:
    if await blocked_between(session, me, other):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "blocked")


async def block(session: AsyncSession, chat: Conversation, user: User) -> None:
    other = chat.other_side(user.id)
    await session.execute(
        insert(UserBlock).values(blocker_id=user.id, blocked_id=other).on_conflict_do_nothing()
    )
    await session.commit()


async def unblock(session: AsyncSession, chat: Conversation, user: User) -> None:
    other = chat.other_side(user.id)
    await session.execute(
        delete(UserBlock).where(UserBlock.blocker_id == user.id, UserBlock.blocked_id == other)
    )
    await session.commit()


async def report_message(
    session: AsyncSession, chat: Conversation, user: User, message_id: int, reason: str
) -> None:
    """Only a message the other side wrote in this very conversation can be reported, once per person."""
    message = await session.scalar(
        select(ConversationMessage).where(
            ConversationMessage.id == message_id, ConversationMessage.conversation_id == chat.id
        )
    )
    if message is None or message.sender_id == user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    await session.execute(
        insert(MessageReport)
        .values(message_id=message.id, reporter_id=user.id, reason=reason)
        .on_conflict_do_nothing()
    )
    await session.commit()


# ---------------------------------------------------------------------------- the team's side


async def waiting(session: AsyncSession) -> int:
    return await session.scalar(select(func.count()).where(MessageReport.status == "new")) or 0


async def queue(session: AsyncSession, limit: int = 50) -> list[dict]:
    """Oldest first, with the message itself and who wrote it, so nobody has to open the chat."""
    rows = (
        await session.execute(
            select(MessageReport, ConversationMessage)
            .join(ConversationMessage, ConversationMessage.id == MessageReport.message_id)
            .where(MessageReport.status == "new")
            .order_by(MessageReport.created_at)
            .limit(limit)
        )
    ).all()
    out = []
    for report, message in rows:
        sender = await session.get(User, message.sender_id) if message.sender_id else None
        out.append(
            {
                "id": report.id,
                "reason": report.reason,
                "created_at": report.created_at,
                "message_text": message.text,
                "message_at": message.created_at,
                "sender_id": sender.id if sender else None,
                "sender_name": (sender.name or "—") if sender and sender.deleted_at is None else "—",
                "sender_active": sender.is_active if sender else None,
            }
        )
    return out


async def resolve(
    session: AsyncSession, report_id: int, action: str, staff: User, block_reason: str | None = None
) -> None:
    """accept: the complaint is right (and, with a reason, the sender's account is blocked);
    reject: nothing wrong with the message."""
    report = await session.get(MessageReport, report_id, with_for_update=True)
    if report is None or report.status != "new":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    report.status = "accepted" if action == "accept" else "rejected"
    report.reviewed_by, report.reviewed_at = staff.id, datetime.now(UTC)
    if action == "accept" and block_reason:
        message = await session.get(ConversationMessage, report.message_id)
        if message is not None and message.sender_id:
            await block_user(session, message.sender_id, block_reason)
    await session.commit()
