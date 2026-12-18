"""The directory of firms: writing one's own page, and finding somebody else's.

A firm page is moderated like an ad: a person reviews it before it appears. Its rating comes from the
reviews of its owner, so a company cannot collect ratings separately from the person behind it.
"""

from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.slug import slugify
from app.models import Category, Company, Listing, Location, Section, User
from app.models.company import MAX_CATEGORIES, shown_publicly
from app.models.i18n import tr
from app.schemas.company import CompanyCard, CompanyIn, CompanyOut, MyCompanyOut
from app.services import event_notices, reviews

EDITABLE = ("draft", "pending", "active", "rejected", "hidden")


def _not_found() -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, "not_found")


async def _free_slug(session: AsyncSession, name: str, company_id: int | None) -> str:
    """The firm's name as an address; a second firm with the same name gets a number."""
    base = slugify(name)[:120] or "empresa"
    candidate = base
    for suffix in range(2, 60):
        clash = await session.scalar(
            select(Company.id).where(Company.slug == candidate, Company.id != (company_id or 0))
        )
        if clash is None:
            return candidate
        candidate = f"{base}-{suffix}"
    return f"{base}-{datetime.now(UTC):%Y%m%d%H%M%S}"


async def get_own(session: AsyncSession, user: User) -> Company | None:
    return await session.scalar(select(Company).where(Company.owner_id == user.id))


async def save(session: AsyncSession, user: User, data: CompanyIn) -> Company:
    if len(data.category_ids) > MAX_CATEGORIES:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "too_many_categories")
    if data.category_ids:
        found = await session.scalars(select(Category.id).where(Category.id.in_(data.category_ids)))
        if len(set(found.all())) != len(data.category_ids):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "category_not_found")
    if data.city_id is not None:
        city = await session.get(Location, data.city_id)
        if city is None or city.level not in ("municipio", "localidad"):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "city_not_found")

    company = await get_own(session, user)
    if company is None:
        company = Company(owner_id=user.id, name=data.name, slug="")
        session.add(company)
    elif company.status not in EDITABLE:
        raise HTTPException(status.HTTP_409_CONFLICT, "not_editable")

    renamed = company.name != data.name or not company.slug
    for field, value in data.model_dump().items():
        setattr(company, field, value)
    if renamed:
        company.slug = await _free_slug(session, data.name, company.id)
    # an edited page goes back to moderation, like an edited ad
    if company.status == "active":
        company.status = "pending"
    await session.commit()
    await session.refresh(company)
    return company


async def act(session: AsyncSession, user: User, action: str) -> Company:
    company = await get_own(session, user)
    if company is None:
        raise _not_found()
    if action == "submit":
        if company.status not in ("draft", "rejected", "hidden"):
            raise HTTPException(status.HTTP_409_CONFLICT, "not_submittable")
        company.status = "pending"
        company.reject_reason = company.reject_note = None
    elif action == "hide":
        company.status = "hidden"
    elif action == "reopen":
        if company.status != "hidden":
            raise HTTPException(status.HTTP_409_CONFLICT, "not_hidden")
        company.status = "pending"
    else:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "unknown_action")
    await session.commit()
    await session.refresh(company)
    return company


async def remove(session: AsyncSession, user: User) -> None:
    company = await get_own(session, user)
    if company is None:
        raise _not_found()
    await session.delete(company)
    await session.commit()


# ---------------------------------------------------------------------------- moderation


async def _owner_names(session: AsyncSession, owner_ids: set[int]) -> dict[int, str]:
    """The team's name for each firm owner, their name or else their email: one query for a whole list."""
    if not owner_ids:
        return {}
    users = await session.scalars(select(User).where(User.id.in_(owner_ids)))
    return {user.id: user.name or user.email for user in users}


async def queue(session: AsyncSession, lang: str) -> list[dict]:
    rows = (
        await session.scalars(
            select(Company).where(Company.status == "pending").order_by(Company.updated_at)
        )
    ).all()
    # the whole queue in a few queries: the cards together, the owners together
    owners = await _owner_names(session, {company.owner_id for company in rows})
    return [
        {
            **company_card.model_dump(),
            "owner_name": owners.get(company.owner_id),
            "owner_id": company.owner_id,
            "address": company.address,
            "hours": company.hours,
            "phone": company.phone,
            "email": company.email,
            "site": company.site,
            "directions": company.directions or {},
            "contact_name": company.contact_name,
            "updated_at": company.updated_at,
        }
        for company, company_card in zip(rows, await cards(session, list(rows), lang), strict=True)
    ]


