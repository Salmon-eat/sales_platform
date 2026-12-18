"""Queuing the letter an event deserves: what each one says is taken here, when the event happens.

The places where things happen (a payment, the moderation queue, the firms queue, an answer to a vacancy,
a manager's reply) call one function each and commit as they always did: the letter goes with the commit
or not at all. Each letter is named by its event (ref), so the same event never sends twice.
"""

from datetime import UTC, date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.sections import is_jobs_section
from app.models import (
    Application,
    ApplicationMessage,
    Company,
    Email,
    Listing,
    Order,
    Plan,
    Product,
    Section,
    Subscription,
    User,
)
from app.models.i18n import url_prefix
from app.services.chat_notify import _short
from app.services.listings import public_cards
from app.services.notify import language_of
from app.services.outbox import Queued, queue, queue_many

# a plan's end is announced this many days before
SUBSCRIPTION_NOTICE_DAYS = 7
# a manager often answers in two or three messages: wait a little and send one letter
SUPPORT_DELAY = timedelta(minutes=3)


async def _user(session: AsyncSession, user_id: int | None) -> User | None:
    return await session.get(User, user_id) if user_id else None


async def _ad(session: AsyncSession, listing: Listing, lang: str) -> dict:
    """The ad as its author will see it in the letter: title, link and first photo in their language."""
    # read again with its texts: callers hold it loaded in many ways (and texts load only on request)
    fresh = await session.scalar(
        select(Listing)
        .where(Listing.id == listing.id)
        .options(selectinload(Listing.translations))
        .execution_options(populate_existing=True)
    )
    card = (await public_cards(session, [fresh or listing], lang))[0]
    return {"title": card.title, "url": f"/{url_prefix(lang)}/{card.path}", "photo": card.photo}


async def order_paid(session: AsyncSession, order: Order) -> None:
    user = await _user(session, order.user_id)
    if user is None:
        return
    product = await session.scalar(select(Product).where(Product.key == order.product))
    payload = {
        "order": order.id,
        "product": product.name if product else order.product,
        "amount": order.amount,
        "currency": order.currency,
        "days": order.days or None,
    }
    await queue(session, "payment_ok", user, payload, ref=f"order:{order.id}")


async def listing_checked(session: AsyncSession, listing: Listing) -> None:
    """After moderation: published or sent back. Each check of the same ad is its own event."""
    user = await _user(session, listing.owner_id)
    if user is None or listing.status not in ("active", "rejected"):
        return
    kind = "ad_published" if listing.status == "active" else "ad_rejected"
    stamp = int((listing.moderated_at or datetime.now(UTC)).timestamp())
    payload = await _ad(session, listing, language_of(user))
    await queue(session, kind, user, payload, ref=f"listing:{listing.id}:{stamp}")


async def company_checked(session: AsyncSession, company: Company, kind: str) -> None:
    """company_approved, company_rejected or company_verified."""
    user = await _user(session, company.owner_id)
    if user is None:
        return
    when = company.verified_at if kind == "company_verified" else company.moderated_at
    stamp = int((when or datetime.now(UTC)).timestamp())
    payload = {"name": company.name, "slug": company.slug if company.status == "active" else None}
    await queue(session, kind, user, payload, ref=f"company:{company.id}:{kind}:{stamp}")


async def vacancy_answered(session: AsyncSession, application: Application, listing: Listing) -> None:
    """Somebody answered a vacancy a person posted themselves (an agency's own vacancy has no author).
    Only a live vacancy: a form can name any ad, and the seller of a sofa gets no "answer to your job"."""
    if listing.status != "active":
        return
    section_key = await session.scalar(select(Section.key).where(Section.id == listing.section_id))
    if not is_jobs_section(section_key):
        return
    user = await _user(session, listing.owner_id)
    if user is None or user.id == application.user_id:
        return
    payload = {"title": (await _ad(session, listing, language_of(user)))["title"], "name": application.name}
    await queue(session, "job_response", user, payload, ref=f"application:{application.id}")


async def support_replied(
    session: AsyncSession, application: Application, message: ApplicationMessage
) -> None:
    """A manager answered in the site chat. One letter for a burst of answers: while one waits to go,
    the next answers add nothing (the chat shows them all)."""
    user = await _user(session, application.user_id)
    if user is None:
        return
    waiting = await session.scalar(
        select(Email.id).where(
            Email.kind == "support_reply",
            Email.status == "queued",
            Email.payload["number"].astext == str(application.id),
        )
    )
    if waiting:
        return
    payload = {"number": application.id, "text": _short(message.text, 300), "token": application.chat_token}
    await queue(session, "support_reply", user, payload, ref=f"support:{message.id}", delay=SUPPORT_DELAY)


async def subscriptions_ending(session: AsyncSession, today: date | None = None) -> int:
    """Worker job: one letter per plan that ends within SUBSCRIPTION_NOTICE_DAYS. The ref names the end
    date, so a plan extended to a new end gets a new reminder. Returns how many were new."""
    today = today or datetime.now(UTC).date()
    rows = (
        await session.execute(
            select(Subscription, Plan)
            .join(Plan, Plan.id == Subscription.plan_id)
            .where(
                Subscription.status == "active",
                Subscription.ends_on >= today,
                Subscription.ends_on <= today + timedelta(days=SUBSCRIPTION_NOTICE_DAYS),
            )
        )
    ).all()
    company_ids = {sub.company_id for sub, _ in rows if sub.company_id}
    owners = {
        c.id: c.owner_id for c in await session.scalars(select(Company).where(Company.id.in_(company_ids)))
    }
    user_ids = {sub.user_id or owners.get(sub.company_id or 0) for sub, _ in rows} - {None}
    people = {u.id: u for u in await session.scalars(select(User).where(User.id.in_(user_ids)))}
    letters = [
        Queued(
            "subscription_ending",
            user,
            {"plan": plan.name, "ends_on": sub.ends_on.isoformat()},
            ref=f"subscription:{sub.id}:{sub.ends_on}",
        )
        for sub, plan in rows
        if (user := people.get(sub.user_id or owners.get(sub.company_id or 0) or 0)) is not None
    ]
    queued = await queue_many(session, letters)
    await session.commit()
    return queued
