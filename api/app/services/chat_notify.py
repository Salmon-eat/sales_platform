"""Telling someone by email that a message is waiting for them.

Not one letter per message: a person typing three lines in a row would send three letters. The worker
waits a few minutes, then sends one letter per recipient, however many conversations it covers, and
only about messages that are still unread.
"""

import logging
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Conversation, ConversationMessage, User
from app.services.letters import Button, Item, Letter
from app.services.notify import SWITCH_OFF, account_url, language_of, reachable
from app.services.outbox import deliver

log = logging.getLogger("bazarcito.chat_notify")

# how long a message may sit unread before its owner is told
QUIET_MINUTES = 5
# never write to the same person more often than this
BATCH_LIMIT = 200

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


# title, the line above the messages, the button
TEXT = {
    "es": ("Tienes mensajes nuevos", "Alguien te ha escrito sobre tus anuncios.", "Responder en mi cuenta"),
    "en": ("You have new messages", "Somebody wrote to you about your ads.", "Answer in my account"),
    "pt": ("Tem mensagens novas", "Alguém lhe escreveu sobre os seus anúncios.", "Responder na minha conta"),
    "fr": (
        "Vous avez de nouveaux messages",
        "Quelqu'un vous a écrit au sujet de vos annonces.",
        "Répondre depuis mon compte",
    ),
    "de": (
        "Sie haben neue Nachrichten",
        "Jemand hat Ihnen zu Ihren Anzeigen geschrieben.",
        "In meinem Konto antworten",
    ),
    "uk": ("У вас нові повідомлення", "Вам написали щодо ваших оголошень.", "Відповісти в кабінеті"),
    "ru": ("У вас новые сообщения", "Вам написали по вашим объявлениям.", "Ответить в кабинете"),
}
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

    # everyone the letters name, in one query: recipients and the people who wrote to them
    people_ids = set(for_person) | {m.sender_id for m, _ in pending if m.sender_id}
    people = {user.id: user for user in await session.scalars(select(User).where(User.id.in_(people_ids)))}

    written = 0
    for user_id, items in for_person.items():
        user = people.get(user_id)
        ids = [message.id for message, _ in items]
        if user is None or not reachable(user):
            # nobody to write to, or they asked not to be written to: mark and move on
            await _mark(session, ids)
            continue

        lang = language_of(user)
        sent = await deliver(
            session,
            user,
            unread_letter(lang, [_line(lang, message, chat, people) for message, chat in items]),
        )
        # marked either way: a notice that cannot be delivered must not be retried forever
        await _mark(session, ids)
        written += 1 if sent else 0

    await session.commit()
    return written


def _line(
    lang: str, message: ConversationMessage, chat: Conversation, people: dict[int, User]
) -> tuple[str, str]:
    sender = people.get(message.sender_id) if message.sender_id else None
    # a name is optional, so describe the sender by their role in this deal
    role = SELLER_WORD[lang] if chat.is_seller(message.sender_id or 0) else BUYER_WORD[lang]
    return (sender.name if sender else None) or role, message.text


def unread_letter(lang: str, lines: list[tuple[str, str]]) -> Letter:
    """One letter for every waiting message: (who wrote, what they wrote)."""
    title, intro, button = TEXT[lang]
    return Letter(
        kind="messages",
        lang=lang,
        subject=SUBJECT[lang].format(count=len(lines), word=_plural(lang, len(lines))),
        title=title,
        paragraphs=(intro,),
        items=tuple(Item(title=name, meta=_short(text)) for name, text in lines),
        button=Button(button, account_url(lang, "chats")),
        notes=(SWITCH_OFF[lang],),
    )


async def _mark(session: AsyncSession, ids: list[int]) -> None:
    if ids:
        await session.execute(
            update(ConversationMessage)
            .where(ConversationMessage.id.in_(ids))
            .values(notified_at=datetime.now(UTC))
        )
