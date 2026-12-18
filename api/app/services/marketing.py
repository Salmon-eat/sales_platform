"""The newsletter consent: asking, confirming by the letter's link, leaving (see app.models.marketing).

Nothing here sends advertising: it only decides who may receive it. Links in letters carry a signed
token instead of a session, so the person can confirm or leave from any device without signing in.
"""

import base64
import hashlib
import hmac
import re
import time
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import MarketingConsent, User
from app.services import mail, notify
from app.services.letters import Button, Letter, render

# the wording of the consent on the site; bump it when the text changes, the log keeps which one was seen
TEXT_VERSION = "2026-12-18"
# the confirming link works for a week, then the person asks again
CONFIRM_SECONDS = 7 * 24 * 3600
# switching on again within this time sends no second letter (no mail bombing someone's inbox)
RESEND_AFTER = timedelta(minutes=10)
# an unsubscribe link must keep working in any old letter
UNSUBSCRIBE_SECONDS: int | None = None

# subject, title, what they asked for, the button, what if it was not them
LETTER = {
    "es": (
        "Confirma tu suscripción a Citobazar",
        "Confirma tu suscripción",
        "Has pedido recibir novedades y ofertas de Citobazar por correo.",
        "Confirmar suscripción",
        "Si no lo pediste tú, ignora este mensaje: sin confirmación no te enviaremos nada.",
    ),
    "en": (
        "Confirm your Citobazar subscription",
        "Confirm your subscription",
        "You asked to receive Citobazar news and offers by email.",
        "Confirm subscription",
        "If it was not you, ignore this message: without confirmation we will send you nothing.",
    ),
    "pt": (
        "Confirme a sua subscrição da Citobazar",
        "Confirme a sua subscrição",
        "Pediu para receber novidades e ofertas da Citobazar por e-mail.",
        "Confirmar subscrição",
        "Se não foi você, ignore esta mensagem: sem confirmação não lhe enviaremos nada.",
    ),
    "fr": (
        "Confirmez votre abonnement à Citobazar",
        "Confirmez votre abonnement",
        "Vous avez demandé à recevoir les nouveautés et offres de Citobazar par e-mail.",
        "Confirmer l’abonnement",
        "Si ce n’était pas vous, ignorez ce message : sans confirmation, nous ne vous enverrons rien.",
    ),
    "de": (
        "Bestätigen Sie Ihr Citobazar-Abo",
        "Bestätigen Sie Ihr Abo",
        "Sie möchten Neuigkeiten und Angebote von Citobazar per E-Mail erhalten.",
        "Abo bestätigen",
        "Waren Sie das nicht, ignorieren Sie diese Nachricht: ohne Bestätigung senden wir nichts.",
    ),
    "uk": (
        "Підтвердіть підписку на Citobazar",
        "Підтвердіть підписку",
        "Ви попросили надсилати вам новини й пропозиції Citobazar на пошту.",
        "Підтвердити підписку",
        "Якщо це були не ви, просто проігноруйте лист: без підтвердження ми нічого не надсилатимемо.",
    ),
    "ru": (
        "Подтвердите подписку на Citobazar",
        "Подтвердите подписку",
        "Вы попросили присылать вам новости и предложения Citobazar на почту.",
        "Подтвердить подписку",
        "Если это были не вы, просто проигнорируйте письмо: без подтверждения мы ничего не пришлём.",
    ),
}


def confirm_letter(lang: str, url: str) -> Letter:
    subject, title, asked, button, not_you = LETTER[lang]
    return Letter(
        lang=lang,
        subject=subject,
        title=title,
        paragraphs=(asked,),
        button=Button(button, url),
        notes=(not_you,),
    )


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
    return notify.newsletter_url(notify.language_of(user), "unsubscribe", make_token("unsubscribe", user.id))


# ------------------------------------------------------------------------------------------------ steps


def _log(
    session: AsyncSession,
    user: User,
    event: str,
    source: str,
    ip: str | None,
    *,
    text_version: str = TEXT_VERSION,
    lang: str | None = None,
) -> None:
    session.add(
        MarketingConsent(
            user_id=user.id,
            event=event,
            source=source,
            email=user.email,
            text_version=text_version,
            lang=lang or notify.language_of(user),
            ip=ip,
        )
    )


async def _locked(session: AsyncSession, user: User) -> User:
    """The row read again under a lock: two steps at once (confirm and leave from two tabs) wait for
    each other instead of one silently undoing the other. Every path ends with a commit, which also
    releases the lock when nothing changed (a rollback would expire the objects the route still reads)."""
    await session.refresh(user, with_for_update=True)
    return user


async def ask(session: AsyncSession, user: User, *, source: str, ip: str | None) -> bool:
    """The person wants the newsletter: a letter with the confirming link goes to their address. They are
    not subscribed until they follow it. False when the letter could not go out: nothing is recorded,
    so they can try again at once."""
    user = await _locked(session, user)
    now = datetime.now(UTC)
    if user.marketing == "on" or not user.email or not user.is_active:
        await session.commit()
        return user.is_active
    if user.marketing == "asked" and user.marketing_at and now - user.marketing_at < RESEND_AFTER:
        await session.commit()
        return True
    lang = notify.language_of(user)
    # the link names this very ask: a later ask or leaving makes it worthless
    url = notify.newsletter_url(lang, "confirm", make_token("confirm", user.id, stamp(now)))
    if not await mail.send(user.email, render(confirm_letter(lang, url))):
        await session.commit()
        return False
    user.marketing, user.marketing_at = "asked", now
    _log(session, user, "asked", source, ip)
    await session.commit()
    return True


async def confirm(session: AsyncSession, token: str, *, ip: str | None) -> bool:
    """The letter's link was followed. Only the link of the latest ask counts: after leaving or asking
    again, an older letter confirms nothing. The proof names the text and language of that ask."""
    found = read_token(token, "confirm", CONFIRM_SECONDS)
    if found is None:
        return False
    user = await session.get(User, found[0], with_for_update=True, populate_existing=True)
    if user is None or not user.is_active or user.marketing_at is None:
        await session.commit()
        return False
    if user.marketing == "on":
        await session.commit()
        return True
    if user.marketing != "asked" or found[1] != stamp(user.marketing_at):
        await session.commit()
        return False
    asked = await session.scalar(
        select(MarketingConsent)
        .where(MarketingConsent.user_id == user.id, MarketingConsent.event == "asked")
        .order_by(MarketingConsent.id.desc())
        .limit(1)
    )
    user.marketing, user.marketing_at = "on", datetime.now(UTC)
    _log(
        session,
        user,
        "confirmed",
        "email_link",
        ip,
        text_version=asked.text_version if asked else TEXT_VERSION,
        lang=asked.lang if asked else None,
    )
    await session.commit()
    return True


async def withdraw_uncommitted(session: AsyncSession, user: User, *, source: str, ip: str | None) -> None:
    """Leaving, locked but not yet committed: for a caller that must change more in the same
    transaction (deleting the account), so a parallel ask cannot slip in between."""
    user = await _locked(session, user)
    if user.marketing == "off":
        return
    user.marketing, user.marketing_at = "off", datetime.now(UTC)
    _log(session, user, "withdrawn", source, ip)


async def withdraw(session: AsyncSession, user: User, *, source: str, ip: str | None) -> None:
    """No more newsletter; an ask waiting for its link is dropped too."""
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
