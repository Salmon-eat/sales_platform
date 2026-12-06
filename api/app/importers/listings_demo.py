"""Demo listings for development. Uses save_listing(), so the seed is validated like the admin form."""

import json
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path

from sqlalchemy import delete, exists, func, select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    Application,
    Category,
    Conversation,
    Listing,
    ListingTranslation,
    Location,
    User,
    UserRole,
)
from app.schemas.listing import ListingIn
from app.services.listings import save_listing

SEED_FILE = Path(__file__).resolve().parents[2] / "seeds" / "listings_demo.json"


async def seed_demo_listings(session: AsyncSession) -> int:
    if await session.scalar(select(func.count()).select_from(Listing)):
        return 0
    author = await session.scalar(select(User).where(User.role == UserRole.ADMIN).order_by(User.id).limit(1))
    if author is None:
        raise RuntimeError("create an admin first: python -m app.cli create-staff ...")

    data = json.loads(SEED_FILE.read_text(encoding="utf-8"))
    now = datetime.now(UTC)
    created = 0
    for item in data["listings"]:
        category_id = await session.scalar(
            select(Category.id).where(Category.slug["es"].astext == item["category"])
        )
        location_id = None
        if item["city"]:
            location_id = await session.scalar(
                select(Location.id).where(Location.slug == item["city"], Location.level == "municipio")
            )
            if location_id is None:
                raise RuntimeError(f"location {item['city']} not found; run import-locations first")

        payload = ListingIn(
            category_id=category_id,
            location_scope="local" if item["city"] else "spain_wide",
            location_id=location_id,
            translations=[{"lang": lang, **text} for lang, text in item["translations"].items()],
            **{
                k: item[k]
                for k in (
                    "salary_min",
                    "salary_max",
                    "salary_period",
                    "housing",
                    "no_language",
                    "no_experience",
                    "schedule",
                    "contract",
                    "attributes",
                    "source",
                    "employer_name",
                    "is_pinned",
                )
                if k in item
            },  # fmt: skip
        )
        listing = await save_listing(session, author, payload)

        if item["status"] != "draft":
            published = now - timedelta(hours=item.get("hours_ago", 1))
            listing.published_at = published
            listing.expires_at = now + timedelta(days=item.get("expires_in_days", 30))
            listing.status = item["status"]
            await session.commit()
        created += 1
    return created


@dataclass(frozen=True)
class DemoRemoval:
    found: int  # seeded vacancies still on the board
    kept: int  # of those, the ones real people already answered: left in place
    deleted: int


def _seeded() -> set[tuple[str, str]]:
    """(category slug, title) for every vacancy in the seed, in each language it was written in.
    The seed left no mark on the rows, so its own texts are what tells a demo vacancy apart."""
    data = json.loads(SEED_FILE.read_text(encoding="utf-8"))
    return {
        (item["category"], text["title"])
        for item in data["listings"]
        for text in item["translations"].values()
    }


async def delete_demo_listings(session: AsyncSession, *, apply: bool) -> DemoRemoval:
    """The seeded vacancies: posted by the team (no owning account, as save_listing leaves a staff
    post) with the seed's exact title in the seed's category. One that has an application or a
    conversation is kept: deleting it would take real people's messages with it. Without apply,
    only counts."""
    pairs = list(_seeded())
    demo = (
        select(Listing.id)
        .join(Category, Category.id == Listing.category_id)
        .join(ListingTranslation, ListingTranslation.listing_id == Listing.id)
        .where(
            Listing.owner_id.is_(None),
            tuple_(Category.slug["es"].astext, ListingTranslation.title).in_(pairs),
        )
        .distinct()
    )
    found = list(await session.scalars(demo))
    unanswered = ~(
        exists().where(Application.listing_id == Listing.id)
        | exists().where(Conversation.listing_id == Listing.id)
    )
    if apply and found:
        # a new chat needs the ad row, so it waits for this lock; the answers are read after it
        await session.execute(select(Listing.id).where(Listing.id.in_(found)).with_for_update())
    removable = list(await session.scalars(select(Listing.id).where(Listing.id.in_(found), unanswered)))
    deleted = 0
    if apply and removable:
        # the same check once more inside the delete, for an application sent in the meantime
        result = await session.execute(delete(Listing).where(Listing.id.in_(removable), unanswered))
        deleted = result.rowcount or 0
    if apply:
        await session.commit()
    return DemoRemoval(
        found=len(found), kept=len(found) - (deleted if apply else len(removable)), deleted=deleted
    )
