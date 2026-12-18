"""Writing to a person about their account: the letter and the links back to the site.

Shared by the notices (unread messages, ads about to expire, saved searches), so each one only decides
what to say; how a letter looks is services/letters.
"""

from app.core.config import settings
from app.models import User
from app.models.i18n import LANGS, url_prefix
from app.services import mail
from app.services.letters import Letter, render

ACCOUNT_SLUG = {
    "es": "cuenta",
    "en": "account",
    "pt": "conta",
    "fr": "compte",
    "de": "konto",
    "uk": "kabinet",
    "ru": "kabinet",
}


# the sign-in page (web/src/lib/routes.ts, key "login")
LOGIN_SLUG = {
    "es": "entrar",
    "en": "sign-in",
    "pt": "entrar",
    "fr": "connexion",
    "de": "anmelden",
    "uk": "vhid",
    "ru": "vhod",
}

# the last line of a notice: the switch is in the account, so nobody has to write to us to stop them
SWITCH_OFF = {
    "es": "Puedes desactivar estos avisos en tu cuenta.",
    "en": "You can switch these emails off in your account.",
    "pt": "Pode desativar estes avisos na sua conta.",
    "fr": "Vous pouvez désactiver ces e-mails dans votre compte.",
    "de": "Sie können diese E-Mails in Ihrem Konto abschalten.",
    "uk": "Вимкнути такі листи можна в кабінеті.",
    "ru": "Отключить такие письма можно в кабинете.",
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


def _page_url(slugs: dict[str, str], lang: str, query: str = "") -> str:
    """A page of the site in the reader's language; a language without its own slug gets Spanish."""
    code = lang if lang in slugs else "es"
    return f"{settings.public_site_url.rstrip('/')}/{url_prefix(code)}/{slugs[code]}{query}"


def account_url(lang: str, tab: str) -> str:
    return _page_url(ACCOUNT_SLUG, lang, f"?tab={tab}")


def login_url(lang: str) -> str:
    return _page_url(LOGIN_SLUG, lang)


def newsletter_url(lang: str, action: str, token: str) -> str:
    """A letter's link to confirm ("confirm") or leave ("unsubscribe") the newsletter."""
    return _page_url(NEWSLETTER_SLUG, lang, f"?{action}={token}")


def reachable(user: User | None) -> bool:
    """Active, with an email address, and has not switched the letters off."""
    return user is not None and user.is_active and user.notify_email and bool(user.email)


async def deliver(user: User, letter: Letter) -> bool:
    """True if the letter went out; False when the person cannot be reached by email."""
    if not reachable(user):
        return False
    return await mail.send(user.email, render(letter))
