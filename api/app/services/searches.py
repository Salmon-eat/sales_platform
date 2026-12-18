"""Saved searches and the letters they send.

A saved search is the query string as it stood in the address bar, so the email is built by the same
code that renders the page, not by a second query that could drift from it.
"""

import logging
from datetime import UTC, datetime

from fastapi import HTTPException, status
from redis.asyncio import Redis
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import SavedSearch, Section, User
from app.models.i18n import DEFAULT_LANG, LANGS, format_number, url_prefix
from app.models.saved_search import FREQUENCY_GAP, MAX_SEARCHES, RETRY_GAP
from app.search.service import search_listings
from app.services.chat_notify import _short
from app.services.letters import Button, Item, Letter
from app.services.notify import reachable
from app.services.outbox import deliver

log = logging.getLogger("bazarcito.searches")

# how many new ads one letter mentions by name
IN_LETTER = 5
# never write about the same search more often than this
PER_RUN = 100
# how many of the newest matches one check looks at: a daily or weekly letter gathers many
SCAN = 100

SUBJECT = {
    "es": "Novedades para tu búsqueda «{title}»",
    "en": "New ads for your search “{title}”",
    "pt": "Novidades para a sua pesquisa «{title}»",
    "fr": "Nouveautés pour votre recherche « {title} »",
    "de": "Neues zu Ihrer Suche „{title}“",
    "uk": "Нове за вашим пошуком «{title}»",
    "ru": "Новое по вашему поиску «{title}»",
}
# title, the line with the count, the button, why the letter came
TEXT = {
    "es": (
        "Anuncios nuevos para tu búsqueda",
        "Han aparecido {count} anuncios nuevos para «{title}».",
        "Ver todos",
        "Recibes este correo porque guardaste esta búsqueda. Puedes desactivar los avisos en tu cuenta.",
    ),
    "en": (
        "New ads for your search",
        "{count} new ads have appeared for “{title}”.",
        "See them all",
        "You get this email because you saved this search. You can switch the alerts off in your account.",
    ),
    "pt": (
        "Anúncios novos para a sua pesquisa",
        "Surgiram {count} anúncios novos para «{title}».",
        "Ver todos",
        "Recebe este e-mail porque guardou esta pesquisa. Pode desativar os avisos na sua conta.",
    ),
    "fr": (
        "Nouvelles annonces pour votre recherche",
        "{count} nouvelles annonces pour « {title} ».",
        "Tout voir",
        "Vous recevez cet e-mail car vous avez enregistré cette recherche. "
        "Vous pouvez désactiver les alertes dans votre compte.",
    ),
    "de": (
        "Neue Anzeigen zu Ihrer Suche",
        "{count} neue Anzeigen zu „{title}“.",
        "Alle ansehen",
        "Sie erhalten diese E-Mail, weil Sie diese Suche gespeichert haben. "
        "Sie können die Hinweise in Ihrem Konto abschalten.",
    ),
    "uk": (
        "Нові оголошення за вашим пошуком",
        "За пошуком «{title}» зʼявилося нових оголошень: {count}.",
        "Подивитися всі",
        "Ви отримали цей лист, бо зберегли цей пошук. Вимкнути сповіщення можна в кабінеті.",
    ),
    "ru": (
        "Новые объявления по вашему поиску",
        "По поиску «{title}» появилось новых объявлений: {count}.",
        "Посмотреть все",
        "Вы получили это письмо, потому что сохранили этот поиск. Отключить уведомления можно в кабинете.",
    ),
}


