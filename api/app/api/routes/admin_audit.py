"""The staff action journal, for admins only: managers do not read who did what."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.api.deps import SessionDep, require_admin
from app.schemas.audit import AuditEntryOut
from app.schemas.common import Page
from app.services import audit

router = APIRouter(prefix="/admin/audit", tags=["admin: audit"], dependencies=[Depends(require_admin)])


@router.get("", response_model=Page[AuditEntryOut])
async def journal(
    session: SessionDep,
    actor_id: int | None = None,
    area: Annotated[str | None, Query(max_length=40)] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=100)] = 50,
) -> Page[AuditEntryOut]:
    return await audit.entries(session, actor_id=actor_id, area=area, page=page, per_page=per_page)
