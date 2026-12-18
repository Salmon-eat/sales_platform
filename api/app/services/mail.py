"""Sending email: sign-in codes, notices and the newsletter confirmation.

Two ways, chosen by the settings: Resend (an HTTPS request, nothing to install) or a plain SMTP server.
With neither configured (local development), the email is written to the log instead of being sent, so
the sign-in code is visible in the console.
"""

import asyncio
import json
import logging
import smtplib
import urllib.error
import urllib.request
from email.message import EmailMessage

from app.core.config import settings
from app.services.letters import Rendered

log = logging.getLogger("bazarcito.mail")

RESEND_URL = "https://api.resend.com/emails"


def _from(sender: str) -> str:
    return {"info": settings.mail_from_info, "support": settings.mail_from_support}.get(
        sender, settings.mail_from
    )


def _reply_to(sender: str) -> str | None:
    """A letter from support can be answered: the answer reaches the team, not a dead no-reply box."""
    return settings.support_email if sender == "support" else None


def _leave_headers(one_click: str) -> dict[str, str]:
    """The headers that let a mail app offer its own "unsubscribe" with one click (RFC 8058);
    Gmail and Yahoo require them on bulk mail."""
    return {"List-Unsubscribe": f"<{one_click}>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"}


def _send_resend(to: str, letter: Rendered, sender: str, key: str | None) -> None:
    fields = {
        "from": _from(sender),
        "to": [to],
        "subject": letter.subject,
        "html": letter.html,
        "text": letter.text,
    }
    if reply_to := _reply_to(sender):
        fields["reply_to"] = reply_to
    if letter.one_click:
        fields["headers"] = _leave_headers(letter.one_click)
    payload = json.dumps(fields).encode()
    request = urllib.request.Request(
        RESEND_URL,
        data=payload,
        method="POST",
        headers={
            "Authorization": f"Bearer {settings.resend_api_key}",
            "Content-Type": "application/json",
            # Resend sits behind Cloudflare, which rejects urllib's default agent (error 1010, HTTP 403).
            "User-Agent": "citobazar-api/1.0",
            # a letter sent again after a crash is dropped by Resend instead of reaching the person twice
            **({"Idempotency-Key": key} if key else {}),
        },
    )
    with urllib.request.urlopen(request, timeout=10) as response:  # noqa: S310 (fixed https URL)
        response.read()


def _send_smtp(to: str, letter: Rendered, sender: str, key: str | None) -> None:
    del key  # plain SMTP has no idempotency key: a repeat after a crash may arrive twice
    message = EmailMessage()
    message["From"] = _from(sender)
    if reply_to := _reply_to(sender):
        message["Reply-To"] = reply_to
    message["To"] = to
    message["Subject"] = letter.subject
    for name, value in (_leave_headers(letter.one_click) if letter.one_click else {}).items():
        message[name] = value
    message.set_content(letter.text)
    message.add_alternative(letter.html, subtype="html")
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
        smtp.starttls()
        if settings.smtp_user:
            smtp.login(settings.smtp_user, settings.smtp_password)
        smtp.send_message(message)


def configured() -> bool:
    return bool(settings.resend_api_key or settings.smtp_host)


async def try_send(to: str, letter: Rendered, sender: str = "noreply", key: str | None = None) -> str | None:
    """None if the mail service took the letter, else what went wrong (for the history of letters).
    Failures are logged, never raised at the visitor."""
    if settings.resend_api_key:
        transport = _send_resend
    elif settings.smtp_host:
        transport = _send_smtp
    else:
        log.warning("email not configured; letter to %s:\n%s\n%s", to, letter.subject, letter.text)
        return "mail is not set up"
    try:
        await asyncio.to_thread(transport, to, letter, sender, key)
        return None
    # ValueError: a header the email library refuses (e.g. a line break in the subject)
    except (OSError, urllib.error.HTTPError, smtplib.SMTPException, ValueError) as error:
        log.error("could not send email to %s: %r", to, error)
        return repr(error)[:300]


async def send(to: str, letter: Rendered, sender: str = "noreply") -> bool:
    """True if the email was sent."""
    return await try_send(to, letter, sender) is None