async def approve(session: AsyncSession, company_id: int, staff: User) -> None:
    company = await session.get(Company, company_id)
    if company is None:
        raise _not_found()
    now = datetime.now(UTC)
    company.status = "active"
    company.reject_reason = company.reject_note = None
    company.moderated_by, company.moderated_at = staff.id, now
    await event_notices.company_checked(session, company, "company_approved")
    await session.commit()


FIRMS_PER_PAGE = 50


async def firms(session: AsyncSession, verified: bool | None, q: str | None, page: int) -> dict:
    """Every firm that has asked for a page (drafts aside), for the team to verify or to take the check
    back: newest change first, a page at a time, with the total of matches."""
    conds = [Company.status != "draft"]
    if verified is not None:
        conds.append(Company.is_verified.is_(verified))
    if q:
        conds.append(Company.name.ilike(f"%{q}%"))
    total = await session.scalar(select(func.count()).select_from(Company).where(*conds)) or 0
    pages = -(-total // FIRMS_PER_PAGE)
    # a page past the end (the last firm of page 2 was just verified away) shows the last one there is
    page = max(1, min(page, pages))
    rows = (
        await session.scalars(
            select(Company)
            .where(*conds)
            .order_by(Company.updated_at.desc(), Company.id.desc())
            .limit(FIRMS_PER_PAGE)
            .offset((page - 1) * FIRMS_PER_PAGE)
        )
    ).all()
    owners = await _owner_names(session, {company.owner_id for company in rows})
    return {
        "items": [
            {
                "id": company.id,
                "name": company.name,
                "slug": company.slug,
                "status": company.status,
                "is_verified": company.is_verified,
                "verified_at": company.verified_at,
                "owner_name": owners.get(company.owner_id),
                "directions": company.directions or {},
                "contact_name": company.contact_name,
                "updated_at": company.updated_at,
            }
            for company in rows
        ],
        "total": total,
        "page": page,
        "pages": pages,
    }


async def set_verified(session: AsyncSession, company_id: int, verified: bool) -> None:
    """A staff member has checked the firm's documents, or takes the check back (papers expired, a
    complaint). Its ads count as a business's only while it holds (models.listing.professional_seller),
    so taking it back stops new and old ads alike from showing as professional at once. Who did it is in
    the staff journal; the page's moderator stays as it was."""
    company = await session.get(Company, company_id)
    if company is None:
        raise _not_found()
    newly = verified and not company.is_verified
    if verified != company.is_verified:
        company.is_verified = verified
        company.verified_at = datetime.now(UTC) if verified else None
    if newly:
        # only the step from unchecked to checked is news; confirming it again tells nobody anything
        await event_notices.company_checked(session, company, "company_verified")
    await session.commit()


async def reject(
    session: AsyncSession, company_id: int, staff: User, reason: str, note: str | None
) -> None:
    company = await session.get(Company, company_id)
    if company is None:
        raise _not_found()
    company.status = "rejected"
    company.reject_reason, company.reject_note = reason, note
    company.moderated_by, company.moderated_at = staff.id, datetime.now(UTC)
    await event_notices.company_checked(session, company, "company_rejected")
    await session.commit()


# ---------------------------------------------------------------------------- the catalogue


async def card(session: AsyncSession, company: Company, lang: str) -> CompanyCard:
    return (await cards(session, [company], lang))[0]


async def cards(session: AsyncSession, companies: list[Company], lang: str) -> list[CompanyCard]:
    """The public cards of a list of firms: one query per kind of detail for the whole list, not per firm."""
    if not companies:
        return []
    owners = list({c.owner_id for c in companies})
    city_ids = {c.city_id for c in companies if c.city_id}
    category_ids = {i for c in companies for i in (c.category_ids or [])}
    cities = (
        {city.id: city for city in await session.scalars(select(Location).where(Location.id.in_(city_ids)))}
        if city_ids
        else {}
    )
    categories = (
        {c.id: c for c in await session.scalars(select(Category).where(Category.id.in_(category_ids)))}
        if category_ids
        else {}
    )
    ratings = await reviews.ratings_of(session, owners)
    ads = dict(
        (
            await session.execute(
                select(Listing.owner_id, func.count())
                .where(Listing.owner_id.in_(owners), Listing.status == "active")
                .group_by(Listing.owner_id)
            )
        ).all()
    )
    out = []
    for company in companies:
        city = cities.get(company.city_id) if company.city_id else None
        average, count = ratings[company.owner_id]
        # a trade saved twice is still named once
        trades = dict.fromkeys(company.category_ids or [])
        names = [tr(categories[i].name, lang) for i in trades if i in categories]
        out.append(
            CompanyCard(
                id=company.id,
                slug=company.slug,
                name=company.name,
                about=company.about,
                lang=company.lang,
                city_name=tr(city.names, lang) if city else None,
                categories=names,
                logo=company.logo,
                is_verified=company.is_verified,
                rating=average,
                reviews_count=count,
                listings_count=ads.get(company.owner_id, 0),
            )
        )
    return out


async def detail(session: AsyncSession, company: Company, lang: str) -> CompanyOut:
    base = await card(session, company, lang)
    return CompanyOut(
        **base.model_dump(),
        owner_id=company.owner_id,
        address=company.address,
        hours=company.hours,
        site=company.site,
        created_at=company.created_at,
    )


async def mine_out(session: AsyncSession, company: Company, lang: str) -> MyCompanyOut:
    base = await detail(session, company, lang)
    return MyCompanyOut(
        **base.model_dump(),
        status=company.status,
        reject_reason=company.reject_reason,
        reject_note=company.reject_note,
        category_ids=list(company.category_ids or []),
        city_id=company.city_id,
        phone=company.phone,
        whatsapp=company.whatsapp,
        email=company.email,
        directions=dict(company.directions or {}),
        contact_name=company.contact_name,
        updated_at=company.updated_at,
    )


async def by_slug(session: AsyncSession, slug: str) -> Company:
    company = await session.scalar(select(Company).where(Company.slug == slug, shown_publicly()))
    if company is None:
        raise _not_found()
    return company


async def catalogue(
    session: AsyncSession,
    lang: str,
    q: str | None = None,
    category_id: int | None = None,
    city_slug: str | None = None,
    page: int = 1,
    per_page: int = 20,
    redis=None,
    section_key: str | None = None,
) -> dict:
    # "юридичні послуги в Малазі" ("legal services in Malaga"): the trade and the town are extracted from
    # the query, because a firm writes its page in its own words, rarely the ones people search with
    if q and redis is not None:
        from app.search.understanding import get_dictionary, understand

        guess = understand(await get_dictionary(session, redis), q)
        if guess.category and category_id is None:
            category_id = guess.category.id
        if guess.place and city_slug is None:
            city_slug = guess.place.slug
        q = guess.rest or None

    conds = [shown_publicly()]
    if category_id:
        # the chosen category or any of its children
        children = select(Category.id).where(Category.parent_id == category_id)
        ids = [category_id, *(await session.scalars(children)).all()]
        conds.append(Company.category_ids.overlap(ids))
    if section_key:
        # firms of a trade: any of their categories in the section ("inmobiliaria" -> estate agents)
        in_section = select(Category.id).join(Section, Section.id == Category.section_id)
        ids = (await session.scalars(in_section.where(Section.key == section_key))).all()
        conds.append(Company.category_ids.overlap(list(ids) or [0]))
    if city_slug:
        city = await session.scalar(select(Location).where(Location.slug == city_slug))
        conds.append(Company.city_id == (city.id if city else 0))
    if q:
        needle = f"%{q.strip()}%"
        conds.append(or_(Company.name.ilike(needle), Company.about.ilike(needle)))

    total = await session.scalar(select(func.count()).select_from(Company).where(*conds)) or 0
    rows = (
        await session.scalars(
            select(Company)
            .where(*conds)
            # paid placement first, then the verified ones, then whoever changed something last
            .order_by(
                func.coalesce(Company.promoted_until, func.now() - text("interval '1 day'")).desc(),
                Company.is_verified.desc(),
                Company.updated_at.desc(),
            )
            .offset((page - 1) * per_page)
            .limit(per_page)
        )
    ).all()
    return {
        "items": await cards(session, list(rows), lang),
        "total": total,
        "page": page,
        "per_page": per_page,
    }


async def company_listings(session: AsyncSession, company: Company, lang: str):
    from app.services.listings import public_cards

    rows = (
        await session.scalars(
            select(Listing)
            .where(Listing.owner_id == company.owner_id, Listing.status == "active")
            .options(selectinload(Listing.translations))
            .order_by(Listing.published_at.desc())
            .limit(12)
        )
    ).all()
    return await public_cards(session, list(rows), lang)
