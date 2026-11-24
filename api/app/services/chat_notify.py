"""Telling someone by email that a message is waiting for them.

Not one letter per message: a person typing three lines in a row would send three letters. The worker
waits a few minutes, then sends one letter per recipient, however many conversations it covers, and
only about messages that are still unread.
"""

import logging
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import Conversation, ConversationMessage, User
from app.models.i18n import url_prefix
from app.services import mail, telegram_send

log = logging.getLogger("bazarcito.chat_notify")

# how long a message may sit unread before its owner is told
QUIET_MINUTES = 5
# never write to the same person more often than this
BATCH_LIMIT = 200

ACCOUNT_SLUG = {
    "es": "cuenta",
    "en": "account",
    "pt": "conta",
    "fr": "compte",
    "de": "konto",
    "uk": "kabinet",
    "ru": "kabinet",
}

# Ukrainian and Russian plurals have three forms (one / few / many): "1 нових повідомлень" is wrong.
# The other languages need only one / many.
FORMS = {
    "es": ("mensaje nuevo", "mensajes nuevos", "mensajes nuevos"),
    "en": ("new message", "new messages", "new messages"),
    "pt": ("mensagem nova", "mensagens novas", "mensagens novas"),
    "fr": ("nouveau message", "nouveaux messages", "nouveaux messages"),
    "de": ("neue Nachricht", "neue Nachrichten", "neue Nachrichten"),
    "uk": ("нове повідомлення", "нові повідомлення", "нових повідомлень"),
    "ru": ("новое сообщение", "новых сообщения", "новых сообщений"),
}
SUBJECT = {
    "es": "Tienes {count} {word} en Citobazar",
    "en": "You have {count} {word} on Citobazar",
    "pt": "Tem {count} {word} no Citobazar",
    "fr": "Vous avez {count} {word} sur Citobazar",
    "de": "Sie haben {count} {word} auf Citobazar",
    "uk": "У вас {count} {word} на Citobazar",
    "ru": "У вас {count} {word} на Citobazar",
}


def _plural(lang: str, count: int) -> str:
    one, few, many = FORMS[lang]
    if lang not in ("uk", "ru"):
        return one if count == 1 else few
    tens, unit = count % 100, count % 10
    if 11 <= tens <= 14:
        return many
    if unit == 1:
        return one
    if 2 <= unit <= 4:
        return few
    return many


BODY = {
    "es": (
        "Alguien te ha escrito sobre tus anuncios.\n\n{lines}\n\n"
        "Responde desde tu cuenta: {url}\n\n"
        "Si no quieres estos avisos, escríbenos desde la página de contacto."
    ),
    "en": (
        "Somebody wrote to you about your ads.\n\n{lines}\n\n"
        "Answer from your account: {url}\n\n"
        "If you would rather not get these, tell us from the contact page."
    ),
    "pt": (
        "Alguém lhe escreveu sobre os seus anúncios.\n\n{lines}\n\n"
        "Responda a partir da sua conta: {url}\n\n"
        "Se não quiser estes avisos, escreva-nos a partir da página de contacto."
    ),
    "fr": (
        "Quelqu'un vous a écrit au sujet de vos annonces.\n\n{lines}\n\n"
        "Répondez depuis votre compte : {url}\n\n"
        "Si vous ne souhaitez plus recevoir ces messages, écrivez-nous depuis la page de contact."
    ),
    "de": (
        "Jemand hat Ihnen zu Ihren Anzeigen geschrieben.\n\n{lines}\n\n"
        "Antworten Sie in Ihrem Konto: {url}\n\n"
        "Wenn Sie diese E-Mails nicht möchten, schreiben Sie uns über die Kontaktseite."
    ),
    "uk": (
        "Вам написали щодо ваших оголошень.\n\n{lines}\n\n"
        "Відповісти можна в кабінеті: {url}\n\n"
        "Якщо такі листи не потрібні — напишіть нам зі сторінки контактів."
    ),
    "ru": (
        "Вам написали по вашим объявлениям.\n\n{lines}\n\n"
        "Ответить можно в кабинете: {url}\n\n"
        "Если такие письма не нужны — напишите нам со страницы контактов."
    ),
}
LINE = "· {name}: {text}"
BUYER_WORD = {
    "es": "Comprador",
    "en": "Buyer",
    "pt": "Comprador",
    "fr": "Acheteur",
    "de": "Käufer",
    "uk": "Покупець",
    "ru": "Покупатель",
}
SELLER_WORD = {
    "es": "Vendedor",
    "en": "Seller",
    "pt": "Vendedor",
    "fr": "Vendeur",
    "de": "Verkäufer",
    "uk": "Продавець",
    "ru": "Продавец",
}


