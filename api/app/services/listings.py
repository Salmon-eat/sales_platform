from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import (
    AttributeDefinition,
    Category,
    Listing,
    ListingPhoto,
    ListingTranslation,
    Location,
    Section,
    User,
    UserRole,
)
from app.models.i18n import LANGS, tr
from app.models.listing import professional_seller
from app.schemas.listing import (
    AdminListingDetail,
    AdminListingItem,
    ListingCard,
    ListingCategoryRef,
    ListingIn,
    LocationBrief,
    TranslationOut,
)
from app.seo.paths import listing_path
from app.services import listing_point, questions
from app.services.attributes import attribute_specs
from app.services.card_tags import card_tags
from app.services.listing_point import PinChange, PinTooFar, Placement, point_of
from app.services.listing_rules import (
    TransitionError,
    apply_action,
    listing_slug,
    monthly_min,
    validate_attributes,
)

ADMIN_LANG = "uk"  # default language of admin lists; the admin UI sends its own (AdminLang)


def refuse_retired_kind(category: Category, listing: Listing | None) -> None:
    """A retired kind (open_for_posts false) keeps the ads it has, which can still be edited, but takes
    no new ones and none moved in from another kind. One rule for the author's and the team's forms."""
    if not category.open_for_posts and (listing is None or listing.category_id != category.id):
        raise unprocessable("category_id", "category_closed")


def own_profession(category: Category, name: str | None) -> str | None:
    """The trade an ad names in its own words: required where the category asks for it ("Other"),
    dropped everywhere else, so a stale value never follows an ad into a proper category."""
    if not category.asks_name:
        return None
    cleaned = " ".join((name or "").split())
    if len(cleaned) < 2:
        raise unprocessable("other_profession", "other_profession_required")
    return cleaned


def unprocessable(field: str, *messages: str) -> HTTPException:
    return HTTPException(
        status.HTTP_422_UNPROCESSABLE_ENTITY,
        [{"loc": ["body", field], "msg": m, "type": "value_error"} for m in messages],
    )


def can_edit(user: User, listing: Listing) -> bool:
    """Admins edit everything; managers edit the listings they created (BOLA check, spec §9)."""
    return user.role == UserRole.ADMIN or listing.created_by == user.id


def ensure_can_edit(user: User, listing: Listing) -> None:
    if not can_edit(user, listing):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the author or an admin can change this listing")


async def get_listing(session: AsyncSession, listing_id: int) -> Listing:
    listing = await session.scalar(
        select(Listing).where(Listing.id == listing_id).options(selectinload(Listing.translations))
    )
    if listing is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found")
    return listing


async def placed(
    session: AsyncSession,
    listing: Listing | None,
    chosen: Location | None,
    municipality: Location | None,
    change: PinChange,
) -> Placement:
    """The ad's point, or a 422 on the pin field when the pin is far from the town."""
    try:
        return await listing_point.place(
            session, listing=listing, chosen=chosen, municipality=municipality, change=change
        )
    except PinTooFar:
        raise unprocessable("pin", "pin_too_far") from None


