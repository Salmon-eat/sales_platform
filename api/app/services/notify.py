"""Writing to a person about their account: the channel and the link back to the site.

Shared by the notices (unread messages, ads about to expire), so each one only decides what to say.
"""

from app.core.config import settings
from app.models import User
from app.models.i18n import LANGS, url_prefix
from app.services import mail, telegram_send

ACCOUNT_SLUG = {
    "es": "cuenta",
    "en": "account",
    "pt": "conta",
    "fr": "compte",
    "de": "konto",
    "uk": "kabinet",
    "ru": "kabinet",
}


def language_of(user: User) -> str:
    return user.lang if user.lang in LANGS else "es"


def account_url(lang: str, tab: str) -> str:
    site = settings.public_site_url.rstrip("/")
    code = lang if lang in ACCOUNT_SLUG else "es"
    return f"{site}/{url_prefix(code)}/{ACCOUNT_SLUG[code]}?tab={tab}"


def reachable(user: User | None) -> bool:
    """Active, and asked to be told by at least one channel we have an address for."""
    return (
        user is not None
        and user.is_active
        and bool((user.notify_email and user.email) or (user.notify_telegram and user.telegram_id))
    )


async def deliver(user: User, subject: str, body: str) -> bool:
    """Telegram first when they signed in with it: it arrives in seconds and costs nothing. If the bot
    may not write to them (they never opened it), the letter goes instead."""
    sent = False
    if user.notify_telegram and user.telegram_id:
        sent = await telegram_send.send(user.telegram_id, f"{subject}\n\n{body}")
    if not sent and user.notify_email and user.email:
        sent = await mail.send(user.email, subject, body)
    return sent
