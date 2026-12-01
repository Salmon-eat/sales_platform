from datetime import UTC, datetime

from app.models import Listing, User
from app.services.listing_contact import contact_ways, listing_action

PHONE = {"phone": "+34600111001"}


def _owner(active: bool = True, deleted: bool = False) -> User:
    return User(id=7, is_active=active, deleted_at=datetime.now(UTC) if deleted else None)


def test_a_vacancy_the_agency_handles_gets_the_form_and_no_contacts() -> None:
    for source in ("agency", "partner", "employer"):
        listing = Listing(owner_id=None, source=source, status="active", contact=PHONE)
        assert listing_action(listing, "empleo") == "apply"
        # the employer's own number stays with the agency
        assert contact_ways(listing, "empleo", None) == []


def test_a_vacancy_a_visitor_posted_is_answered_by_its_author() -> None:
    listing = Listing(owner_id=7, source="private", status="active", contact=PHONE)
    assert listing_action(listing, "empleo") == "contact"
    assert contact_ways(listing, "empleo", _owner()) == ["phone", "chat"]


def test_things_and_services_get_contacts_whoever_posted_them() -> None:
    team = Listing(owner_id=None, source="employer", status="active", contact={**PHONE, "email": "a@b.es"})
    assert listing_action(team, "motor") == "contact"
    assert contact_ways(team, "motor", None) == ["phone", "email"]
    person = Listing(owner_id=7, source="private", status="active", contact={})
    assert contact_ways(person, "articulos", _owner()) == ["chat"]


def test_a_team_ad_without_contacts_points_to_the_team() -> None:
    listing = Listing(owner_id=None, source="employer", status="active", contact={"_demo_ad": True})
    assert contact_ways(listing, "inmobiliaria", None) == ["agency"]


def test_a_closed_ad_hands_out_no_contacts() -> None:
    for status in ("closed", "expired", "draft", "pending", "rejected"):
        listing = Listing(owner_id=7, source="private", status=status, contact=PHONE)
        assert contact_ways(listing, "motor", _owner()) == []


def test_a_gone_owner_without_contacts_offers_nothing() -> None:
    listing = Listing(owner_id=7, source="private", status="active", contact={})
    assert contact_ways(listing, "articulos", _owner(deleted=True)) == []
    assert contact_ways(listing, "articulos", _owner(active=False)) == []
