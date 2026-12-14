"""What a visitor sends to ask an ad's author for a viewing or a quote, and the steps that follow."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.models.chat import MAX_MESSAGE
from app.models.contact_request import MAX_DESCRIPTION, MAX_LOCATION, MAX_REQUEST_PHOTOS
from app.schemas.common import Lang, base64_file, normalize_phone

RequestKind = Literal["viewing", "quote"]
RequestStatus = Literal[
    "proposed", "countered", "confirmed", "submitted", "answered", "declined", "withdrawn", "expired"
]
RequestStep = Literal["confirm", "counter", "decline", "answer", "withdraw"]

# a phone photo of the work; app.services.photos checks it is a real picture and re-encodes it
PHOTO_MAX_BYTES = 4 * 1024 * 1024


def _stripped(value: str | None) -> str | None:
    cleaned = " ".join((value or "").split())
    return cleaned or None


class RequestPhotoIn(BaseModel):
    data: bytes = Field(description="the picture, base64")

    @field_validator("data", mode="before")
    @classmethod
    def _decode(cls, value: object) -> bytes:
        return base64_file(value, PHOTO_MAX_BYTES)


class RequestIn(BaseModel):
    """A viewing proposes a moment (an ISO time with its offset, chosen in Spain's time); a quote describes
    the work and where it is, and may show it in a few photos (base64, as a CV is sent)."""

    kind: RequestKind
    proposed_at: datetime | None = None
    description: str | None = Field(None, max_length=MAX_DESCRIPTION)
    location: str | None = Field(None, max_length=MAX_LOCATION)
    photos: list[RequestPhotoIn] = Field(default_factory=list, max_length=MAX_REQUEST_PHOTOS)

    @field_validator("location")
    @classmethod
    def _one_line(cls, value: str | None) -> str | None:
        return _stripped(value)

    @field_validator("description")
    @classmethod
    def _trim(cls, value: str | None) -> str | None:
        return (value or "").strip() or None

    @model_validator(mode="after")
    def _fields_of_the_kind(self) -> "RequestIn":
        if self.kind == "viewing":
            if self.proposed_at is None:
                raise ValueError("proposed_at_required")
            if self.proposed_at.tzinfo is None:
                raise ValueError("proposed_at_needs_offset")
            if self.photos:
                raise ValueError("photos_only_for_quote")
            self.description = self.location = None
        else:
            if not self.description:
                raise ValueError("description_required")
            if not self.location:
                raise ValueError("location_required")
            self.proposed_at = None
        return self


class AgencyRequestIn(RequestIn):
    """The same request about an ad the team posted: it reaches the managers, so it carries the person's
    name, phone and consent the way an application does."""

    name: str = Field(min_length=2, max_length=200)
    phone: str = Field(max_length=30)
    lang: Lang
    consent: bool
    website: str | None = Field(None, max_length=200, description="honeypot, bots fill it")
    captcha: str | None = Field(None, max_length=2048, description="Cloudflare Turnstile token")

    @field_validator("name")
    @classmethod
    def _name(cls, value: str) -> str:
        return value.strip()

    @field_validator("phone")
    @classmethod
    def _phone(cls, value: str) -> str:
        return normalize_phone(value.strip())

    @field_validator("consent")
    @classmethod
    def _consent(cls, value: bool) -> bool:
        if not value:
            raise ValueError("consent is required")
        return value


class RequestActionIn(BaseModel):
    action: RequestStep
    # the version the person saw: a step taken on a stale screen is refused, never applied over another
    expected_version: int = Field(ge=1)
    proposed_at: datetime | None = Field(None, description="the other time, for counter")
    text: str | None = Field(None, max_length=MAX_MESSAGE, description="the answer, for a quote")

    @field_validator("text")
    @classmethod
    def _trim(cls, value: str | None) -> str | None:
        return (value or "").strip() or None


class RequestPhotoOut(BaseModel):
    id: int
    width: int
    height: int


class ManagersRequestOut(BaseModel):
    """What was asked: the managers see it on the application card; the chat adds status and steps."""

    id: int
    kind: RequestKind
    proposed_at: datetime | None
    description: str | None
    location: str | None
    photos: list[RequestPhotoOut] = Field(default_factory=list)


class RequestOut(ManagersRequestOut):
    """A request as one side of the chat sees it, with the steps this person may take now."""

    status: RequestStatus
    version: int
    actions: list[RequestStep] = Field(default_factory=list, description="what I may do now")


class RequestEventOut(BaseModel):
    """A step of a request, as a line in the chat."""

    request_id: int
    action: Literal["create", "confirm", "counter", "decline", "answer", "withdraw"]
    proposed_at: datetime | None = None


class AgencyRequestCreated(BaseModel):
    application_id: int
    request_id: int
