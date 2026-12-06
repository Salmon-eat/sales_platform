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
from app.services.listing_contact import can_chat, gives_contacts

router = APIRouter(prefix="/contact", tags=["contacts"])

@router.get("/{listing_id}", response_model=ContactOut)
async def contact(listing_id: int, session: SessionDep) -> ContactOut:
    listing = await session.scalar(select(Listing).where(Listing.id == listing_id))
    if listing is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    section = await session.get(Section, listing.section_id)
    owner = await session.get(User, listing.owner_id) if listing.owner_id else None
    if section is None or not gives_contacts(listing, section.key, owner):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")

    given = listing.contact or {}
    return ContactOut(
        name=given.get("name") or (owner.name if owner else None),
        phone=given.get("phone"),
        whatsapp=given.get("whatsapp"),
        email=given.get("email"),
        can_chat=can_chat(owner),
    )
