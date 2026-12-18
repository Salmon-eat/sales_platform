"""The one look of every Citobazar letter: logo, orange rule, title, body, button, footer.

Each letter only says what it is about (a `Letter`); `render` turns it into HTML and a plain-text copy,
so a change of style is made here once and reaches every letter. Mail clients ignore most of CSS:
the HTML is built of tables with inline styles, at most 600 px wide, and readable with images off
(the logo is text, a photo only adds to a line that already has a title).
"""

from dataclasses import dataclass
from html import escape

from app.core.config import settings

INK = "#172033"  # dark navy text, as in the owner's mockups
MUTED = "#5B6170"
ACCENT = "#FF6A1A"  # the brand orange, for the rule and the logo
BUTTON = "#E8590C"  # a darker orange, so white text on it stays readable
CODE_BG = "#FFE3C7"
PAGE_BG = "#F6F2EA"
LINE = "#EDE6DA"
FONT = "'Onest', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"

SUPPORT = {
    "es": "Ayuda",
    "en": "Support",
    "pt": "Apoio",
    "fr": "Assistance",
    "de": "Hilfe",
    "uk": "Підтримка",
    "ru": "Поддержка",
}


@dataclass(frozen=True)
class Button:
    label: str
    url: str


# the footer of a newsletter letter: why it came and how to stop it
LEAVE = {
    "es": ("Recibes este correo porque aceptaste noticias y ofertas de Citobazar.", "Darse de baja"),
    "en": ("You get this email because you agreed to news and offers from Citobazar.", "Unsubscribe"),
    "pt": ("Recebe este e-mail porque aceitou novidades e ofertas da Citobazar.", "Cancelar subscrição"),
    "fr": (
        "Vous recevez cet e-mail car vous avez accepté les actualités et offres de Citobazar.",
        "Se désabonner",
    ),
    "de": (
        "Du erhältst diese E-Mail, weil du Neuigkeiten und Angebote von Citobazar zugestimmt hast.",
        "Abmelden",
    ),
    "uk": ("Ви отримали цей лист, бо погодилися на новини й пропозиції Citobazar.", "Відписатися"),
    "ru": (
        "Вы получили это письмо, потому что согласились на новости и предложения Citobazar.",
        "Отписаться",
    ),
}


@dataclass(frozen=True)
class Unsubscribe:
    """How a newsletter reader leaves: a page with a button, and the address mail apps POST to when
    the reader presses their own "unsubscribe" (RFC 8058, the List-Unsubscribe header)."""

    page: str
    one_click: str


@dataclass(frozen=True)
class Item:
    """One line of a list: an ad, a message, a request. A photo is optional and never carries meaning."""

    title: str
    meta: str = ""
    url: str | None = None
    photo: str | None = None


@dataclass(frozen=True)
class Letter:
    lang: str
    subject: str
    title: str
    # which letter this is, for the history of sent letters ("code", "payment_ok", ...)
    kind: str = ""
    # which address it goes out from: noreply, info or support (models.email.EMAIL_SENDERS)
    sender: str = "noreply"
    paragraphs: tuple[str, ...] = ()
    # a receipt's lines: (what, value), e.g. ("Сума", "4,99 €")
    facts: tuple[tuple[str, str], ...] = ()
    code: str | None = None
    # one line right under the code: how long it lasts
    code_note: str = ""
    items: tuple[Item, ...] = ()
    button: Button | None = None
    # small print under the button: why the letter came, what to do if it was not you
    notes: tuple[str, ...] = ()
    # the line a mail app shows next to the subject before the letter is opened
    preheader: str = ""
    # only newsletter letters: every one of them must let the reader leave
    unsubscribe: Unsubscribe | None = None


@dataclass(frozen=True)
class Rendered:
    subject: str
    html: str
    text: str
    # the List-Unsubscribe address of a newsletter letter, for the mail headers
    one_click: str | None = None


def absolute(url: str | None) -> str | None:
    """Site paths (/media/...) become full addresses: a letter is read far away from the site."""
    if not url:
        return None
    if url.startswith(("http://", "https://", "mailto:")):
        return url
    return f"{settings.public_site_url.rstrip('/')}/{url.lstrip('/')}"


def _a(url: str) -> str:
    return escape(url, quote=True)


def _logo() -> str:
    return (
        f'<a href="{_a(settings.public_site_url)}" style="text-decoration:none;font-family:{FONT};'
        f'font-size:30px;font-weight:800;letter-spacing:-0.5px;line-height:1">'
        f'<span style="color:{INK}">cito</span><span style="color:{ACCENT}">bazar</span></a>'
    )


def _items_html(items: tuple[Item, ...]) -> str:
    rows = []
    for item in items:
        title = escape(item.title)
        if item.url:
            title = f'<a href="{_a(item.url)}" style="color:{INK};text-decoration:none">{title}</a>'
        meta = (
            f'<div style="font-size:14px;line-height:20px;color:{MUTED};padding-top:4px">'
            f"{escape(item.meta)}</div>"
            if item.meta
            else ""
        )
        photo = absolute(item.photo)
        picture = (
            f'<td width="112" valign="top" style="padding:12px 16px 12px 0">'
            f'<img src="{_a(photo)}" width="112" height="84" alt="" '
            f'style="display:block;width:112px;height:84px;object-fit:cover;border-radius:10px;border:0"></td>'
            if photo
            else ""
        )
        rows.append(
            # a row without a photo spans both columns, or a list that mixes both squeezes it into 112 px
            f'<tr>{picture}<td valign="middle"{"" if photo else ' colspan="2"'} '
            f'style="padding:12px 0;border-bottom:1px solid {LINE}">'
            f'<div style="font-size:16px;line-height:22px;font-weight:700;color:{INK}">{title}</div>'
            f"{meta}</td></tr>"
        )
    return (
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" '
        f'style="margin:8px 0 8px">{"".join(rows)}</table>'
    )


