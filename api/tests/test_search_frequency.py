"""A saved search tells its owner as soon as something is new, once a day or once a week (CORE-035)."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app.models import SavedSearch
from app.services.searches import due


async def test_each_frequency_waits_its_own_time_after_the_last_letter(db, login, make):
    owner = await login.user()
    now = datetime.now(UTC)
    two_hours_ago, two_days_ago = now - timedelta(hours=2), now - timedelta(days=2)

    async def search(frequency: str, last_letter: datetime | None) -> int:
        row = await make.search(owner)
        row.frequency, row.last_notified_at = frequency, last_letter
        await db.flush()
        return row.id

    expected_due = {
        await search("instant", two_hours_ago),
        await search("daily", two_days_ago),
        await search("weekly", now - timedelta(days=8)),
        await search("weekly", None),  # never written to yet
    }
    waiting = {
        await search("daily", two_hours_ago),
        await search("weekly", two_days_ago),
    }

    found = set(await db.scalars(select(SavedSearch.id).where(due(now))))
    assert expected_due <= found
    assert not waiting & found


async def test_the_owner_picks_the_frequency_and_switching_off_keeps_it(api, login, make):
    owner = await login.user()
    search = await make.search(owner)
    headers = await login.headers(owner)

    daily = await api.post(
        f"/v1/my/searches/{search.id}/notify", json={"notify": True, "frequency": "daily"}, headers=headers
    )
    assert daily.json()["frequency"] == "daily"
    off = await api.post(f"/v1/my/searches/{search.id}/notify", json={"notify": False}, headers=headers)
    assert (off.json()["notify"], off.json()["frequency"]) == (False, "daily")
    wrong = await api.post(
        f"/v1/my/searches/{search.id}/notify", json={"notify": True, "frequency": "hourly"}, headers=headers
    )
    assert wrong.status_code == 422
