"""Every letter the site sends, filled with example data, so the team can see and test the look.

Each sample is built by the same function the real letter uses: what the admin shows is what people get.
The new-ads and ad-published letters take real recent ads, so they show real photos.
"""

from collections.abc import Callable
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import Listing, ListingTranslation, ServiceRequest
from app.models.i18n import url_prefix
from app.search.service import search_listings
from app.services import event_letters, letter_texts
from app.services.accounts import code_letter
from app.services.chat_notify import unread_letter
from app.services.expiry_notify import message_for
from app.services.letters import Letter
from app.services.searches import new_ads_letter
from app.services.service_requests import notice_letter

NEW_ADS_SECTION = "inmobiliaria"


def _ad(id_: int, title: str, days: int) -> Listing:
    return Listing(
        id=id_,
        original_lang="es",
        expires_at=datetime.now(UTC) + timedelta(days=days),
        translations=[ListingTranslation(lang="es", title=title)],
    )


async def _recent(session: AsyncSession, redis: Redis, lang: str, count: int) -> list:
    """The newest real ads, preferring ones with a photo."""
    try:
        found = await search_listings(
            session,
            redis,
            lang=lang,
            section_key=NEW_ADS_SECTION,
            category_slug=None,
            location_slug=None,
            raw={},
            per_page=20,
        )
    except HTTPException:
        return []
    cards = list(found.items)
    return sorted(cards, key=lambda card: card.photo is None)[:count]


async def _new_ads(session: AsyncSession, redis: Redis, lang: str) -> Letter:
    cards = await _recent(session, redis, lang, 3)
    site = settings.public_site_url.rstrip("/")
    return new_ads_letter(lang, "Valencia", str(len(cards)), cards, f"{site}/{url_prefix(lang)}", site)


def _messages(lang: str) -> Letter:
    return unread_letter(
        lang,
        [
            ("Marta", "Hola, ¿sigue disponible el piso? Me gustaría verlo este sábado."),
            ("Carlos", "¿Aceptaría 9.500 € por el coche?"),
        ],
    )


def _request(lang: str) -> Letter:
    return notice_letter(
        lang, ServiceRequest(id=42, direction="drivers", company="Transportes Sol", contact_name="Marta")
    )


# the letters that need no data from the database
PLAIN: dict[str, Callable[[str], Letter]] = {
    "code": lambda lang: code_letter(lang, "684696"),
    "messages": _messages,
    "expiring": lambda lang: message_for(lang, [_ad(1, "Seat León 2019", 2), _ad(2, "Piso en Valencia", 3)]),
    "request": _request,
}

# what an event letter is built from, as event_notices would take it
EVENT_PAYLOADS: dict[str, dict] = {
    "payment_ok": {
        "order": 1042,
        "product": {"es": "Destacar 7 días", "en": "Highlight for 7 days", "uk": "Виділити на 7 днів"},
        "amount": 499,
        "currency": "EUR",
        "days": 7,
    },
    "subscription_ending": {"plan": {"es": "Profesional", "uk": "Професійний"}, "ends_on": "2027-01-15"},
    "ad_published": {"title": "Piso en Valencia", "url": None, "photo": None},
    "ad_rejected": {"title": "Seat León 2019"},
    "company_approved": {"name": "Transportes Sol", "slug": "transportes-sol"},
    "company_rejected": {"name": "Transportes Sol"},
    "company_verified": {"name": "Transportes Sol", "slug": "transportes-sol"},
    "job_response": {"title": "Conductor C+E", "name": "Marta García"},
    "support_reply": {
        "number": 10428,
        "text": "Hemos revisado tu anuncio: ya puedes actualizarlo en tu cuenta.",
        "token": None,
    },
}
KINDS = (*PLAIN, "new_ads", *EVENT_PAYLOADS)


async def _published(session: AsyncSession, redis: Redis, lang: str) -> Letter:
    """With a real recent ad, so the photo shows as people will see it."""
    payload = dict(EVENT_PAYLOADS["ad_published"])
    cards = await _recent(session, redis, lang, 1)
    if cards:
        card = cards[0]
        payload |= {"title": card.title, "url": f"/{url_prefix(lang)}/{card.path}", "photo": card.photo}
    wording = await letter_texts.overrides(session, "ad_published", lang)
    return event_letters.KINDS["ad_published"].build(lang, payload, wording)


async def sample(kind: str, lang: str, session: AsyncSession, redis: Redis) -> Letter:
    if kind == "new_ads":
        return await _new_ads(session, redis, lang)
    if kind == "ad_published":
        return await _published(session, redis, lang)
    if kind in EVENT_PAYLOADS:
        wording = await letter_texts.overrides(session, kind, lang)
        return event_letters.KINDS[kind].build(lang, EVENT_PAYLOADS[kind], wording)
    return PLAIN[kind](lang)
