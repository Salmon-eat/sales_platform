"""Synonyms learned from searches, and the candidates too weak to apply automatically.

The nightly job applies a synonym by itself only when many separate visits point at the same category.
Everything weaker lands here, because a wrong synonym attaches to every ad in the category and
is worse than a missing one.
"""

from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from app.api.deps import AdminLang, RedisDep, SessionDep, require_staff
from app.models import Category, Section, SynonymProposal, User
from app.models.i18n import tr
from app.models.search import SOURCE_OFFLINE, SOURCE_SEARCH
from app.services import synonyms, wikidata
from app.services.cache import bump_cache_version

router = APIRouter(prefix="/admin/search-words", tags=["admin: search words"])

Staff = Annotated[User, Depends(require_staff)]


class DecideIn(BaseModel):
    action: Literal["add", "ignore"]
    # the admin can pick a different category than the suggested one
    category_id: int | None = None
    # the same thing in the other languages, as a Wikidata lookup returned it
    words: dict[str, list[str]] | None = None


# one admin page of proposals; a batch decision never takes more than that
PAGE = 200


class DecideManyIn(BaseModel):
    action: Literal["add", "ignore"]
    # each to the category it names; rows already decided are left as they are
    ids: list[int] = Field(min_length=1, max_length=PAGE)


@router.get("/proposals")
async def proposals(
    session: SessionDep,
    user: Staff,
    lang: AdminLang,
    status: Annotated[Literal["new", "added", "ignored"], Query()] = "new",
    source: Annotated[Literal["search", "offline"] | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=PAGE)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> dict[str, Any]:
    where = [SynonymProposal.status == status]
    if source is not None:
        where.append(SynonymProposal.source == source)
    stmt = (
        select(SynonymProposal, Category, Section)
        .outerjoin(Category, Category.id == SynonymProposal.category_id)
        .outerjoin(Section, Section.id == Category.section_id)
        .where(*where)
    )
    # visitors' words: the best evidence first; a batch: grouped by category, as it was written
    order = (
        (Section.sort, Category.sort, Category.id, SynonymProposal.lang, SynonymProposal.id)
        if source == SOURCE_OFFLINE
        else (SynonymProposal.opened.desc(), SynonymProposal.searches.desc(), SynonymProposal.id)
    )
    rows = (await session.execute(stmt.order_by(*order).limit(limit).offset(offset))).all()
    total = await session.scalar(select(func.count()).select_from(SynonymProposal).where(*where))
    items = [
        {
            "id": p.id,
            "word": p.word,
            "lang": p.lang,
            "searches": p.searches,
            "opened": p.opened,
            "status": p.status,
            "source": p.source,
            "batch": p.batch,
            "category_id": p.category_id,
            "category": tr(c.name, lang) if c else None,
            "section": tr(s.name, lang) if s else None,
        }
        for p, c, s in rows
    ]
    return {"items": items, "total": total or 0}


@router.get("/count")
async def count(session: SessionDep, user: Staff) -> dict[str, int]:
    rows = await session.execute(
        select(SynonymProposal.source, func.count())
        .where(SynonymProposal.status == "new")
        .group_by(SynonymProposal.source)
    )
    by_source = dict(rows.all())
    return {
        "waiting": sum(by_source.values()),
        SOURCE_SEARCH: by_source.get(SOURCE_SEARCH, 0),
        SOURCE_OFFLINE: by_source.get(SOURCE_OFFLINE, 0),
    }


@router.post("/decide")
async def decide_many(
    body: DecideManyIn, session: SessionDep, redis: RedisDep, user: Staff
) -> dict[str, int]:
    decided = await synonyms.decide_many(session, body.ids, accept=body.action == "add", user_id=user.id)
    if decided and body.action == "add":
        # the ads of those categories now match the new words
        await bump_cache_version(redis, taxonomy=True)
    return {"decided": decided}


@router.post("/proposals/{proposal_id}", status_code=204)
async def decide(proposal_id: int, body: DecideIn, session: SessionDep, redis: RedisDep, user: Staff) -> None:
    await synonyms.decide(
        session,
        proposal_id,
        accept=body.action == "add",
        category_id=body.category_id,
        user_id=user.id,
        words=body.words,
    )
    # the ads of that category now match the new word
    await bump_cache_version(redis, taxonomy=True)


@router.get("/lookup")
async def lookup(
    session: SessionDep,
    redis: RedisDep,
    user: Staff,
    proposal_id: Annotated[int, Query()],
) -> dict[str, Any]:
    """What this word means, in all four languages, so one approval adds it in all of them."""
    proposal = await session.get(SynonymProposal, proposal_id)
    if proposal is None:
        return {"found": None}
    found = await wikidata.look_up(redis, proposal.word, proposal.lang)
    return {"found": found.model_dump() if found else None}


@router.post("/collect")
async def collect_now(session: SessionDep, redis: RedisDep, user: Staff) -> dict[str, int]:
    """Run the nightly job manually (for testing)."""
    written, applied = await synonyms.collect(session)
    await bump_cache_version(redis, taxonomy=True)
    return {"proposals": written, "applied": applied}
