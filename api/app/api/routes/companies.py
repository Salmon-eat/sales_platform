"""The public directory of firms and one firm's page."""

from typing import Annotated, Any

from fastapi import APIRouter, Query

from app.api.deps import RedisDep, SessionDep
from app.core.pro_directions import DIRECTIONS
from app.schemas.common import Lang
from app.schemas.company import CompanyContactOut
from app.services import companies

router = APIRouter(prefix="/companies", tags=["companies"])


@router.get("")
async def catalogue(
    session: SessionDep,
    redis: RedisDep,
    lang: Lang = "es",
    q: Annotated[str | None, Query(max_length=100)] = None,
    category_id: int | None = None,
    city: Annotated[str | None, Query(max_length=120, pattern=r"^[a-z0-9-]+$")] = None,
    section: Annotated[str | None, Query(max_length=50, pattern=r"^[a-z0-9-]+$")] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=50)] = 20,
) -> dict[str, Any]:
    return await companies.catalogue(
        session, lang, q, category_id, city, page, per_page, redis=redis, section_key=section
    )


@router.get("/directions")
async def directions() -> dict[str, list[str]]:
    """The directions a firm may choose and the needs of each, in order: the company form offers exactly
    what the API accepts (declared before /{slug}, which would take the word for a firm's slug)."""
    return {direction: list(needs) for direction, needs in DIRECTIONS.items()}


@router.get("/{slug}")
async def company(slug: str, session: SessionDep, lang: Lang = "es") -> dict[str, Any]:
    firm = await companies.by_slug(session, slug)
    return {
        **(await companies.detail(session, firm, lang)).model_dump(),
        "reviews": await _reviews(session, firm.owner_id),
        "listings": await companies.company_listings(session, firm, lang),
    }


async def _reviews(session: SessionDep, owner_id: int) -> list[dict]:
    from app.services import reviews

    return await reviews.about(session, owner_id)


@router.get("/{slug}/contact", response_model=CompanyContactOut)
async def contact(slug: str, session: SessionDep) -> CompanyContactOut:
    """Returned only when the visitor presses the button, like a seller's phone; never in the page itself."""
    firm = await companies.by_slug(session, slug)
    return CompanyContactOut(phone=firm.phone, whatsapp=firm.whatsapp, email=firm.email)