def _facts_html(facts: tuple[tuple[str, str], ...]) -> str:
    rows = "".join(
        f'<tr><td style="padding:10px 0;border-bottom:1px solid {LINE};font-size:15px;color:{MUTED}">'
        f"{escape(label)}</td>"
        f'<td align="right" style="padding:10px 0;border-bottom:1px solid {LINE};font-size:15px;'
        f'font-weight:700;color:{INK}">{escape(value)}</td></tr>'
        for label, value in facts
    )
    return (
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" '
        f'style="margin:8px 0 8px">{rows}</table>'
    )


def _button_html(button: Button) -> str:
    return (
        '<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" '
        'style="margin:24px auto 8px"><tr>'
        f'<td align="center" bgcolor="{BUTTON}" style="border-radius:12px">'
        f'<a href="{_a(button.url)}" style="display:inline-block;padding:16px 36px;font-family:{FONT};'
        f'font-size:18px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:12px">'
        f"{escape(button.label)}</a></td></tr></table>"
    )


def _leave(letter: Letter) -> tuple[str, str]:
    return LEAVE.get(letter.lang, LEAVE["es"])


def _leave_html(letter: Letter) -> str:
    if letter.unsubscribe is None:
        return ""
    why, label = _leave(letter)
    return (
        f'<br><span style="font-size:13px">{escape(why)} '
        f'<a href="{_a(letter.unsubscribe.page)}" style="color:{MUTED};text-decoration:underline">'
        f"{escape(label)}</a></span>"
    )


def render_html(letter: Letter) -> str:
    support = settings.support_email
    body: list[str] = []
    body.append(
        f'<h1 style="margin:0 0 16px;font-size:28px;line-height:34px;font-weight:800;color:{INK}">'
        f"{escape(letter.title)}</h1>"
    )
    for paragraph in letter.paragraphs:
        body.append(
            f'<p style="margin:0 0 14px;font-size:16px;line-height:24px;color:{INK}">{escape(paragraph)}</p>'
        )
    if letter.code:
        body.append(
            f'<div style="margin:20px 0 8px;padding:20px 12px;background:{CODE_BG};border-radius:14px;'
            f'text-align:center;font-size:44px;line-height:52px;font-weight:800;letter-spacing:8px;color:{INK}">'
            f"{escape(letter.code)}</div>"
        )
        if letter.code_note:
            body.append(
                f'<p style="margin:0 0 8px;font-size:15px;line-height:22px;color:{INK};text-align:center">'
                f"{escape(letter.code_note)}</p>"
            )
    if letter.facts:
        body.append(_facts_html(letter.facts))
    if letter.items:
        body.append(_items_html(letter.items))
    if letter.button:
        body.append(_button_html(letter.button))
    for note in letter.notes:
        body.append(
            f'<p style="margin:12px 0 0;font-size:14px;line-height:20px;color:{MUTED};text-align:center">'
            f"{escape(note)}</p>"
        )

    preheader = escape(letter.preheader or (letter.paragraphs[0] if letter.paragraphs else letter.title))
    return f"""<!DOCTYPE html>
<html lang="{escape(letter.lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>{escape(letter.subject)}</title>
</head>
<body style="margin:0;padding:0;background:{PAGE_BG};font-family:{FONT};color:{INK}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">{preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="{PAGE_BG}">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFFFF"
 style="max-width:600px;background:#FFFFFF;border-radius:18px">
<tr><td style="padding:28px 32px 0">{_logo()}
<div style="height:3px;line-height:3px;font-size:0;background:{ACCENT};margin:20px 0 28px">&nbsp;</div>
</td></tr>
<tr><td style="padding:0 32px 8px;font-family:{FONT}">{"".join(body)}</td></tr>
<tr><td style="padding:24px 32px 28px">
<div style="border-top:1px solid {LINE};padding-top:18px;text-align:center;font-size:14px;
 line-height:22px;color:{MUTED}">
Citobazar<br>{escape(SUPPORT.get(letter.lang, SUPPORT["es"]))}:
<a href="mailto:{_a(support)}" style="color:{BUTTON};text-decoration:none">{escape(support)}</a>
{_leave_html(letter)}</div></td></tr>
</table>
</td></tr>
</table>
</body>
</html>"""


def render_text(letter: Letter) -> str:
    """The same letter for mail apps that show plain text, and for the log when mail is not set up."""
    lines = [letter.title, ""]
    lines += [f"{paragraph}\n" for paragraph in letter.paragraphs]
    if letter.code:
        lines += [letter.code, ""]
        if letter.code_note:
            lines += [letter.code_note, ""]
    lines += [f"{label}: {value}" for label, value in letter.facts]
    if letter.facts:
        lines.append("")
    for item in letter.items:
        lines.append(f"· {item.title}" + (f" — {item.meta}" if item.meta else ""))
        if item.url:
            lines.append(f"  {item.url}")
    if letter.items:
        lines.append("")
    if letter.button:
        lines += [f"{letter.button.label}: {letter.button.url}", ""]
    lines += [f"{note}\n" for note in letter.notes]
    lines.append(f"Citobazar · {SUPPORT.get(letter.lang, SUPPORT['es'])}: {settings.support_email}")
    if letter.unsubscribe:
        why, label = _leave(letter)
        lines += ["", why, f"{label}: {letter.unsubscribe.page}"]
    return "\n".join(lines)


def render(letter: Letter) -> Rendered:
    return Rendered(
        subject=letter.subject,
        html=render_html(letter),
        text=render_text(letter),
        one_click=letter.unsubscribe.one_click if letter.unsubscribe else None,
    )