async def save_listing(
    session: AsyncSession, user: User, data: ListingIn, listing: Listing | None = None
) -> Listing:
    category = await session.get(Category, data.category_id)
    if category is None:
        raise unprocessable("category_id", "category_not_found")
    section = await session.get(Section, category.section_id)
    if section is not None and section.kind == "services":
        # documents, training: permanent agency services with their own pages, not listings
        raise unprocessable("category_id", "category_is_service")
    refuse_retired_kind(category, listing)

    # location: a municipality, or a village -> its municipality + the village point
    municipality: Location | None = None
    chosen: Location | None = None
    if data.location_scope == "local":
        chosen = await session.get(Location, data.location_id)
        if chosen is None or chosen.level not in {"municipio", "localidad"}:
            raise unprocessable("location_id", "location_required")
        municipality = (
            chosen if chosen.level == "municipio" else await session.get(Location, chosen.parent_id)
        )

    attributes, errors = validate_attributes(await attribute_specs(session, category), data.attributes)
    if errors:
        raise unprocessable("attributes", *errors)
    profession = own_profession(category, data.other_profession)
    if data.salary_period == "trip" and not category.pays_per_trip:
        # only trades paid by trips (drivers, couriers), each kind marked in the taxonomy seed
        raise unprocessable("salary_period", "salary_trip_not_here")
    placement = await placed(session, listing, chosen, municipality, PinChange.of(data))

    if listing is None:
        listing = Listing(created_by=user.id, status="draft", translations=[])
        session.add(listing)

    listing.section_id = category.section_id
    listing.category_id = category.id
    listing.location_scope = data.location_scope
    listing.location_id = municipality.id if municipality else None
    listing.geog, listing.point_source = placement.geog, placement.source
    # the language shown where a translation is missing: Spanish, else the first filled one
    langs = {t.lang for t in data.translations}
    listing.original_lang = next(code for code in LANGS if code in langs)
    listing.salary_min, listing.salary_max, listing.salary_period, listing.salary_basis = (
        data.salary_min,
        data.salary_max,
        data.salary_period,
        data.salary_basis,
    )
    listing.salary_monthly_min = monthly_min(data.salary_min, data.salary_max, data.salary_period)
    listing.price, listing.price_period, listing.price_kind = data.price, data.price_period, data.price_kind
    listing.housing, listing.no_language, listing.no_experience = (
        data.housing,
        data.no_language,
        data.no_experience,
    )
    listing.schedule = list(data.schedule)
    listing.contract = data.contract
    listing.vacancies, listing.start_date = data.vacancies, data.start_date
    listing.is_urgent, listing.duration_months = data.is_urgent, data.duration_months
    listing.attributes = attributes
    listing.contact = data.contact.model_dump(exclude_none=True)
    listing.questions = questions.clean([q.model_dump() for q in data.questions])
    listing.cv_required = data.cv_required
    listing.source = data.source
    listing.employer_name = data.employer_name if data.source != "agency" else None
    listing.other_profession = profession
    listing.is_pinned = data.is_pinned
    if data.expires_at is not None:
        listing.expires_at = data.expires_at

    # translations: upsert the given languages, drop the removed ones
    location_slug = municipality.slug if municipality else None
    existing = {t.lang: t for t in listing.translations}
    keep = set()
    for t in data.translations:
        row = existing.get(t.lang)
        if row is None:
            row = ListingTranslation(lang=t.lang)
            listing.translations.append(row)
        row.title, row.description = t.title, t.description
        row.requirements, row.conditions = t.requirements, t.conditions
        row.slug = listing_slug(t.title, t.lang, location_slug)
        row.is_machine = False
        keep.add(t.lang)
    for lang, row in existing.items():
        if lang not in keep:
            listing.translations.remove(row)

    await session.commit()
    return await get_listing(session, listing.id)


PUBLISH_LANG = "es"  # admin spec §6: a draft can be saved any time, published only with the Spanish text


async def perform_action(session: AsyncSession, listing: Listing, action: str, days: int) -> Listing:
    if action == "publish" and not any(t.lang == PUBLISH_LANG for t in listing.translations):
        raise HTTPException(status.HTTP_409_CONFLICT, "publish_needs_es")
    try:
        change = apply_action(
            action,
            status=listing.status,
            published_at=listing.published_at,
            expires_at=listing.expires_at,
            closed_at=listing.closed_at,
            now=datetime.now(UTC),
            days=days,
        )
    except TransitionError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc
    # an older ad may have a salary saved before gross/net was asked: it is stated before the ad goes
    # out again, whichever way (publish, resume, extend); one already showing is left as it is
    going_out = change.status in ("pending", "active") and listing.status not in ("pending", "active")
    if going_out and listing.salary_period is not None and listing.salary_basis is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "salary_basis_required")
    if going_out and listing.salary_period == "trip":
        category = await session.get(Category, listing.category_id)
        if category is None or not category.pays_per_trip:
            raise HTTPException(status.HTTP_409_CONFLICT, "salary_trip_not_here")
    listing.status = change.status
    listing.published_at, listing.expires_at, listing.closed_at = (
        change.published_at,
        change.expires_at,
        change.closed_at,
    )
    await session.commit()
    return await get_listing(session, listing.id)


async def expire_listings(session: AsyncSession) -> int:
    """Worker job: active listings past expires_at -> expired."""
    result = await session.execute(
        update(Listing)
        .where(Listing.status == "active", Listing.expires_at.is_not(None), Listing.expires_at <= func.now())
        .values(status="expired")
    )
    await session.commit()
    return result.rowcount or 0


