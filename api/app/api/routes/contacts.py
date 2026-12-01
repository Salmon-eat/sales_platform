"""The seller's contacts, handed over one ad at a time.

The phone is never part of the ad page itself: a crawler collects nothing. It is
asked for here, when a person presses "show the contacts", and only for ads whose action is "contact"
(app.services.listing_contact); vacancies the agency handles are answered through the application form.
"""

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.api.deps import SessionDep
from app.models import Listing, Section, User
from app.schemas.chat import ContactOut
from app.services.listing_contact import can_chat, listing_action

router = APIRouter(prefix="/contact", tags=["contacts"])

SHOWN_STATUSES = ("active", "paused")


@router.get("/{listing_id}", response_model=ContactOut)
async def contact(listing_id: int, session: SessionDep) -> ContactOut:
    listing = await session.scalar(select(Listing).where(Listing.id == listing_id))
    if listing is None or listing.status not in SHOWN_STATUSES:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    section = await session.get(Section, listing.section_id)
    if section is None or listing_action(listing, section.key) != "contact":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")

    given = listing.contact or {}
    owner = await session.get(User, listing.owner_id) if listing.owner_id else None
    return ContactOut(
        name=given.get("name") or (owner.name if owner else None),
        phone=given.get("phone"),
        whatsapp=given.get("whatsapp"),
        telegram=given.get("telegram"),
        email=given.get("email"),
        can_chat=can_chat(owner),
    )