# how often a price or a pay is counted, short enough for one line under the ad's title
PER = {
    "es": {"hour": "/h", "day": "/día", "week": "/semana", "month": "/mes", "trip": "/viaje"},
    "en": {"hour": "/h", "day": "/day", "week": "/week", "month": "/mo", "trip": "/trip"},
    "pt": {"hour": "/h", "day": "/dia", "week": "/semana", "month": "/mês", "trip": "/viagem"},
    "fr": {"hour": "/h", "day": "/jour", "week": "/semaine", "month": "/mois", "trip": "/trajet"},
    "de": {"hour": "/Std.", "day": "/Tag", "week": "/Woche", "month": "/Monat", "trip": "/Fahrt"},
    "uk": {"hour": "/год", "day": "/день", "week": "/тиж", "month": "/міс", "trip": "/рейс"},
    "ru": {"hour": "/час", "day": "/день", "week": "/нед", "month": "/мес", "trip": "/рейс"},
}


def _money(card, lang: str) -> str:
    """The price with its period, or the pay as a range: a rent per day must not read like one per month."""
    if card.price is not None:
        low, high, period = card.price, None, card.price_period
    else:
        low, high, period = card.salary_min, card.salary_max, card.salary_period
    if low and high and high != low:
        amount = f"{format_number(low, lang)}–{format_number(high, lang)}"
    elif low:
        amount = format_number(low, lang)
    elif high:
        # only a ceiling (no lower end, or a lower end of 0): "up to", never a fixed sum
        amount = f"≤ {format_number(high, lang)}"
    else:
        return ""
    return f"{amount} €{PER[lang].get(period, '') if period else ''}"


def _card_meta(card, lang: str) -> str:
    """Price (or pay) and place: what decides whether the ad is worth a tap."""
    parts = [money] if (money := _money(card, lang)) else []
    if card.location:
        parts.append(card.location.name)
    return " · ".join(parts)


def new_ads_letter(lang: str, title: str, count: str, cards: list, url: str, site: str) -> Letter:
    heading, line, button, why = TEXT[lang]
    prefix = f"{site.rstrip('/')}/{url_prefix(lang)}"
    return Letter(
        kind="new_ads",
        lang=lang,
        subject=SUBJECT[lang].format(title=_short(title, 60)),
        title=heading,
        paragraphs=(line.format(count=count, title=_short(title, 80)),),
        items=tuple(
            Item(
                title=_short(card.title, 80),
                meta=_card_meta(card, lang),
                url=f"{prefix}/{card.path}",
                photo=card.photo,
            )
            for card in cards
        ),
        button=Button(button, url),
        notes=(why,),
    )


async def mine(session: AsyncSession, user: User) -> list[SavedSearch]:
    rows = await session.scalars(
        select(SavedSearch).where(SavedSearch.user_id == user.id).order_by(SavedSearch.created_at.desc())
    )
    return list(rows.all())


async def save(
    session: AsyncSession,
    redis: Redis,
    user: User,
    *,
    title: str,
    lang: str,
    section_key: str | None,
    category_slug: str | None,
    location_slug: str | None,
    params: dict[str, str],
) -> SavedSearch:
    count = (
        await session.scalar(
            select(func.count()).select_from(SavedSearch).where(SavedSearch.user_id == user.id)
        )
        or 0
    )
    if count >= MAX_SEARCHES:
        raise HTTPException(status.HTTP_409_CONFLICT, "too_many_searches")

    search = SavedSearch(
        user_id=user.id,
        title=title[:200],
        lang=lang,
        section_key=section_key,
        category_slug=category_slug,
        location_slug=location_slug,
        params=params,
    )
    # everything already on the site is "seen": the first letter is about what comes next
    found = await _matches(session, redis, search)
    search.last_seen_id = max((item.id for item in found), default=0)
    session.add(search)
    await session.commit()
    await session.refresh(search)
    return search


async def remove(session: AsyncSession, user: User, search_id: int) -> None:
    search = await session.scalar(
        select(SavedSearch).where(SavedSearch.id == search_id, SavedSearch.user_id == user.id)
    )
    if search is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    await session.delete(search)
    await session.commit()


async def set_notify(
    session: AsyncSession, user: User, search_id: int, notify: bool, frequency: str | None = None
) -> SavedSearch:
    search = await session.scalar(
        select(SavedSearch).where(SavedSearch.id == search_id, SavedSearch.user_id == user.id)
    )
    if search is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    search.notify = notify
    if frequency is not None:
        search.frequency = frequency
    await session.commit()
    await session.refresh(search)
    return search


