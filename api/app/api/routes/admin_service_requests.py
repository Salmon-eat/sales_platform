"""Requests to the Citobazar team in the admin: the queue, one request, the team's changes to it, and which
directions take requests."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.api.deps import AdminLang, SessionDep, require_admin, require_staff
from app.models import User
from app.schemas.common import Page
from app.schemas.service_request import (
    AdminDirection,
    AdminDirectionUpdate,
    AdminServiceRequest,
    AdminServiceRequestUpdate,
    DirectionKey,
    RequestStatus,
    StaffMember,
)
from app.services import service_requests
from app.services.service_requests import QueueFilter

router = APIRouter(prefix="/admin/requests", tags=["admin: requests"])
directions_router = APIRouter(prefix="/admin/request-directions", tags=["admin: requests"])

Staff = Annotated[User, Depends(require_staff)]
Admin = Annotated[User, Depends(require_admin)]


@router.get("", response_model=Page[AdminServiceRequest])
async def requests(
    session: SessionDep,
    user: Staff,
    lang: AdminLang,
    direction: DirectionKey | None = None,
    status_: Annotated[RequestStatus | None, Query(alias="status")] = None,
    due: Annotated[bool, Query(description="open, with the next step due today or earlier")] = False,
    mine: Annotated[bool, Query(description="only the requests given to me")] = False,
    assignee_id: Annotated[int | None, Query(description="only the requests given to this member")] = None,
    category_id: Annotated[int | None, Query(description="only requests for this profession")] = None,
    province_id: int | None = None,
    need: Annotated[str | None, Query(max_length=20, description="the direction's kind of request")] = None,
    created_from: date | None = None,
    created_to: date | None = None,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=100)] = 50,
) -> Page[AdminServiceRequest]:
    filters = QueueFilter(
        direction=direction,
        status=status_,
        due=due,
        assignee_id=user.id if mine else assignee_id,
        category_id=category_id,
        province_id=province_id,
        need=need,
        created_from=created_from,
        created_to=created_to,
    )
    return await service_requests.list_requests(session, filters, lang=lang, page=page, per_page=per_page)


@router.get("/staff", response_model=list[StaffMember])
async def staff(session: SessionDep, user: Staff) -> list[StaffMember]:
    """Who a request can be given to."""
    return await service_requests.staff_members(session)


@router.get("/{request_id}", response_model=AdminServiceRequest)
async def request_detail(
    request_id: int, session: SessionDep, user: Staff, lang: AdminLang
) -> AdminServiceRequest:
    return await service_requests.get_request(session, request_id, lang)


@router.get("/{request_id}/history")
async def request_history(request_id: int, session: SessionDep, user: Staff) -> list[dict]:
    """Who changed what and when; the note and the outcome show as changed, never their words."""
    return await service_requests.history(session, request_id)


@router.patch("/{request_id}", response_model=AdminServiceRequest)
async def update_request(
    request_id: int, body: AdminServiceRequestUpdate, session: SessionDep, user: Staff, lang: AdminLang
) -> AdminServiceRequest:
    return await service_requests.update_request(session, request_id, body, lang, user)


@directions_router.get("", response_model=list[AdminDirection])
async def directions(session: SessionDep, user: Staff) -> list[AdminDirection]:
    return await service_requests.admin_directions(session)


@directions_router.patch("/{key}", response_model=list[AdminDirection])
async def switch_direction(
    key: DirectionKey, body: AdminDirectionUpdate, session: SessionDep, user: Admin
) -> list[AdminDirection]:
    """Only an admin opens or closes a direction: its block and form go live on the site at once."""
    return await service_requests.switch_direction(session, key, body.is_enabled)
