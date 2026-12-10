"""Reviews of a seller, and the public page that shows them.

The main rule: only somebody who wrote to the seller about one of their ads may review them. A rating
from a person who never got in touch tells the next buyer nothing and is easy to abuse.
"""

from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import Conversation, Listing, SellerReview, User
from app.services.listings import public_cards

SELLER_ADS = 12


async def _talked_to(session: AsyncSession, author: User, seller_id: int) -> bool:
    return bool(
        await session.scalar(
            select(Conversation.id)
            .where(Conversation.buyer_id == author.id, Conversation.seller_id == seller_id)
            .limit(1)
        )
    )


async def rating_of(session: AsyncSession, seller_id: int) -> tuple[float | None, int]:
    return (await ratings_of(session, [seller_id]))[seller_id]


async def ratings_of(session: AsyncSession, seller_ids: list[int]) -> dict[int, tuple[float | None, int]]:
    """The average and the number of visible reviews of each seller, in one query for a whole list."""
    rows = await session.execute(
        select(SellerReview.seller_id, func.avg(SellerReview.rating), func.count())
        .where(SellerReview.seller_id.in_(seller_ids), SellerReview.is_hidden.is_(False))
        .group_by(SellerReview.seller_id)
    )
    found = {seller: (round(float(average), 2), int(count)) for seller, average, count in rows}
    return {seller: found.get(seller, (None, 0)) for seller in seller_ids}


async def leave(
    session: AsyncSession,
    author: User,
    seller_id: int,
    rating: int,
    text: str,
    listing_id: int | None,
) -> SellerReview:
    if seller_id == author.id:
        raise HTTPException(status.HTTP_409_CONFLICT, "not_yourself")
    seller = await session.get(User, seller_id)
    if seller is None or seller.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    if not await _talked_to(session, author, seller_id):
        # writing to them about an ad is what makes a review possible
        raise HTTPException(status.HTTP_409_CONFLICT, "no_deal")

    review = await session.scalar(
        select(SellerReview).where(
            SellerReview.seller_id == seller_id, SellerReview.author_id == author.id
        )
    )
    if review is None:
        review = SellerReview(seller_id=seller_id, author_id=author.id)
        session.add(review)
    # writing again after withdrawing brings the review back, still under the team's decision
    review.rating, review.text, review.listing_id, review.withdrawn_at = rating, text, listing_id, None
    await session.commit()
    await session.refresh(review)
    return review


async def remove(session: AsyncSession, author: User, seller_id: int) -> None:
    # locked like set_hidden(): withdrawing and showing the same review never interleave
    review = await session.scalar(
        select(SellerReview)
        .where(SellerReview.seller_id == seller_id, SellerReview.author_id == author.id)
        .with_for_update()
    )
    if review is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    if review.is_hidden:
        # the team's decision stays with this author and seller: the text goes, the hidden row is kept,
        # so writing again updates it (still hidden) instead of starting a fresh, visible review
        review.text, review.reply, review.withdrawn_at = "", None, datetime.now(UTC)
    else:
        await session.delete(review)
    await session.commit()


async def answer(session: AsyncSession, seller: User, review_id: int, text: str) -> SellerReview:
    """The seller's reply to a review of themselves; answering again replaces it."""
    review = await session.scalar(
        select(SellerReview).where(SellerReview.id == review_id, SellerReview.seller_id == seller.id)
    )
    if review is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    review.reply, review.replied_at = text, datetime.now(UTC)
    await session.commit()
    await session.refresh(review)
    return review


def _shown_name(person: User | None) -> str:
    if person is None or person.deleted_at is not None:
        return "—"
    return person.name or (person.email.split("@")[0] if person.email else "—")


