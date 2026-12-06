"""Stop words: the team's list of words that mark an ad for a closer look in the moderation queue.

A word only flags an ad; the moderator still decides. Changes apply to the next ad saved, no deploy.
"""

from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app.api.deps import SessionDep, require_staff
from app.models import STOP_WORD_GROUPS, StopWord, User
from app.services.screening import normalize_word

router = APIRouter(prefix="/admin/stop-words", tags=["admin: stop words"])

Staff = Annotated[User, Depends(require_staff)]
StopWordGroup = Literal[STOP_WORD_GROUPS]  # type: ignore[valid-type]


class StopWordIn(BaseModel):
    group: StopWordGroup
    word: str = Field(min_length=2, max_length=80)


class StopWordOut(BaseModel):
    id: int
    group: str
    word: str
    created_at: datetime


@router.get("", response_model=list[StopWordOut])
async def list_words(session: SessionDep, user: Staff) -> list[StopWord]:
    return list(await session.scalars(select(StopWord).order_by(StopWord.group, StopWord.word)))


@router.post("", response_model=StopWordOut, status_code=status.HTTP_201_CREATED)
async def add_word(body: StopWordIn, session: SessionDep, user: Staff) -> StopWord:
    word = normalize_word(body.word)
    if len(word) < 2:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "too_short")
    added = await session.scalar(
        insert(StopWord)
        .values(group=body.group, word=word, added_by=user.id)
        .on_conflict_do_nothing(index_elements=[StopWord.word])
        .returning(StopWord)
    )
    if added is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "exists")
    await session.commit()
    return added


@router.delete("/{word_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_word(word_id: int, session: SessionDep, user: Staff) -> None:
    word = await session.get(StopWord, word_id)
    if word is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    await session.delete(word)
    await session.commit()
