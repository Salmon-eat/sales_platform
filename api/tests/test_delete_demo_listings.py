"""The seeded vacancies can be cleared before launch without touching anything real (CORE-150)."""

from sqlalchemy import select

from app.importers import listings_demo
from app.models import Conversation, Listing, UserRole


def test_the_seed_is_recognised_by_its_own_titles():
    seeded = listings_demo._seeded()
    # every vacancy in every language it was written in
    assert len(seeded) >= 40
    assert ("albanil", "Albañil para obra residencial") in seeded


async def test_only_unanswered_team_vacancies_with_a_seed_title_go(db, login, make, monkeypatch):
    admin = await login.user(UserRole.ADMIN)
    person = await login.user()
    # the seed posts through save_listing, as the admin form does: an author, no owning account
    plain = await make.listing(None, created_by=admin.id)
    applied = await make.listing(None, created_by=admin.id)
    chatted = await make.listing(None, created_by=admin.id)
    someone_elses = await make.listing(person)  # same title, but a real person posted it
    category = await make.category()
    monkeypatch.setattr(listings_demo, "_seeded", lambda: {(category.slug["es"], "Test ad")})
    await make.application(applied)
    db.add(Conversation(listing_id=chatted.id, buyer_id=person.id, seller_id=admin.id))
    await db.flush()

    counted = await listings_demo.delete_demo_listings(db, apply=False)
    assert (counted.found, counted.kept, counted.deleted) == (3, 2, 0)
    assert await db.get(Listing, plain.id) is not None

    done = await listings_demo.delete_demo_listings(db, apply=True)
    assert done.deleted == 1
    db.expunge_all()
    left = set(await db.scalars(select(Listing.id)))
    assert plain.id not in left
    assert {applied.id, chatted.id, someone_elses.id} <= left