async def as_dicts(session: AsyncSession, reviews: list[SellerReview]) -> list[dict]:
    """Reviews as the pages show them; the authors' and sellers' names come in one query for the list."""
    ids = {review.author_id for review in reviews} | {review.seller_id for review in reviews}
    people = (
        {person.id: person for person in await session.scalars(select(User).where(User.id.in_(ids)))}
        if ids
        else {}
    )
    return [
        {
            "id": review.id,
            "rating": review.rating,
            "text": review.text,
            "reply": review.reply,
            "replied_at": review.replied_at,
            "author_name": _shown_name(people.get(review.author_id)),
            "seller_name": _shown_name(people.get(review.seller_id)),
            "listing_id": review.listing_id,
            "created_at": review.created_at,
        }
        for review in reviews
    ]


async def as_dict(session: AsyncSession, review: SellerReview) -> dict:
    return (await as_dicts(session, [review]))[0]


async def about(session: AsyncSession, seller_id: int, limit: int = 20) -> list[dict]:
    rows = (
        await session.scalars(
            select(SellerReview)
            .where(SellerReview.seller_id == seller_id, SellerReview.is_hidden.is_(False))
            .order_by(SellerReview.created_at.desc())
            .limit(limit)
        )
    ).all()
    return await as_dicts(session, list(rows))


async def written_by(session: AsyncSession, author: User) -> list[dict]:
    rows = (
        await session.scalars(
            select(SellerReview)
            .where(SellerReview.author_id == author.id, SellerReview.withdrawn_at.is_(None))
            .order_by(SellerReview.created_at.desc())
        )
    ).all()
    return await as_dicts(session, list(rows))


async def seller_page(session: AsyncSession, seller_id: int, lang: str) -> dict:
    """The public page of a person who sells: who they are, how they are rated, what they have now."""
    seller = await session.get(User, seller_id)
    if seller is None or not seller.is_active or seller.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")

    average, count = await rating_of(session, seller_id)
    rows = (
        await session.scalars(
            select(Listing)
            .where(Listing.owner_id == seller_id, Listing.status == "active")
            .options(selectinload(Listing.translations))
            .order_by(Listing.published_at.desc())
            .limit(SELLER_ADS)
        )
    ).all()
    return {
        "id": seller.id,
        "name": _shown_name(seller),
        "since": seller.created_at,
        "rating": average,
        "reviews_count": count,
        "reviews": await about(session, seller_id),
        "listings": await public_cards(session, list(rows), lang),
    }


# ---------------------------------------------------------------------------- moderation


async def for_staff(session: AsyncSession, *, hidden: bool, page: int, per_page: int) -> dict:
    """Newest first: what readers see now (hidden=False), or what the team has taken down."""
    cond = SellerReview.is_hidden.is_(hidden)
    total = await session.scalar(select(func.count()).select_from(SellerReview).where(cond)) or 0
    rows = (
        await session.scalars(
            select(SellerReview)
            .where(cond)
            .order_by(SellerReview.created_at.desc())
            .offset((page - 1) * per_page)
            .limit(per_page)
        )
    ).all()
    items = [
        {
            **shown,
            "seller_id": row.seller_id,
            "is_hidden": row.is_hidden,
            "withdrawn": row.withdrawn_at is not None,
        }
        for row, shown in zip(rows, await as_dicts(session, list(rows)), strict=True)
    ]
    return {"items": items, "total": total, "page": page, "per_page": per_page}


async def set_hidden(session: AsyncSession, review_id: int, hidden: bool) -> None:
    """A hidden review leaves the seller's page and their rating; it is kept, so it can come back.
    Who did it and when is in the staff journal."""
    # the row is locked until the commit, so a withdrawal arriving at the same moment waits and is seen
    review = await session.get(SellerReview, review_id, with_for_update=True, populate_existing=True)
    if review is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    if not hidden and review.withdrawn_at is not None:
        # its author took it back: showing it would publish a rating nobody stands behind any more
        raise HTTPException(status.HTTP_409_CONFLICT, "withdrawn")
    review.is_hidden = hidden
    await session.commit()
