"""The letters the site sends, as the team sees them: each kind in each language with example data, and a
test copy to the team member's own address to check it in a real mail app."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.api.deps import RedisDep, SessionDep, require_staff
from app.models import User
from app.models.i18n import Lang
from app.services import letter_texts, outbox
from app.services.event_letters import EDITABLE
from app.services.letter_samples import KINDS, sample
from app.services.letters import render

router = APIRouter(prefix="/admin/letters", tags=["admin: letters"])

Staff = Annotated[User, Depends(require_staff)]
Kind = Literal[KINDS]  # type: ignore[valid-type]


class LetterKindsOut(BaseModel):
    kinds: list[str]


class LetterPreviewOut(BaseModel):
    subject: str
    html: str
    text: str


class LetterTestOut(BaseModel):
    sent_to: str


@router.get("", response_model=LetterKindsOut)
async def kinds(_: Staff) -> LetterKindsOut:
    return LetterKindsOut(kinds=list(KINDS))


@router.get("/{kind}", response_model=LetterPreviewOut)
async def preview(kind: Kind, lang: Lang, _: Staff, session: SessionDep, redis: RedisDep) -> LetterPreviewOut:
    letter = render(await sample(kind, lang, session, redis))
    return LetterPreviewOut(subject=letter.subject, html=letter.html, text=letter.text)


@router.post("/{kind}/test", response_model=LetterTestOut)
async def send_test(
    kind: Kind, lang: Lang, staff: Staff, session: SessionDep, redis: RedisDep
) -> LetterTestOut:
    """Only to the team member's own address: this page can never write to anybody else."""
    if not staff.email:
        raise HTTPException(status.HTTP_409_CONFLICT, "no_email")
    sent = await outbox.record(
        session, await sample(kind, lang, session, redis), staff.email, user_id=staff.id
    )
    await session.commit()
    if not sent:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "mail_failed")
    return LetterTestOut(sent_to=staff.email)


# ------------------------------------------------------------------------------------- the team's wording

# each field's own limit is checked by letter_texts.problems
Text = Annotated[str | None, Field(max_length=2000)]


class FieldTextOut(BaseModel):
    default: str
    value: str | None


class LetterTextsOut(BaseModel):
    # the names a text may use in braces, e.g. {title}
    placeholders: list[str]
    fields: dict[str, FieldTextOut]
    # the languages the team has its own texts in
    edited: list[str]


class LetterTextsIn(BaseModel):
    subject: Text = None
    title: Text = None
    intro: Text = None
    button: Text = None
    note: Text = None


def _editable(kind: str) -> str:
    if kind not in EDITABLE:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_editable")
    return kind


@router.get("/{kind}/texts", response_model=LetterTextsOut)
async def wording(kind: str, lang: Lang, _: Staff, session: SessionDep) -> LetterTextsOut:
    kind = _editable(kind)
    fields = await letter_texts.all_fields(session, kind, lang)
    return LetterTextsOut(
        placeholders=letter_texts.placeholders(kind),
        fields={name: FieldTextOut(default=f.default, value=f.value) for name, f in fields.items()},
        edited=await letter_texts.edited(session, kind),
    )


@router.put("/{kind}/texts", status_code=status.HTTP_204_NO_CONTENT)
async def save_wording(kind: str, lang: Lang, body: LetterTextsIn, staff: Staff, session: SessionDep) -> None:
    """Empty fields go back to our default; a text with an unknown {placeholder} is refused."""
    kind = _editable(kind)
    fields = body.model_dump()
    if found := letter_texts.problems(kind, fields):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, {"problems": found})
    await letter_texts.save(session, kind, lang, fields, staff)
    await session.commit()


@router.delete("/{kind}/texts", status_code=status.HTTP_204_NO_CONTENT)
async def reset_wording(kind: str, lang: Lang, _: Staff, session: SessionDep) -> None:
    await letter_texts.reset(session, _editable(kind), lang)
    await session.commit()
