"""Employers' requests for staff in the admin: the list, one request, and the team's changes to it."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.api.deps import SessionDep, require_staff
from app.models import User
from app.schemas.common import Page
from app.schemas.employer_request import (
    AdminEmployerRequest,
    AdminEmployerRequestUpdate,
    RequestStatus,
    StaffMember,
)
from app.services import employer_requests

router = APIRouter(prefix="/admin/employer-requests", tags=["admin: employer requests"])

Staff = Annotated[User, Depends(require_staff)]


@router.get("", response_model=Page[AdminEmployerRequest])
async def requests(
    session: SessionDep,
    user: Staff,
    status_: Annotated[RequestStatus | None, Query(alias="status")] = None,
    due: Annotated[bool, Query(description="open, with the next step due today or earlier")] = False,
    mine: Annotated[bool, Query(description="only the requests given to me")] = False,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=100)] = 50,
) -> Page[AdminEmployerRequest]:
    return await employer_requests.list_requests(
        session,
        status_=status_,
        due=due,
        assignee_id=user.id if mine else None,
        page=page,
        per_page=per_page,
    )


@router.get("/staff", response_model=list[StaffMember])
async def staff(session: SessionDep, user: Staff) -> list[StaffMember]:
    """Who a request can be given to."""
    return await employer_requests.staff_members(session)


@router.get("/{request_id}", response_model=AdminEmployerRequest)
async def request_detail(request_id: int, session: SessionDep, user: Staff) -> AdminEmployerRequest:
    return await employer_requests.get_request(session, request_id)


@router.patch("/{request_id}", response_model=AdminEmployerRequest)
async def update_request(
    request_id: int, body: AdminEmployerRequestUpdate, session: SessionDep, user: Staff
) -> AdminEmployerRequest:
    return await employer_requests.update_request(session, request_id, body)
