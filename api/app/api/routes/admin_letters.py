"""The letters the site sends, as the team sees them: each kind in each language with example data, and a
test copy to the team member's own address to check it in a real mail app."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel

from app.api.deps import RedisDep, SessionDep, require_staff
from app.models import User
from app.models.i18n import Lang
from app.services import outbox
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