def _account_url(lang: str) -> str:
    site = settings.public_site_url.rstrip("/")
    code = lang if lang in ACCOUNT_SLUG else "es"
    return f"{site}/{url_prefix(code)}/{ACCOUNT_SLUG[code]}?tab=chats"


def _short(text: str, limit: int = 120) -> str:
    one_line = " ".join(text.split())
    return one_line if len(one_line) <= limit else f"{one_line[: limit - 1]}…"


async def pending_messages(session: AsyncSession) -> list[tuple[ConversationMessage, Conversation]]:
    """Unread, not yet announced, and old enough that the writer has stopped typing."""
    cutoff = datetime.now(UTC) - timedelta(minutes=QUIET_MINUTES)
    rows = await session.execute(
        select(ConversationMessage, Conversation)
        .join(Conversation, Conversation.id == ConversationMessage.conversation_id)
        .where(
            ConversationMessage.read_at.is_(None),
            ConversationMessage.notified_at.is_(None),
            ConversationMessage.created_at < cutoff,
        )
        .order_by(ConversationMessage.id)
        .limit(BATCH_LIMIT)
    )
    return list(rows.all())


async def notify_unread(session: AsyncSession) -> int:
    """One letter per person. Returns how many people were written to."""
    pending = await pending_messages(session)
    if not pending:
        return 0

    # recipient -> the messages waiting for them
    for_person: dict[int, list[tuple[ConversationMessage, Conversation]]] = {}
    for message, chat in pending:
        if message.sender_id is None:
            continue
        recipient = chat.other_side(message.sender_id)
        for_person.setdefault(recipient, []).append((message, chat))

    written = 0
    for user_id, items in for_person.items():
        user = await session.get(User, user_id)
        ids = [message.id for message, _ in items]
        reachable = (
            user is not None
            and user.is_active
            and ((user.notify_email and user.email) or (user.notify_telegram and user.telegram_id))
        )
        if not reachable:
            # nobody to write to, or they asked not to be written to: mark and move on
            await _mark(session, ids)
            continue
        assert user is not None

        lang = user.lang if user.lang in SUBJECT else "es"
        lines = []
        for message, chat in items:
            sender = await session.get(User, message.sender_id) if message.sender_id else None
            # a name is optional, so describe the sender by their role in this deal
            role = SELLER_WORD[lang] if chat.is_seller(message.sender_id or 0) else BUYER_WORD[lang]
            name = (sender.name if sender else None) or role
            lines.append(LINE.format(name=name, text=_short(message.text)))

        subject = SUBJECT[lang].format(count=len(items), word=_plural(lang, len(items)))
        body = BODY[lang].format(lines="\n".join(lines), url=_account_url(lang))

        # Telegram first when they signed in with it: it arrives in seconds and costs nothing.
        # If the bot may not write to them (they never opened it), the letter goes instead.
        sent = False
        if user.notify_telegram and user.telegram_id:
            sent = await telegram_send.send(user.telegram_id, f"{subject}\n\n{body}")
        if not sent and user.notify_email and user.email:
            sent = await mail.send(user.email, subject, body)

        # marked either way: a notice that cannot be delivered must not be retried forever
        await _mark(session, ids)
        written += 1 if sent else 0

    await session.commit()
    return written


async def _mark(session: AsyncSession, ids: list[int]) -> None:
    if ids:
        await session.execute(
            update(ConversationMessage)
            .where(ConversationMessage.id.in_(ids))
            .values(notified_at=datetime.now(UTC))
        )
