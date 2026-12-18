"""Newsletter campaigns (models.campaign): written in the admin, sent from info@ to everybody who said
yes to news and offers and reads the site in the campaign's language.

Sending only queues the letters (services.outbox), each with the campaign's text and the reader's own
leave links frozen in it; the worker sends them and checks the consent again at that moment, so a
person who leaves in between gets nothing.
"""

from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import ColumnElement, false, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Campaign, User
from app.models.email import BULK_KIND
from app.models.i18n import LANGS
from app.services import marketing, outbox
from app.services.event_letters import campaign as campaign_letter
from app.services.letters import Letter
from app.services.outbox import Queued


class CampaignError(Exception):
    """A step the campaign's state does not allow, with a code for the admin ("not_draft", ...)."""


def _reads_in(lang: str) -> ColumnElement[bool]:
    """People whose letters come in this language: their own, or Spanish when theirs is not one of ours
    (notify.language_of)."""
    if lang not in LANGS:
        return false()
    if lang == "es":
        return or_(User.lang == "es", User.lang.not_in(LANGS))
    return User.lang == lang


def _audience(lang: str):
    return select(User).where(
        User.marketing == "on",
        User.is_active,
        User.email.is_not(None),
        User.deleted_at.is_(None),
        _reads_in(lang),
    )


async def audience_size(session: AsyncSession, lang: str) -> int:
    """How many people a campaign in this language would reach now."""
    return await session.scalar(select(func.count()).select_from(_audience(lang).subquery())) or 0


def payload(campaign: Campaign, user: User | None) -> dict[str, Any]:
    """What one letter of the campaign is built from; without a user (a preview) it has no leave links."""
    data: dict[str, Any] = {
        "subject": campaign.subject,
        "title": campaign.title,
        "body": campaign.body,
        "button_label": campaign.button_label,
        "button_url": campaign.button_url,
    }
    if user is not None:
        links = marketing.leave_links(user)
        data |= {"leave_page": links.page, "leave_one_click": links.one_click}
    return data


def letter(campaign: Campaign, user: User | None = None) -> Letter:
    return campaign_letter(campaign.lang, payload(campaign, user))


async def send(session: AsyncSession, campaign_id: int, seen: datetime) -> Campaign:
    """Queue one letter per person and close the campaign for changes. The row is locked, so two
    clicks on "send" queue it once; each letter's ref keeps a person from getting it twice anyway.
    `seen`: the version (updated_at) the admin previewed; if somebody changed the draft since, nothing
    goes, so what is sent is always what was looked at."""
    campaign = await session.get(Campaign, campaign_id, with_for_update=True)
    if campaign is None:
        raise CampaignError("not_found")
    if campaign.status != "draft":
        raise CampaignError("not_draft")
    if campaign.updated_at != seen:
        raise CampaignError("changed")
    people: Sequence[User] = (await session.scalars(_audience(campaign.lang).order_by(User.id))).all()
    await outbox.queue_many(
        session,
        [
            Queued(BULK_KIND, user, payload(campaign, user), ref=f"campaign:{campaign.id}:{user.id}")
            for user in people
        ],
    )
    campaign.status, campaign.recipients, campaign.sent_at = "sent", len(people), datetime.now(UTC)
    return campaign
