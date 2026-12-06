"""The automatic look at an ad before a person sees it.

Nothing here rejects an ad on its own, except a plain repeat of one the same person already posted.
Everything else is a note for the moderator: "there is a phone number in the text", "this word is
usually a scam". The moderator decides; screening only points at what to check first.
"""

import re
from collections.abc import Iterable, Mapping
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Listing, ListingTranslation, StopWord

DUPLICATE_WINDOW = timedelta(days=30)

# a phone number written in any of the usual ways, an email, a link, a messenger handle
PHONE = re.compile(r"(?:\+?\d[\s().-]?){9,}")
EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.]{2,}")
LINK = re.compile(r"(?:https?://|www\.)\S+|\b[\w-]+\.(?:com|es|net|org|ru|ua|info|biz)\b", re.I)
HANDLE = re.compile(r"(?:^|\s)@[A-Za-z][\w]{4,}")

FLAG_LABELS = {
    "contact_in_text": "a phone, email or link inside the text",
    "link_in_title": "a link in the title",
}


PUNCTUATION = re.compile(r"[^\w\s]+", re.UNICODE)


def normalize_word(text: str) -> str:
    """Lowercase, punctuation as spaces, single spaces: "Купить-права!" ("buy a licence!") and
    "купить  права" across a line break become one form. Stop words and ad texts both go through it."""
    return " ".join(PUNCTUATION.sub(" ", text.lower()).split())


async def stop_words(session: AsyncSession) -> dict[str, list[str]]:
    """The team's current list, by group (edited in the admin)."""
    grouped: dict[str, list[str]] = {}
    for row in await session.scalars(select(StopWord).order_by(StopWord.group, StopWord.word)):
        grouped.setdefault(row.group, []).append(row.word)
    return grouped


async def check(session: AsyncSession, title: str, description: str) -> list[str]:
    """Flags for one ad's text against the stop words as they are right now."""
    return check_text(title, description, await stop_words(session))


def check_text(title: str, description: str, words_by_group: Mapping[str, Iterable[str]]) -> list[str]:
    """Flags for one ad's text, in the order a moderator would want to see them."""
    flags: list[str] = []
    body = f"{title}\n{description}"
    if PHONE.search(body) or EMAIL.search(body) or LINK.search(body) or HANDLE.search(body):
        # contacts belong in the contact fields, where the site can protect them from harvesters
        flags.append("contact_in_text")
    if LINK.search(title):
        flags.append("link_in_title")
    # each field on its own, so a phrase never matches across the end of the title and the description
    fields = [f" {normalize_word(field)} " for field in (title, description)]
    for group, words in words_by_group.items():
        # stems: "предоплат" (prepayment) catches both "предоплата" and "предоплату"
        if any(word in field for field in fields for word in words):
            flags.append(f"stop_word:{group}")
    return flags


async def is_duplicate(
    session: AsyncSession, owner_id: int, title: str, category_id: int, listing_id: int | None
) -> bool:
    """The same person posting the same title in the same category again within a month."""
    query = (
        select(func.count())
        .select_from(Listing)
        .join(ListingTranslation, ListingTranslation.listing_id == Listing.id)
        .where(
            Listing.owner_id == owner_id,
            Listing.category_id == category_id,
            Listing.status.in_(("pending", "active", "paused")),
            Listing.created_at > datetime.now(UTC) - DUPLICATE_WINDOW,
            func.lower(func.trim(ListingTranslation.title)) == title.strip().lower(),
        )
    )
    if listing_id is not None:
        query = query.where(Listing.id != listing_id)
    return bool(await session.scalar(query))