# ---------------------------------------------------------------------------- output helpers


async def _location_briefs(session: AsyncSession, ids: set[int], lang: str) -> dict[int, LocationBrief]:
    if not ids:
        return {}
    rows = await session.execute(select(Location).where(Location.id.in_(ids)))
    locations = rows.scalars().all()
    parents = {
        p.id: p
        for p in (
            await session.scalars(
                select(Location).where(
                    Location.id.in_({item.parent_id for item in locations if item.parent_id})
                )
            )
        ).all()
    }
    return {
        loc.id: LocationBrief(
            id=loc.id,
            level=loc.level,
            slug=loc.slug,
            name=tr(loc.names, lang),
            parent_name=tr(parents[loc.parent_id].names, lang) if loc.parent_id in parents else None,
        )
        for loc in locations
    }


async def _categories(session: AsyncSession, ids: set[int]) -> dict[int, Category]:
    rows = await session.scalars(select(Category).where(Category.id.in_(ids)))
    categories = {c.id: c for c in rows}
    parent_ids = {c.parent_id for c in categories.values() if c.parent_id and c.parent_id not in categories}
    if parent_ids:
        categories.update(
            {c.id: c for c in await session.scalars(select(Category).where(Category.id.in_(parent_ids)))}
        )
    return categories


def _translation(listing: Listing, lang: str) -> ListingTranslation:
    by_lang = {t.lang: t for t in listing.translations}
    return by_lang.get(lang) or by_lang.get(listing.original_lang) or listing.translations[0]


async def admin_items(
    session: AsyncSession, user: User, listings: list[Listing], lang: str = ADMIN_LANG
) -> list[AdminListingItem]:
    categories = await _categories(session, {item.category_id for item in listings})
    locations = await _location_briefs(
        session, {item.location_id for item in listings if item.location_id}, lang
    )
    authors = dict(
        (
            await session.execute(
                select(User.id, User.email).where(
                    User.id.in_({item.created_by for item in listings if item.created_by})
                )
            )
        ).all()
    )
    items = []
    for item in listings:
        category = categories[item.category_id]
        sector = categories.get(category.parent_id) if category.parent_id else None
        items.append(
            AdminListingItem(
                id=item.id,
                status=item.status,
                title=_translation(item, lang).title,
                langs=[t.lang for t in item.translations],
                original_lang=item.original_lang,
                category_name=tr(category.name, lang),
                sector_name=tr(sector.name, lang) if sector else None,
                location=locations.get(item.location_id) if item.location_id else None,
                location_scope=item.location_scope,
                salary_min=item.salary_min,
                salary_max=item.salary_max,
                salary_period=item.salary_period,
                salary_basis=item.salary_basis,
                is_pinned=item.is_pinned,
                published_at=item.published_at,
                expires_at=item.expires_at,
                created_by_email=authors.get(item.created_by),
                updated_at=item.updated_at,
                can_edit=can_edit(user, item),
            )
        )
    return items


async def admin_detail(
    session: AsyncSession, user: User, listing: Listing, lang: str = ADMIN_LANG
) -> AdminListingDetail:
    locations = await _location_briefs(session, {listing.location_id} if listing.location_id else set(), lang)
    author = await session.get(User, listing.created_by) if listing.created_by else None
    return AdminListingDetail(
        **{
            column: getattr(listing, column)
            for column in (
                "id",
                "status",
                "section_id",
                "category_id",
                "location_scope",
                "original_lang",
                "salary_min",
                "salary_max",
                "salary_period",
                "salary_basis",
                "salary_monthly_min",
                "housing",
                "no_language",
                "no_experience",
                "schedule",
                "contract",
                "vacancies",
                "start_date",
                "is_urgent",
                "duration_months",
                "attributes",
                "contact",
                "questions",
                "cv_required",
                "price",
                "price_period",
                "price_kind",
                "source",
                "employer_name",
                "other_profession",
                "is_pinned",
                "published_at",
                "expires_at",
                "closed_at",
                "created_at",
                "updated_at",
            )
        },  # fmt: skip
        location=locations.get(listing.location_id) if listing.location_id else None,
        point=await point_of(session, Listing.geog, Listing.id == listing.id),
        point_source=listing.point_source,
        created_by_email=author.email if author else None,
        translations=[TranslationOut.model_validate(t, from_attributes=True) for t in listing.translations],
        can_edit=can_edit(user, listing),
    )


