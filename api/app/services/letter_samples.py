"""Every letter the site sends, filled with example data, so the team can see and test the look.

Each sample is built by the same function the real letter uses: what the admin shows is what people get.
The new-ads letter takes the newest real ads, so it shows real photos.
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
from app.services.accounts import code_letter
from app.services.chat_notify import unread_letter
from app.services.expiry_notify import message_for
from app.services.letters import Letter
from app.services.marketing import confirm_letter
from app.services.notify import newsletter_url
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


async def _new_ads(session: AsyncSession, redis: Redis, lang: str) -> Letter:
    try:
        found = await search_listings(
            session,
            redis,
            lang=lang,
            section_key=NEW_ADS_SECTION,
            category_slug=None,
            location_slug=None,
            raw={},
            per_page=3,
        )
        cards = list(found.items)
    except HTTPException:
        cards = []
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
    "newsletter": lambda lang: confirm_letter(lang, newsletter_url(lang, "confirm", "example")),
}
KINDS = ("code", "messages", "expiring", "new_ads", "request", "newsletter")


async def sample(kind: str, lang: str, session: AsyncSession, redis: Redis) -> Letter:
    if kind == "new_ads":
        return await _new_ads(session, redis, lang)
    return PLAIN[kind](lang)
