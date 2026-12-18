"""Newsletter campaigns from info@: written, previewed, tried on oneself, then sent to everybody who
said yes to news and offers in the campaign's language. Admins only: it writes to many people at once."""

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select

from app.api.deps import SessionDep, require_admin
from app.models import Campaign, User
from app.models.i18n import Lang
from app.services import campaigns, outbox
from app.services.campaigns import CampaignError
from app.services.letters import render

router = APIRouter(prefix="/admin/campaigns", tags=["admin: campaigns"])

Admin = Annotated[User, Depends(require_admin)]


class CampaignIn(BaseModel):
    lang: Lang
    subject: str = Field(min_length=1, max_length=300)
    title: str = Field(min_length=1, max_length=300)
    body: str = Field(min_length=1, max_length=5000)
    button_label: str | None = Field(default=None, max_length=100)
    button_url: str | None = Field(default=None, max_length=500)

    @field_validator("subject", "title", "body")
    @classmethod
    def _trimmed(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("empty")
        return value.strip()

    @field_validator("button_label", "button_url")
    @classmethod
    def _optional(cls, value: str | None) -> str | None:
        return (value or "").strip() or None

    @field_validator("button_url")
    @classmethod
    def _safe_url(cls, value: str | None) -> str | None:
        # a page of the site or an https address: never javascript:, mailto: or plain http
        if value and not (
            value.startswith("https://") or (value.startswith("/") and not value.startswith("//"))
        ):
            raise ValueError("url")
        return value


class CampaignOut(BaseModel):
    id: int
    # the draft's version: sending names the one the admin looked at
    updated_at: datetime
    lang: str
    subject: str
    title: str
    body: str
    button_label: str | None
    button_url: str | None
    status: str
    recipients: int
    created_at: datetime
    sent_at: datetime | None


class PreviewOut(BaseModel):
    subject: str
    html: str
    text: str
    # the draft's version this preview shows, with its language and how many it reaches now: the
    # send box shows these, and sending names this version, so what is confirmed is what goes
    version: datetime
    lang: str
    audience: int


class TestOut(BaseModel):
    sent_to: str


def _out(campaign: Campaign) -> CampaignOut:
    return CampaignOut.model_validate(campaign, from_attributes=True)


async def _campaign(session: SessionDep, campaign_id: int) -> Campaign:
    campaign = await session.get(Campaign, campaign_id)
    if campaign is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    return campaign


def _draft(campaign: Campaign) -> Campaign:
    if campaign.status != "draft":
        raise HTTPException(status.HTTP_409_CONFLICT, "not_draft")
    return campaign


@router.get("", response_model=list[CampaignOut])
async def listing(_: Admin, session: SessionDep) -> list[CampaignOut]:
    rows = await session.scalars(select(Campaign).order_by(Campaign.id.desc()).limit(200))
    return [_out(row) for row in rows]


@router.post("", response_model=CampaignOut, status_code=status.HTTP_201_CREATED)
async def create(body: CampaignIn, admin: Admin, session: SessionDep) -> CampaignOut:
    campaign = Campaign(**body.model_dump(), created_by=admin.id)
    session.add(campaign)
    await session.commit()
    await session.refresh(campaign)
    return _out(campaign)


@router.get("/{campaign_id}", response_model=CampaignOut)
async def card(campaign_id: int, _: Admin, session: SessionDep) -> CampaignOut:
    return _out(await _campaign(session, campaign_id))


@router.put("/{campaign_id}", response_model=CampaignOut)
async def update(campaign_id: int, body: CampaignIn, _: Admin, session: SessionDep) -> CampaignOut:
    campaign = _draft(await session.get(Campaign, campaign_id, with_for_update=True) or _missing())
    for name, value in body.model_dump().items():
        setattr(campaign, name, value)
    await session.commit()
    await session.refresh(campaign)
    return _out(campaign)


@router.delete("/{campaign_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove(campaign_id: int, _: Admin, session: SessionDep) -> None:
    """Only a draft: a sent campaign stays as the record of what went out."""
    campaign = _draft(await session.get(Campaign, campaign_id, with_for_update=True) or _missing())
    await session.delete(campaign)
    await session.commit()


@router.get("/{campaign_id}/preview", response_model=PreviewOut)
async def preview(campaign_id: int, admin: Admin, session: SessionDep) -> PreviewOut:
    """As the admin would get it, leave link included."""
    campaign = await _campaign(session, campaign_id)
    letter = render(campaigns.letter(campaign, admin))
    return PreviewOut(
        subject=letter.subject,
        html=letter.html,
        text=letter.text,
        version=campaign.updated_at,
        lang=campaign.lang,
        audience=await campaigns.audience_size(session, campaign.lang),
    )


@router.post("/{campaign_id}/test", response_model=TestOut)
async def send_test(campaign_id: int, admin: Admin, session: SessionDep) -> TestOut:
    """Only to the admin's own address."""
    if not admin.email:
        raise HTTPException(status.HTTP_409_CONFLICT, "no_email")
    campaign = await _campaign(session, campaign_id)
    sent = await outbox.record(session, campaigns.letter(campaign, admin), admin.email, user_id=admin.id)
    await session.commit()
    if not sent:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "mail_failed")
    return TestOut(sent_to=admin.email)


class SendIn(BaseModel):
    # updated_at of the draft as previewed
    version: datetime


@router.post("/{campaign_id}/send", response_model=CampaignOut)
async def send(campaign_id: int, body: SendIn, _: Admin, session: SessionDep) -> CampaignOut:
    try:
        campaign = await campaigns.send(session, campaign_id, body.version)
    except CampaignError as error:
        code = str(error)
        raise HTTPException(
            status.HTTP_404_NOT_FOUND if code == "not_found" else status.HTTP_409_CONFLICT, code
        ) from error
    await session.commit()
    await session.refresh(campaign)
    return _out(campaign)


def _missing() -> Campaign:
    raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