async def _matches(session: AsyncSession, redis: Redis, search: SavedSearch):
    """The newest ads this search finds, through the same code the page uses."""
    raw = {key: [value] for key, value in (search.params or {}).items() if value}
    try:
        found = await search_listings(
            session,
            redis,
            lang=search.lang,
            section_key=search.section_key,
            category_slug=search.category_slug,
            location_slug=search.location_slug,
            raw=raw,
            per_page=SCAN,
            # "new" here means a higher id than the last letter saw, whatever order the owner chose
            newest_id_first=True,
        )
    except HTTPException:
        # the section or category was renamed away under it; the owner will see nothing new
        log.warning("saved search %s no longer resolves", search.id)
        return []
    return found.items


async def _url(session: AsyncSession, search: SavedSearch, site: str) -> str:
    """The address as the owner would see it: the section is stored by key, the page shows its slug
    in their language ("inmobiliaria" is the key, "neruhomist" is what a Ukrainian reader sees)."""
    code = search.lang if search.lang in LANGS else DEFAULT_LANG
    section_slug = None
    if search.section_key:
        section = await session.scalar(select(Section).where(Section.key == search.section_key))
        section_slug = section.slug.get(code) if section else search.section_key
    parts = [p for p in (section_slug, search.category_slug, search.location_slug) if p]
    query = "&".join(f"{k}={v}" for k, v in (search.params or {}).items() if v)
    path = "/".join(parts)
    return f"{site}/{url_prefix(code)}/{path}{'?' + query if query else ''}"


def due(now: datetime):
    """Searches whose owner may get a letter now. One not yet due is left alone, not even checked:
    its new ads wait and arrive together in the next daily or weekly letter. One whose letter just
    failed waits RETRY_GAP, so a few bad addresses never fill a whole run."""
    return and_(
        or_(SavedSearch.retry_at.is_(None), SavedSearch.retry_at <= now),
        or_(
            SavedSearch.last_notified_at.is_(None),
            *(
                and_(SavedSearch.frequency == frequency, SavedSearch.last_notified_at <= now - gap)
                for frequency, gap in FREQUENCY_GAP.items()
            ),
        ),
    )


async def notify_new(session: AsyncSession, redis: Redis, site: str) -> int:
    """Worker job: one letter per search that has something new and is due. Returns how many went."""
    searches = (
        await session.scalars(
            select(SavedSearch)
            .where(SavedSearch.notify.is_(True), due(datetime.now(UTC)))
            .order_by(SavedSearch.id)
            .limit(PER_RUN)
        )
    ).all()

    owners = {
        user.id: user
        for user in await session.scalars(select(User).where(User.id.in_({s.user_id for s in searches})))
    }
    sent = 0
    for search in searches:
        items = await _matches(session, redis, search)
        fresh = [item for item in items if item.id > search.last_seen_id]
        if not fresh:
            continue

        user = owners.get(search.user_id)
        highest = max(item.id for item in fresh)
        if user is None or not user.is_active:
            search.last_seen_id = highest
            continue

        lang = search.lang if search.lang in SUBJECT else "es"
        # a full scan means there may be more than were counted: "100+"
        count = f"{len(fresh)}+" if len(fresh) >= SCAN else str(len(fresh))
        url = await _url(session, search, site)
        letter = new_ads_letter(lang, search.title, count, fresh[:IN_LETTER], url, site)

        delivered = await deliver(session, user, letter)
        if not delivered and reachable(user):
            # the person can get letters but this one did not go (mail down or not set up yet):
            # leave the cursor as it was, so a later run tries again with the same new ads
            search.retry_at = datetime.now(UTC) + RETRY_GAP
            continue

        search.last_seen_id = highest
        search.last_notified_at = datetime.now(UTC)
        search.retry_at = None
        sent += 1 if delivered else 0

    await session.commit()
    return sent
