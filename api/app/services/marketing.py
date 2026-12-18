"""The newsletter consent: subscribing and leaving (see app.models.marketing).

Nothing here sends advertising: it only decides who may receive it. The leave link in letters carries a
signed token instead of a session, so the person can leave from any device without signing in.
"""

import base64
import hashlib
import hmac
import re
import time
from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import MarketingConsent, User
from app.services import notify
from app.services.letters import Unsubscribe

# the wording of the consent on the site; bump it when the text changes, the log keeps which one was seen
TEXT_VERSION = "2026-12-18"
# an unsubscribe link must keep working in any old letter
UNSUBSCRIBE_SECONDS: int | None = None


# ------------------------------------------------------------------------------------------------ tokens


def _signature(body: str) -> str:
    digest = hmac.new(settings.secret_key.encode(), f"newsletter:{body}".encode(), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(digest[:18]).decode().rstrip("=")


def stamp(moment: datetime) -> int:
    """A moment as whole milliseconds, the way a token carries it."""
    return int(moment.timestamp() * 1000)


def make_token(purpose: str, user_id: int, issued: int | None = None) -> str:
    """A link's proof of who it is for and what it does: "<purpose>.<user>.<issued ms>.<signature>"."""
    body = f"{purpose}.{user_id}.{stamp(datetime.now(UTC)) if issued is None else issued}"
    return f"{body}.{_signature(body)}"


# a signature is unpadded URL-safe base64; anything else is refused before comparing (compare_digest
# takes ASCII only, and a public address must answer "no", not fail)
SIGNATURE = re.compile(r"[A-Za-z0-9_-]{1,64}")


def read_token(token: str, purpose: str, max_age: int | None) -> tuple[int, int] | None:
    """(user id, issued at in ms) when the token is genuine, for this purpose and not too old; else None."""
    parts = token.split(".")
    if len(parts) != 4 or parts[0] != purpose or not parts[1].isdigit() or not parts[2].isdigit():
        return None
    if not SIGNATURE.fullmatch(parts[3]):
        return None
    body = ".".join(parts[:3])
    if not hmac.compare_digest(parts[3], _signature(body)):
        return None
    issued = int(parts[2])
    if max_age is not None and time.time() * 1000 - issued > max_age * 1000:
        return None
    return int(parts[1]), issued


def unsubscribe_url(user: User) -> str:
    """The leave link every newsletter letter must carry."""
    return leave_links(user).page


def leave_links(user: User) -> Unsubscribe:
    """Both ways out of a newsletter letter, with one token: the leave page, and the API address a mail
    app POSTs to for its own one-click "unsubscribe" (RFC 8058)."""
    token = make_token("unsubscribe", user.id)
    site = settings.public_site_url.rstrip("/")
    return Unsubscribe(
        page=notify.newsletter_leave_url(notify.language_of(user), token),
        one_click=f"{site}/v1/newsletter/unsubscribe?t={token}",
    )


# ------------------------------------------------------------------------------------------------ steps


def _log(
    session: AsyncSession, user: User, event: str, source: str, ip: str | None, lang: str | None = None
) -> None:
    session.add(
        MarketingConsent(
            user_id=user.id,
            event=event,
            source=source,
            email=user.email,
            text_version=TEXT_VERSION,
            lang=lang or notify.language_of(user),
            ip=ip,
        )
    )


async def _locked(session: AsyncSession, user: User) -> User:
    """The row read again under a lock: two steps at once (on and off from two tabs) wait for each
    other instead of one silently undoing the other. Every path ends with a commit, which also
    releases the lock when nothing changed (a rollback would expire the objects the route still reads)."""
    await session.refresh(user, with_for_update=True)
    return user


async def subscribe(
    session: AsyncSession, user: User, *, source: str, ip: str | None, lang: str | None = None
) -> None:
    """The person said yes (the box when registering, the switch in the account): on at once, with the
    wording, time and place kept in the log. Their address is already proven by the sign-in itself.
    `lang`: the language of the page they said yes on (the profile's may differ); it names the text."""
    user = await _locked(session, user)
    if user.marketing == "off" and user.email and user.is_active:
        user.marketing, user.marketing_at = "on", datetime.now(UTC)
        _log(session, user, "subscribed", source, ip, lang)
    await session.commit()


async def withdraw_uncommitted(session: AsyncSession, user: User, *, source: str, ip: str | None) -> None:
    """Leaving, locked but not yet committed: for a caller that must change more in the same
    transaction (deleting the account), so a parallel ask cannot slip in between."""
    user = await _locked(session, user)
    if user.marketing == "off":
        return
    user.marketing, user.marketing_at = "off", datetime.now(UTC)
    _log(session, user, "withdrawn", source, ip)


async def withdraw(session: AsyncSession, user: User, *, source: str, ip: str | None) -> None:
    """No more newsletter."""
    await withdraw_uncommitted(session, user, source=source, ip=ip)
    await session.commit()


async def unsubscribe(session: AsyncSession, token: str, *, ip: str | None) -> bool:
    """The leave link of a letter: works without signing in, from any letter however old."""
    found = read_token(token, "unsubscribe", UNSUBSCRIBE_SECONDS)
    if found is None:
        return False
    user = await session.get(User, found[0])
    if user is None:
        return False
    await withdraw(session, user, source="email_link", ip=ip)
    return True
