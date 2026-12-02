"""Telling authors that their ads are about to end, while one tap in the account can still extend them.

One message per person a few days before the end, however many of their ads end soon. Each ad is
remembered with the end date it was announced for, so the same end is never announced twice and an
extended ad gets a new reminder before its new end.
"""

import logging
from collections import defaultdict
from datetime import UTC, datetime, timedelta

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import Listing, User
from app.services.chat_notify import _short
from app.services.notify import account_url, deliver, language_of, reachable

log = logging.getLogger("bazarcito.expiry_notify")

DAYS_BEFORE = 3
BATCH_LIMIT = 500

SUBJECT = {
    "es": "Tus anuncios en Citobazar terminan pronto",
    "en": "Your ads on Citobazar end soon",
    "pt": "Os seus anúncios no Citobazar terminam em breve",
    "fr": "Vos annonces sur Citobazar se terminent bientôt",
    "de": "Ihre Anzeigen auf Citobazar laufen bald ab",
    "uk": "Ваші оголошення на Citobazar скоро завершаться",
    "ru": "Ваши объявления на Citobazar скоро закончатся",
}
BODY = {
    "es": (
        "Estos anuncios dejarán de mostrarse pronto:\n\n{lines}\n\n"
        "Si siguen vigentes, amplíalos desde tu cuenta: {url}"
    ),
    "en": (
        "These ads will stop showing soon:\n\n{lines}\n\n"
        "If they are still on, extend them from your account: {url}"
    ),
    "pt": (
        "Estes anúncios vão deixar de aparecer em breve:\n\n{lines}\n\n"
        "Se ainda estiverem válidos, prolongue-os a partir da sua conta: {url}"
    ),
    "fr": (
        "Ces annonces ne seront bientôt plus affichées :\n\n{lines}\n\n"
        "Si elles sont toujours d'actualité, prolongez-les depuis votre compte : {url}"
    ),
    "de": (
        "Diese Anzeigen werden bald nicht mehr angezeigt:\n\n{lines}\n\n"
        "Wenn sie noch aktuell sind, verlängern Sie sie in Ihrem Konto: {url}"
    ),
    "uk": (
        "Ці оголошення скоро перестануть показуватися:\n\n{lines}\n\n"
        "Якщо вони ще актуальні, продовжте їх у кабінеті: {url}"
    ),
    "ru": (
        "Эти объявления скоро перестанут показываться:\n\n{lines}\n\n"
        "Если они ещё актуальны, продлите их в кабинете: {url}"
    ),
}
# the date as people write it in each language; no locale database needed for a day and a month
DATE = {
    "es": "%d/%m",
    "en": "%d %b",
    "pt": "%d/%m",
    "fr": "%d/%m",
    "de": "%d.%m.",
    "uk": "%d.%m",
    "ru": "%d.%m",
}
LINE = "· {title} ({date})"


def title_of(listing: Listing) -> str:
    """The ad's title in the language it was written in."""
    own = next((t for t in listing.translations if t.lang == listing.original_lang), None)
    first = own or (listing.translations[0] if listing.translations else None)
    return first.title if first else f"#{listing.id}"


def message_for(lang: str, listings: list[Listing]) -> tuple[str, str]:
    lines = [
        LINE.format(title=_short(title_of(item), 80), date=item.expires_at.strftime(DATE[lang]))
        for item in sorted(listings, key=lambda item: item.expires_at)
    ]
    return SUBJECT[lang], BODY[lang].format(lines="\n".join(lines), url=account_url(lang, "ads"))


async def ending_soon(session: AsyncSession, now: datetime | None = None) -> list[Listing]:
    """Visitors' active ads that end within DAYS_BEFORE days and whose end was not announced yet."""
    now = now or datetime.now(UTC)
    return list(
        (
            await session.scalars(
                select(Listing)
                .where(
                    Listing.status == "active",
                    Listing.owner_id.is_not(None),
                    Listing.expires_at > now,
                    Listing.expires_at <= now + timedelta(days=DAYS_BEFORE),
                    or_(
                        Listing.expiry_notice_for.is_(None),
                        Listing.expiry_notice_for != Listing.expires_at,
                    ),
                )
                .options(selectinload(Listing.translations))
                .order_by(Listing.expires_at)
                .limit(BATCH_LIMIT)
            )
        ).all()
    )


async def notify_expiring(session: AsyncSession) -> int:
    """One message per author. Returns how many people were told."""
    by_owner: dict[int, list[Listing]] = defaultdict(list)
    for listing in await ending_soon(session):
        by_owner[listing.owner_id].append(listing)  # type: ignore[index]

    told = 0
    for owner_id, listings in by_owner.items():
        user = await session.get(User, owner_id)
        if reachable(user):
            assert user is not None
            subject, body = message_for(language_of(user), listings)
            told += 1 if await deliver(user, subject, body) else 0
        # marked either way: an author we cannot reach must not be retried every day
        for listing in listings:
            listing.expiry_notice_for = listing.expires_at
    await session.commit()
    return told
