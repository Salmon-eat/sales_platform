"""The send history: every letter the site sent, queued or gave up on. Admins only, as it shows
addresses; every read is journalled."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query

from app.api.deps import SessionDep, require_admin
from app.models.email import EMAIL_STATUSES
from app.services import email_history
from app.services.email_history import EmailPage

Status = Literal[EMAIL_STATUSES]  # type: ignore[valid-type]

router = APIRouter(prefix="/admin/emails", tags=["admin: emails"], dependencies=[Depends(require_admin)])


@router.get("", response_model=EmailPage)
async def history(
    session: SessionDep,
    q: Annotated[str | None, Query(max_length=100)] = None,
    kind: Annotated[str | None, Query(max_length=30)] = None,
    status: Status | None = None,
    page: Annotated[int, Query(ge=1, le=1000)] = 1,
) -> EmailPage:
    return await email_history.search(session, q=q, kind=kind, status=status, page=page)