async def _first_photos(session: AsyncSession, ids: list[int]) -> dict[int, str]:
    """The photo shown on the card: the first one of each listing."""
    if not ids:
        return {}
    rows = await session.execute(
        select(ListingPhoto.listing_id, ListingPhoto.path)
        .where(ListingPhoto.listing_id.in_(ids))
        .order_by(ListingPhoto.listing_id, ListingPhoto.sort, ListingPhoto.id)
    )
    first: dict[int, str] = {}
    for listing_id, path in rows:
        first.setdefault(listing_id, path)
    return first


async def _professional(session: AsyncSession, ids: list[int]) -> set[int]:
    """Which of these listings a business sells: one query for the whole page of cards."""
    if not ids:
        return set()
    return set(await session.scalars(select(Listing.id).where(Listing.id.in_(ids), professional_seller())))


async def public_cards(session: AsyncSession, listings: list[Listing], lang: str) -> list[ListingCard]:
    categories = await _categories(session, {item.category_id for item in listings})
    locations = await _location_briefs(
        session, {item.location_id for item in listings if item.location_id}, lang
    )
    sections = {s.id: s for s in (await session.scalars(select(Section))).all()}
    # the whole dictionary is small (tens of rows): one query for all cards
    definitions = (await session.scalars(select(AttributeDefinition))).all()
    photos = await _first_photos(session, [item.id for item in listings])
    professional = await _professional(session, [item.id for item in listings])
    now = datetime.now(UTC)
    cards = []
    for item in listings:
        text = _translation(item, lang)
        category = categories[item.category_id]
        sector = categories.get(category.parent_id) if category.parent_id else None

        def ref(c: Category) -> ListingCategoryRef:
            return ListingCategoryRef(key=c.slug["es"], slug=c.slug[lang], name=tr(c.name, lang), icon=c.icon)

        cards.append(
            ListingCard(
                id=item.id,
                slug=text.slug,
                path=listing_path(
                    sections[item.section_id].slug[lang],
                    lang,
                    text.slug,
                    item.id,
                    sections[item.section_id].key,
                ),
                lang=text.lang,
                is_translated=text.lang == lang,
                title=text.title,
                section_key=sections[item.section_id].key,
                category=ref(category),
                sector=ref(sector) if sector else None,
                compare_group=category.compare_group(item.attributes),
                location=locations.get(item.location_id) if item.location_id else None,
                location_scope=item.location_scope,
                salary_min=item.salary_min,
                salary_max=item.salary_max,
                salary_period=item.salary_period,
                salary_basis=item.salary_basis,
                housing=item.housing,
                no_language=item.no_language,
                no_experience=item.no_experience,
                source=item.source,
                employer_name=item.employer_name,
                professional=item.id in professional,
                is_urgent=item.is_urgent,
                is_pinned=item.is_pinned,
                published_at=item.published_at,
                schedule=item.schedule or [],
                contract=item.contract,
                vacancies=item.vacancies,
                price=item.price,
                price_period=item.price_period,
                price_kind=item.price_kind,
                price_per_m2=item.price_per_square_metre,
                photo=photos.get(item.id),
                active=item.status == "active",
                promoted=bool(item.promoted_until and item.promoted_until > now),
                highlighted=bool(item.highlighted_until and item.highlighted_until > now),
                tags=card_tags(
                    item,
                    [
                        d
                        for d in definitions
                        if (d.section_id == item.section_id and category.takes(d))
                        or (d.category_id is not None and d.category_id in (category.id, category.parent_id))
                    ],
                    lang,
                ),
            )
        )
    return cards


# what a visitor could see or was about to see; drafts, rejected and finished ads stay as they are
TAKEN_DOWN_WITH_THE_OWNER = ("active", "pending", "paused")


async def take_down_owned(session: AsyncSession, owner_id: int) -> None:
    """The owner was blocked or left: their live and waiting ads are paused. Finished ones keep their
    status; owner_still_here() hides them from visitors."""
    await session.execute(
        update(Listing)
        .where(Listing.owner_id == owner_id, Listing.status.in_(TAKEN_DOWN_WITH_THE_OWNER))
        .values(status="paused")
    )
