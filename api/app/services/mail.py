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


def _send_resend(to: str, letter: Rendered) -> None:
    payload = json.dumps(
        {
            "from": settings.mail_from,
            "to": [to],
            "subject": letter.subject,
            "html": letter.html,
            "text": letter.text,
        }
    ).encode()
    request = urllib.request.Request(
        RESEND_URL,
        data=payload,
        method="POST",
        headers={
            "Authorization": f"Bearer {settings.resend_api_key}",
            "Content-Type": "application/json",
            # Resend sits behind Cloudflare, which rejects urllib's default agent (error 1010, HTTP 403).
            "User-Agent": "citobazar-api/1.0",
        },
    )
    with urllib.request.urlopen(request, timeout=10) as response:  # noqa: S310 (fixed https URL)
        response.read()


def _send_smtp(to: str, letter: Rendered) -> None:
    message = EmailMessage()
    message["From"] = settings.mail_from
    message["To"] = to
    message["Subject"] = letter.subject
    message.set_content(letter.text)
    message.add_alternative(letter.html, subtype="html")
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
        smtp.starttls()
        if settings.smtp_user:
            smtp.login(settings.smtp_user, settings.smtp_password)
        smtp.send_message(message)


async def send(to: str, letter: Rendered) -> bool:
    """True if the email was sent. Failures are logged, never raised at the visitor."""
    if settings.resend_api_key:
        sender = _send_resend
    elif settings.smtp_host:
        sender = _send_smtp
    else:
        log.warning("email not configured; letter to %s:\n%s\n%s", to, letter.subject, letter.text)
        return False
    try:
        await asyncio.to_thread(sender, to, letter)
        return True
    # ValueError: a header the email library refuses (e.g. a line break in the subject)
    except (OSError, urllib.error.HTTPError, smtplib.SMTPException, ValueError) as error:
        log.error("could not send email to %s: %r", to, error)
        return False
