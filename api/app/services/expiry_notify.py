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
from app.services.letters import Button, Item, Letter
from app.services.notify import SWITCH_OFF, account_url, language_of, reachable
from app.services.outbox import deliver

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
# title, the line above the ads, the word before an ad's end date, the button
TEXT = {
    "es": (
        "Tus anuncios terminan pronto",
        "Estos anuncios dejarán de mostrarse pronto. Si siguen vigentes, amplíalos.",
        "Termina el",
        "Ampliar en mi cuenta",
    ),
    "en": (
        "Your ads end soon",
        "These ads will stop showing soon. If they are still on, extend them.",
        "Ends on",
        "Extend in my account",
    ),
    "pt": (
        "Os seus anúncios terminam em breve",
        "Estes anúncios vão deixar de aparecer em breve. Se ainda estiverem válidos, prolongue-os.",
        "Termina a",
        "Prolongar na minha conta",
    ),
    "fr": (
        "Vos annonces se terminent bientôt",
        "Ces annonces ne seront bientôt plus affichées. Si elles sont toujours d'actualité, prolongez-les.",
        "Se termine le",
        "Prolonger dans mon compte",
    ),
    "de": (
        "Ihre Anzeigen laufen bald ab",
        "Diese Anzeigen werden bald nicht mehr angezeigt. Wenn sie noch aktuell sind, verlängern Sie sie.",
        "Endet am",
        "Im Konto verlängern",
    ),
    "uk": (
        "Оголошення скоро завершаться",
        "Ці оголошення скоро перестануть показуватися. Якщо вони ще актуальні, продовжте їх.",
        "Завершується",
        "Продовжити в кабінеті",
    ),
    "ru": (
        "Объявления скоро закончатся",
        "Эти объявления скоро перестанут показываться. Если они ещё актуальны, продлите их.",
        "Заканчивается",
        "Продлить в кабинете",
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


def title_of(listing: Listing) -> str:
    """The ad's title in the language it was written in."""
    own = next((t for t in listing.translations if t.lang == listing.original_lang), None)
    first = own or (listing.translations[0] if listing.translations else None)
    return first.title if first else f"#{listing.id}"


def message_for(lang: str, listings: list[Listing]) -> Letter:
    title, intro, ends, button = TEXT[lang]
    items = tuple(
        Item(title=_short(title_of(ad), 80), meta=f"{ends} {ad.expires_at.strftime(DATE[lang])}")
        for ad in sorted(listings, key=lambda ad: ad.expires_at)
    )
    return Letter(
        kind="expiring",
        lang=lang,
        subject=SUBJECT[lang],
        title=title,
        paragraphs=(intro,),
        items=items,
        button=Button(button, account_url(lang, "ads")),
        notes=(SWITCH_OFF[lang],),
    )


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

    owners = {
        user.id: user for user in await session.scalars(select(User).where(User.id.in_(list(by_owner))))
    }
    told = 0
    for owner_id, listings in by_owner.items():
        user = owners.get(owner_id)
        if user is not None and reachable(user):
            told += 1 if await deliver(session, user, message_for(language_of(user), listings)) else 0
        # marked either way: an author we cannot reach must not be retried every day
        for listing in listings:
            listing.expiry_notice_for = listing.expires_at
    await session.commit()
    return told
