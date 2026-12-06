"""The seeded vacancies can be cleared before launch without touching anything real (CORE-150)."""

from sqlalchemy import select

from app.importers import listings_demo
from app.models import Conversation, Listing, UserRole


def test_the_seed_is_recognised_by_its_own_titles():
    seeded = listings_demo._seeded()
    # every vacancy in every language it was written in
    assert len(seeded) >= 40
    assert ("albanil", "Albañil para obra residencial") in seeded


async def test_marked_vacancies_go_unless_someone_answered(db, login, make):
    admin = await login.user(UserRole.ADMIN)
    person = await login.user()
    mark = {"phone": "+34600000000", **listings_demo.MARK}
    plain = await make.listing(None, created_by=admin.id, contact=mark)
    applied = await make.listing(None, created_by=admin.id, contact=mark)
    chatted = await make.listing(None, created_by=admin.id, contact=mark)
    real = await make.listing(person)
    await make.application(applied)
    db.add(Conversation(listing_id=chatted.id, buyer_id=person.id, seller_id=admin.id))
    await db.flush()

    counted = await listings_demo.delete_demo_listings(db, apply=False)
    assert (counted.marked, counted.kept, counted.deleted) == (3, 2, 0)
    assert await db.get(Listing, plain.id) is not None

    done = await listings_demo.delete_demo_listings(db, apply=True)
    assert done.deleted == 1
    db.expunge_all()
    left = set(await db.scalars(select(Listing.id)))
    assert plain.id not in left
    assert {applied.id, chatted.id, real.id} <= left


async def test_an_unmarked_look_alike_goes_only_when_its_id_is_named(db, login, make, monkeypatch):
    admin = await login.user(UserRole.ADMIN)
    # a team post with a seed title: maybe the old demo, maybe a real vacancy; a person decides
    old_demo = await make.listing(None, created_by=admin.id)
    category = await make.category()
    monkeypatch.setattr(listings_demo, "_seeded", lambda: {(category.slug["es"], "Test ad")})

    unconfirmed = await listings_demo.delete_demo_listings(db, apply=True)
    assert (unconfirmed.deleted, unconfirmed.unmarked) == (0, [old_demo.id])

    # an id that is not a look-alike is ignored, whatever was typed
    other = await make.listing(await login.user())
    confirmed = await listings_demo.delete_demo_listings(
        db, apply=True, confirmed=frozenset({old_demo.id, other.id})
    )
    assert (confirmed.deleted, confirmed.unmarked) == (1, [])
    db.expunge_all()
    assert await db.get(Listing, other.id) is not None
