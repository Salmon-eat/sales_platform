"""Writing to a person about their account: the letter and the link back to the site.

Shared by the notices (unread messages, ads about to expire), so each one only decides what to say.
"""

from app.core.config import settings
from app.models import User
from app.models.i18n import LANGS, url_prefix
from app.services import mail

ACCOUNT_SLUG = {
    "es": "cuenta",
    "en": "account",
    "pt": "conta",
    "fr": "compte",
    "de": "konto",
    "uk": "kabinet",
    "ru": "kabinet",
}


# the newsletter page on the site, where a letter's link confirms or ends the subscription
# (web/src/lib/routes.ts, key "newsletter")
NEWSLETTER_SLUG = {
    "es": "boletin",
    "en": "newsletter",
    "pt": "newsletter",
    "fr": "newsletter",
    "de": "newsletter",
    "uk": "rozsylka",
    "ru": "rassylka",
}


def language_of(user: User) -> str:
    return user.lang if user.lang in LANGS else "es"


def account_url(lang: str, tab: str) -> str:
    site = settings.public_site_url.rstrip("/")
    code = lang if lang in ACCOUNT_SLUG else "es"
    return f"{site}/{url_prefix(code)}/{ACCOUNT_SLUG[code]}?tab={tab}"


def newsletter_url(lang: str, action: str, token: str) -> str:
    """A letter's link to confirm ("confirm") or leave ("unsubscribe") the newsletter."""
    site = settings.public_site_url.rstrip("/")
    code = lang if lang in NEWSLETTER_SLUG else "es"
    return f"{site}/{url_prefix(code)}/{NEWSLETTER_SLUG[code]}?{action}={token}"


def reachable(user: User | None) -> bool:
    """Active, with an email address, and has not switched the letters off."""
    return user is not None and user.is_active and user.notify_email and bool(user.email)


async def deliver(user: User, subject: str, body: str) -> bool:
    """True if the letter went out; False when the person cannot be reached by email."""
    if not reachable(user):
        return False
    return await mail.send(user.email, subject, body)
