"""The author of an ad sees how it did: views, contacts, applications, favourites (CORE-111)."""

from datetime import UTC, datetime, timedelta

from app.models import AnalyticsEvent, Favorite


async def test_the_author_sees_the_numbers_of_the_period(api, db, login, make):
    owner = await login.user()
    ad = await make.listing(owner)
    other_ad = await make.listing(owner)
    now = datetime.now(UTC)

    def event(kind: str, visitor: str, when: datetime, listing_id: int = ad.id) -> AnalyticsEvent:
        return AnalyticsEvent(
            visitor=visitor, session=visitor, type=kind, listing_id=listing_id, created_at=when
        )

    db.add_all(
        [
            event("listing_view", "a", now - timedelta(hours=1)),
            event("listing_view", "a", now - timedelta(hours=2)),  # the same browser again
            event("listing_view", "b", now - timedelta(days=3)),
            event("contact_click", "b", now - timedelta(days=3)),
            event("listing_view", "c", now - timedelta(days=40)),  # before the period
            event("listing_view", "d", now, listing_id=other_ad.id),  # another ad
        ]
    )
    db.add(Favorite(user_id=(await login.user()).id, listing_id=ad.id))
    await make.application(ad)
    await db.flush()

    got = (await api.get(f"/v1/my/listings/{ad.id}/stats?days=30", headers=await login.headers(owner))).json()
    assert (got["views"], got["visitors"], got["contacts"]) == (3, 2, 1)
    assert (got["applications"], got["favorites"]) == (1, 1)
    assert sum(d["views"] for d in got["by_day"]) == 3
    assert len(got["by_day"]) == 31  # quiet days too, from 30 days ago to today

    longer = (
        await api.get(f"/v1/my/listings/{ad.id}/stats?days=90", headers=await login.headers(owner))
    ).json()
    assert longer["views"] == 4


async def test_nobody_else_sees_them_and_the_period_is_one_of_three(api, login, make):
    owner = await login.user()
    ad = await make.listing(owner)
    stranger = await login.headers(await login.user())
    assert (await api.get(f"/v1/my/listings/{ad.id}/stats", headers=stranger)).status_code in (403, 404)
    mine = await login.headers(owner)
    assert (await api.get(f"/v1/my/listings/{ad.id}/stats?days=365", headers=mine)).status_code == 422
