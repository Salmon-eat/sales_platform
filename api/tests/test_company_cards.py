"""The catalogue builds all its cards in one go: each firm still gets its own town, rating, ads and trades."""

from app.models import SellerReview
from app.services import companies


async def test_each_card_in_a_batch_keeps_its_own_details(db, login, make):
    first_trade, second_trade = await make.category(), await make.profession()
    town = await make.town(40.4, -3.7)
    rated, plain = await login.user(), await login.user()
    reviewers = [await login.user() for _ in range(3)]
    # the first trade saved twice: the card names it once
    trades = [first_trade.id, second_trade.id, first_trade.id]
    with_all = await make.company(rated, category_ids=trades, city_id=town.id)
    bare = await make.company(plain)
    await make.listing(rated)
    await make.listing(rated)
    await make.listing(rated, status="closed")
    db.add_all(
        [
            SellerReview(seller_id=rated.id, author_id=reviewers[0].id, rating=5),
            SellerReview(seller_id=rated.id, author_id=reviewers[1].id, rating=4),
            SellerReview(seller_id=rated.id, author_id=reviewers[2].id, rating=1, is_hidden=True),
        ]
    )
    await db.commit()

    full, empty = await companies.cards(db, [with_all, bare], "es")

    assert full.slug == with_all.slug and empty.slug == bare.slug
    assert full.city_name == "Town " + town.slug.rsplit("-", 1)[1]
    assert full.categories == [first_trade.name["es"], second_trade.name["es"]]
    assert (full.rating, full.reviews_count, full.listings_count) == (4.5, 2, 2)
    assert (empty.city_name, empty.categories, empty.rating, empty.reviews_count, empty.listings_count) == (
        None,
        [],
        None,
        0,
        0,
    )


async def test_the_moderation_queue_keeps_each_firm_with_its_own_owner(db, login, make):
    first_owner, second_owner = await login.user(), await login.user()
    first = await make.company(first_owner, status="pending")
    second = await make.company(second_owner, status="pending", city_id=(await make.town(41.4, 2.2)).id)
    await make.company(await login.user())  # already approved: not in the queue
    await db.commit()

    queued = await companies.queue(db, "es")

    by_slug = {item["slug"]: item for item in queued}
    assert set(by_slug) == {first.slug, second.slug}
    assert by_slug[first.slug]["owner_id"] == first_owner.id
    assert by_slug[second.slug]["owner_id"] == second_owner.id
    assert by_slug[first.slug]["owner_name"] == (first_owner.name or first_owner.email)
    assert by_slug[first.slug]["city_name"] is None and by_slug[second.slug]["city_name"] is not None
