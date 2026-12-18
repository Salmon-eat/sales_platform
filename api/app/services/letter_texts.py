"""The team's own wording of event letters (models.email.LetterText), per kind and language.

A text may use the placeholders our default text of that kind uses ({title}, {amount}...), nothing else:
a template is checked when it is saved, so a typo in a brace can never stop the worker on a letter.
"""

from dataclasses import dataclass
from string import Formatter

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import LetterText, User
from app.models.i18n import LANGS
from app.services.event_letters import EDITABLE, FIELDS, TEXTS

# the longest text each field takes (the columns of LetterText)
MAX_LENGTH = {"subject": 300, "title": 300, "intro": 2000, "button": 100, "note": 2000}


@dataclass(frozen=True)
class FieldText:
    default: str
    # the team's own text, None when the default is used
    value: str | None


def placeholders(kind: str) -> list[str]:
    """The names a text of this kind may use in braces: those of our own texts, in any language."""
    names: set[str] = set()
    for words in TEXTS[kind].values():
        for template in words.values():
            names |= {name for _, name, _, _ in Formatter().parse(template) if name}
    return sorted(names)


def problems(kind: str, fields: dict[str, str | None]) -> list[str]:
    """What is wrong with the texts, as "field: reason" lines; empty when they can be saved."""
    allowed = set(placeholders(kind))
    found: list[str] = []
    for field, text in fields.items():
        if not text:
            continue
        if len(text) > MAX_LENGTH[field]:
            found.append(f"{field}: too_long")
            continue
        try:
            parts = list(Formatter().parse(text))
        except ValueError:
            found.append(f"{field}: braces")
            continue
        for _, name, spec, conversion in parts:
            if name is None:
                continue
            # only a bare name: "{title.__class__}", "{0}", "{title!r}" or "{title:>99999}" are refused
            if name not in allowed or spec or conversion:
                found.append(f"{field}: unknown {{{name}}}")
    return found


async def overrides(session: AsyncSession, kind: str, lang: str) -> dict[str, str]:
    """The team's texts for one kind and language, only the fields they changed."""
    row = await session.get(LetterText, (kind, lang))
    if row is None:
        return {}
    return {field: value for field in FIELDS if (value := getattr(row, field))}


async def all_fields(session: AsyncSession, kind: str, lang: str) -> dict[str, FieldText]:
    """Every field with our default next to the team's own text, for the editor."""
    base = TEXTS[kind].get(lang) or TEXTS[kind]["es"]
    own = await overrides(session, kind, lang)
    return {field: FieldText(default=base.get(field, ""), value=own.get(field)) for field in FIELDS}


async def save(
    session: AsyncSession, kind: str, lang: str, fields: dict[str, str | None], staff: User
) -> None:
    """Replace the texts of one kind and language; a field left empty goes back to the default.
    Call `problems` first."""
    if kind not in EDITABLE or lang not in LANGS:
        raise ValueError("not editable")
    values = {field: (fields.get(field) or "").strip() or None for field in FIELDS}
    if not any(values.values()):
        await reset(session, kind, lang)
        return
    statement = insert(LetterText).values(kind=kind, lang=lang, updated_by=staff.id, **values)
    await session.execute(
        statement.on_conflict_do_update(
            index_elements=["kind", "lang"],
            set_={**values, "updated_by": staff.id, "updated_at": func.now()},
        )
    )


async def reset(session: AsyncSession, kind: str, lang: str) -> None:
    await session.execute(delete(LetterText).where(LetterText.kind == kind, LetterText.lang == lang))


async def edited(session: AsyncSession, kind: str) -> list[str]:
    """The languages the team has its own texts in, for marks on the editor's language tabs."""
    return sorted(await session.scalars(select(LetterText.lang).where(LetterText.kind == kind)))
