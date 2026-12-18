"""Visitor accounts: sign in with a code sent by email, or with Google. No passwords anywhere.

The code lives in Redis for ten minutes as a hash, with a limit on tries and on how often a new one can be
asked for. The account itself is an ordinary `users` row with role 'user'; the session is the same
server-side session the team uses, only under a different cookie on the site.
"""

import hashlib
import logging
import secrets
from datetime import UTC, datetime

from fastapi import HTTPException, status
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import Company, Resume, SavedSearch, User
from app.models.enums import UserRole
from app.services import outbox
from app.services.letters import Letter
from app.services.listings import take_down_owned

log = logging.getLogger("bazarcito.accounts")

CODE_TTL = 600  # ten minutes
MAX_TRIES = 5
RESEND_AFTER = 60  # seconds between two codes for the same address
CODES_PER_DAY = 10

SUBJECT = {
    "es": "Tu código de acceso a Citobazar",
    "en": "Your Citobazar sign-in code",
    "pt": "O seu código de acesso ao Citobazar",
    "fr": "Votre code de connexion à Citobazar",
    "de": "Ihr Anmeldecode für Citobazar",
    "uk": "Ваш код входу на Citobazar",
    "ru": "Ваш код входа на Citobazar",
}
# title, the line above the code, the line under it, the small print
CODE_TEXT = {
    "es": (
        "Acceso a Citobazar",
        "Usa este código de un solo uso para entrar en tu cuenta.",
        "El código es válido 10 minutos.",
        "Si no lo has pedido, ignora este mensaje. No compartas el código con nadie.",
    ),
    "en": (
        "Sign in to Citobazar",
        "Use this one-time code to sign in to your account.",
        "The code is valid for 10 minutes.",
        "If you did not ask for it, ignore this email. Never share the code with anyone.",
    ),
    "pt": (
        "Acesso ao Citobazar",
        "Use este código de utilização única para entrar na sua conta.",
        "O código é válido durante 10 minutos.",
        "Se não o pediu, ignore esta mensagem. Não partilhe o código com ninguém.",
    ),
    "fr": (
        "Connexion à Citobazar",
        "Utilisez ce code à usage unique pour vous connecter à votre compte.",
        "Le code est valable 10 minutes.",
        "Si vous ne l'avez pas demandé, ignorez ce message. Ne communiquez le code à personne.",
    ),
    "de": (
        "Anmeldung bei Citobazar",
        "Verwenden Sie diesen Einmalcode, um sich in Ihrem Konto anzumelden.",
        "Der Code ist 10 Minuten gültig.",
        "Falls Sie ihn nicht angefordert haben, ignorieren Sie diese E-Mail. "
        "Geben Sie den Code niemandem weiter.",
    ),
    "uk": (
        "Вхід у Citobazar",
        "Використайте цей одноразовий код для входу у свій кабінет.",
        "Код дійсний 10 хвилин.",
        "Якщо ви не запитували код, проігноруйте цей лист. Нікому не передавайте код.",
    ),
    "ru": (
        "Вход в Citobazar",
        "Используйте этот одноразовый код для входа в свой кабинет.",
        "Код действует 10 минут.",
        "Если вы не запрашивали код, проигнорируйте письмо. Никому не сообщайте код.",
    ),
}


def code_letter(lang: str, code: str) -> Letter:
    """No button back to the site: the person already has the sign-in page open and waiting for the code,
    and a fresh page there would ask for the address again."""
    lang = lang if lang in CODE_TEXT else "es"
    title, intro, valid, ignore = CODE_TEXT[lang]
    return Letter(
        kind="code",
        lang=lang,
        subject=SUBJECT[lang],
        title=title,
        paragraphs=(intro,),
        code=code,
        code_note=valid,
        notes=(ignore,),
        preheader=f"{code} · {valid}",
    )


def _key(email: str) -> str:
    return f"login:{email}"


def _hash(email: str, code: str) -> str:
    return hashlib.sha256(f"{email}:{code}".encode()).hexdigest()


async def send_code(session: AsyncSession, redis: Redis, email: str, lang: str) -> None:
    """A six-digit code by email. The answer never says whether the address is known to us."""
    email = email.lower().strip()
    code = f"{secrets.randbelow(1_000_000):06d}"
    try:
        if await redis.ttl(_key(email)) > CODE_TTL - RESEND_AFTER:
            raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "wait_before_resend")
        day_key = f"login:day:{email}"
        sent_today = await redis.incr(day_key)
        if sent_today == 1:
            await redis.expire(day_key, 86400)
        if sent_today > CODES_PER_DAY:
            raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "too_many_codes")
        await redis.hset(_key(email), mapping={"hash": _hash(email, code), "tries": 0})
        await redis.expire(_key(email), CODE_TTL)
    except RedisError as exc:
        log.error("redis is down, cannot start a sign-in: %r", exc)
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "try_again_later") from exc

    # the history keeps that a code went, never the code itself
    await outbox.record(session, code_letter(lang, code), email)
    await session.commit()


async def check_code(redis: Redis, email: str, code: str) -> None:
    email = email.lower().strip()
    try:
        data = await redis.hgetall(_key(email))
        if not data:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "code_expired")
        if int(data.get("tries", 0)) >= MAX_TRIES:
            await redis.delete(_key(email))
            raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "too_many_tries")
        if not secrets.compare_digest(data.get("hash", ""), _hash(email, code.strip())):
            await redis.hincrby(_key(email), "tries", 1)
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "wrong_code")
        await redis.delete(_key(email))
    except RedisError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "try_again_later") from exc


async def get_or_create(
    session: AsyncSession,
    *,
    email: str,
    name: str | None = None,
    lang: str = "es",
    google_sub: str | None = None,
    avatar: str | None = None,
) -> User:
    """The visitor's account. An email that belongs to the team signs that person in as staff instead."""
    email = email.lower().strip()
    user = await session.scalar(select(User).where(User.email == email))
    if user is None:
        if not settings.registration_open:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "registration_closed")
        user = User(
            email=email,
            name=name,
            lang=lang,
            role=UserRole.USER,
            avatar=avatar,
            google_sub=google_sub,
            is_active=True,  # set here: the column default only lands on the insert
        )
        session.add(user)
    else:
        if google_sub and user.google_sub and user.google_sub != google_sub:
            # the address now belongs to a different Google account
            raise HTTPException(status.HTTP_403_FORBIDDEN, "not_allowed")
        user.google_sub = user.google_sub or google_sub
        user.name = user.name or name
        user.avatar = avatar or user.avatar
    if not user.is_active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "not_allowed")
    await session.flush()
    return user


async def delete_account(session: AsyncSession, user: User) -> None:
    """GDPR: the person's data goes, the row stays so the statistics do not break.

    Everything the person had on show goes down with the account: ads, the firm page, the CV for
    employers and the saved-search emails. Rows are kept, not erased: how long each kind may be kept
    is the retention policy's decision, not this function's. The address is replaced, so signing in
    with the same email later starts a new, empty account."""
    await take_down_owned(session, user.id)
    await session.execute(
        update(Company).where(Company.owner_id == user.id, Company.status != "hidden").values(status="hidden")
    )
    await session.execute(update(Resume).where(Resume.user_id == user.id).values(is_public=False))
    await session.execute(update(SavedSearch).where(SavedSearch.user_id == user.id).values(notify=False))
    user.email = f"deleted-{user.id}@citobazar.invalid"
    user.name = None
    user.phone = None
    user.avatar = None
    user.google_sub = None
    user.is_active = False
    user.deleted_at = datetime.now(UTC)
    await session.commit()
