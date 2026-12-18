"""Requests to the Citobazar team: what a visitor sends from a direction's form, what the team sees and
changes in the admin, and which directions take requests."""

from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.schemas.application import Messenger
from app.schemas.common import Lang, normalize_phone

DirectionKey = Literal["drivers", "staff", "realty", "motor", "legal", "services"]
RequestStatus = Literal[
    "new",
    "in_review",
    "needs_info",
    "contacted",
    "in_progress",
    "proposal_sent",
    "accepted",
    "done",
    "cancelled",
    "rejected",
]


class ServiceRequestIn(BaseModel):
    """A direction's form (app.core.request_directions); the staff direction has its own
    (EmployerRequestIn)."""

    direction: DirectionKey
    company: str | None = Field(None, max_length=200)
    contact_name: str = Field(min_length=2, max_length=200)
    phone: str = Field(min_length=6, max_length=30)
    email: EmailStr | None = None
    messenger: Messenger = "phone"
    province_id: int | None = None
    answers: dict[str, Any] = Field(default_factory=dict, max_length=20)
    text: str = Field("", max_length=3000, description="the comment: what the person needs, in their words")
    lang: Lang
    consent: bool
    website: str | None = Field(
        None, max_length=200, description="honeypot: hidden from people, bots fill it"
    )
    captcha: str | None = Field(None, max_length=2048, description="Cloudflare Turnstile token")

    @field_validator("phone")
    @classmethod
    def _phone(cls, value: str) -> str:
        return normalize_phone(value)

    @field_validator("consent")
    @classmethod
    def _consent(cls, value: bool) -> bool:
        if not value:
            raise ValueError("consent is required")
        return value

    @field_validator("company", "text")
    @classmethod
    def _strip(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None


class FormFieldOut(BaseModel):
    key: str
    type: Literal["text", "number", "choice", "date", "url"]
    required: bool
    options: list[str]
    min: int | None
    max: int


class DirectionOut(BaseModel):
    """A direction that takes requests now, and its form as the site draws it."""

    key: DirectionKey
    page: str
    company: Literal["required", "optional", "none"]
    shortcuts: list[str]
    fields: list[FormFieldOut]


class AdminDirection(BaseModel):
    key: DirectionKey
    page: str
    is_enabled: bool


class AdminDirectionUpdate(BaseModel):
    is_enabled: bool


class StaffMember(BaseModel):
    id: int
    name: str | None
    email: str | None


class AdminServiceRequest(BaseModel):
    id: int
    direction: DirectionKey
    company: str | None
    contact_name: str
    phone: str
    email: str | None
    messenger: Messenger
    province: str | None
    answers: dict[str, Any]
    # a company's request for staff (the PRO page's form)
    category_id: int | None
    profession: str | None
    headcount: int | None
    salary_amount: int | None
    salary_period: str | None
    contract: str | None
    start_on: date | None
    requirements: str
    text: str
    lang: str
    status: RequestStatus
    assignee: StaffMember | None
    next_action_on: date | None
    staff_note: str | None
    agreed_amount: int | None
    outcome: str | None
    consent_at: datetime
    consent_version: str
    created_at: datetime
    updated_at: datetime
    due: bool = Field(False, description="still open and the next step is due today or earlier")
    notice_failed: bool = Field(
        False, description="the team has not been told by email yet, and should have been"
    )


class AdminServiceRequestUpdate(BaseModel):
    """Only the fields sent are changed; null clears the assignee, the date, the note, the sum or the
    outcome."""

    status: RequestStatus | None = None
    assignee_id: int | None = None
    next_action_on: date | None = None
    staff_note: str | None = Field(None, max_length=5000)
    agreed_amount: int | None = Field(None, ge=0, le=10_000_000, description="euros")
    outcome: str | None = Field(None, max_length=5000)
