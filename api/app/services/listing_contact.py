"""What a visitor can do on a listing's page to reach whoever is behind it.

One rule for the page, the contact endpoint and the chat, so the page never offers a button the API then
refuses:
- "apply": a vacancy the agency handles. The application goes to the agency's managers, who work with
  the employer; the employer's own contacts stay private.
- "contact": everything else. A thing, a service, or a vacancy a visitor posted themselves (an
  application form would reach the agency, never the person who posted it).

Beside the contacts, an ad may take a request (owner, 2026-12-14): a viewing or a quote, sent to its
author in the chat, or to the managers when an agency posted it without an author account.
"""

from app.core.sections import is_jobs_section
from app.models import Category, Listing, Section, User
from app.schemas.pages import Action, RequestAction, Way

CONTACT_FIELDS: tuple[Way, ...] = ("phone", "whatsapp", "email")
# an ad that is sold, expired or taken down hands out no contacts any more
CONTACT_STATUSES = ("active", "paused")


def listing_action(listing: Listing, section_key: str) -> Action:
    return "apply" if is_jobs_section(section_key) and listing.owner_id is None else "contact"


def can_chat(owner: User | None) -> bool:
    """A chat needs an account on the other side that still exists."""
    return owner is not None and owner.is_active and owner.deleted_at is None


def gives_contacts(listing: Listing, section_key: str, owner: User | None) -> bool:
    """Whether the ad hands out any contacts at all. An ad whose owner was blocked or closed the account
    gives none: the person behind it is gone, and their number must not outlive the account."""
    if listing.status not in CONTACT_STATUSES or listing_action(listing, section_key) != "contact":
        return False
    return listing.owner_id is None or can_chat(owner)


def contact_ways(listing: Listing, section_key: str, owner: User | None) -> list[Way]:
    """The ways the ad actually offers, without the values: the page shows only buttons that work, and
    the number itself is handed over only when somebody asks for it.

    An ad the team posted without contacts of its own is answered by the team: "agency" sends the visitor
    to the site's contact page. An ad whose owner left no contacts and closed the account offers nothing,
    and the page says so instead of showing a button that leads nowhere."""
    if not gives_contacts(listing, section_key, owner):
        return []
    given = listing.contact or {}
    ways: list[Way] = [field for field in CONTACT_FIELDS if given.get(field)]
    if can_chat(owner):
        ways.append("chat")
    if not ways and listing.owner_id is None:
        ways.append("agency")
    return ways


def request_kind(section: Section, chain: list[Category]) -> str | None:
    """Viewing, quote or none for an ad of this kind: the most exact category that says it, else the
    section (a spare part is not viewed though motor's ads are)."""
    for category in reversed(chain):
        if category.request_kind_override is not None:
            return None if category.request_kind_override == "none" else category.request_kind_override
    return section.request_kind


def request_action(listing: Listing, kind: str | None, owner: User | None) -> RequestAction | None:
    """Where the ad's request goes: its author in the chat, or the managers for an ad the team posted
    (no author account, whatever its source: agency, partner, employer), since there is no one to chat
    with. An ad whose author is gone (blocked, closed account) takes none: the team does not stand in
    for them."""
    if kind is None or listing.status != "active":
        return None
    if can_chat(owner):
        return RequestAction(kind=kind, route="direct")
    if listing.owner_id is None:
        return RequestAction(kind=kind, route="agency")
    return None
