"""Page texts (FAQ, about, contact, legal...) edited by the team, without a deploy.

The seed (seeds/content.json) gives the first version; once a text is saved here it is marked as edited
and seed-content leaves it alone. "Back to the original" puts the seed's text back at once.
"""

from datetime import UTC, datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from app.api.deps import SessionDep, require_staff
from app.importers.content import original_text
from app.models import User
from app.models.i18n import LANGS
from app.models.pages import ContentBlock

router = APIRouter(prefix="/admin/content", tags=["admin: content"])

Staff = Annotated[User, Depends(require_staff)]


class ContentKeyOut(BaseModel):
    key: str
    langs: list[str]
    edited_at: datetime | None  # the latest edit in the admin, any language


class ContentTextOut(BaseModel):
    lang: str
    title: str
    body: str
    data: dict[str, Any]
    edited_at: datetime | None


class ContentIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    body: str = Field("", max_length=50_000)
    # structured parts (FAQ items, contact lines): kept as they are, the page reads them
    data: dict[str, Any] = Field(default_factory=dict)


def same_shape(old: Any, new: Any) -> bool:
    """The page reads the structured part in a fixed shape (FAQ "items" as a list of {q, a}...): an
    edit may change the words, add or drop list entries, but not turn a list into text or rename keys."""
    if isinstance(old, dict):
        return (
            isinstance(new, dict)
            and old.keys() == new.keys()
            and all(same_shape(old[k], new[k]) for k in old)
        )
    if isinstance(old, list):
        return isinstance(new, list) and (not old or all(same_shape(old[0], item) for item in new))
    if isinstance(old, bool) or isinstance(new, bool):
        return isinstance(old, bool) and isinstance(new, bool)
    if isinstance(old, int | float):
        return isinstance(new, int | float)
    return type(old) is type(new) or old is None


def _lang(lang: str) -> str:
    if lang not in LANGS:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown language")
    return lang


@router.get("", response_model=list[ContentKeyOut])
async def keys(_: Staff, session: SessionDep) -> list[ContentKeyOut]:
    rows = await session.execute(
        select(ContentBlock.key, func.array_agg(ContentBlock.lang), func.max(ContentBlock.edited_at))
        .group_by(ContentBlock.key)
        .order_by(ContentBlock.key)
    )
    return [ContentKeyOut(key=key, langs=sorted(langs), edited_at=edited) for key, langs, edited in rows]


@router.get("/{key}", response_model=list[ContentTextOut])
async def texts(key: str, _: Staff, session: SessionDep) -> list[ContentTextOut]:
    rows = (await session.scalars(select(ContentBlock).where(ContentBlock.key == key))).all()
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Content not found")
    return [ContentTextOut.model_validate(row, from_attributes=True) for row in rows]


@router.put("/{key}/{lang}", response_model=ContentTextOut)
async def save(key: str, lang: str, body: ContentIn, staff: Staff, session: SessionDep) -> ContentTextOut:
    """Only an existing text can be edited (new pages come with code); a missing language is added."""
    _lang(lang)
    rows = {
        r.lang: r for r in (await session.scalars(select(ContentBlock).where(ContentBlock.key == key))).all()
    }
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Content not found")
    row = rows.get(lang)
    # the seed's text is the pattern: a list emptied in an earlier edit must not open the door to anything
    seed = original_text(key, "es") or original_text(key, lang)
    model = seed["data"] if seed else (row or rows.get("es") or next(iter(rows.values()))).data
    if not same_shape(model, body.data):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "data_shape")
    if row is None:
        row = ContentBlock(key=key, lang=lang)
        session.add(row)
    row.title, row.body, row.data = body.title.strip(), body.body, body.data
    row.edited_at, row.edited_by_id = datetime.now(UTC), staff.id
    await session.commit()
    await session.refresh(row)
    return ContentTextOut.model_validate(row, from_attributes=True)


@router.post("/{key}/{lang}/original", status_code=status.HTTP_204_NO_CONTENT)
async def back_to_original(key: str, lang: str, _: Staff, session: SessionDep) -> None:
    """The seed's text again, right away. A language the team added (the seed has none) is removed,
    so the page falls back to Spanish as before."""
    row = await session.scalar(
        select(ContentBlock).where(ContentBlock.key == key, ContentBlock.lang == _lang(lang))
    )
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Content not found")
    original = original_text(key, lang)
    if original is None:
        await session.delete(row)
    else:
        row.title, row.body, row.data = original["title"], original["body"], original["data"]
        row.edited_at, row.edited_by_id = None, None
    await session.commit()
