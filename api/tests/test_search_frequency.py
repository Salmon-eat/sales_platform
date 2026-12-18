"""A saved search tells its owner as soon as something is new, once a day or once a week (CORE-035)."""

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

from sqlalchemy import select

from app.models import SavedSearch
from app.services import searches
from app.services.searches import due
from tests.conftest import MemoryRedis


def _card(id_: int, title: str) -> SimpleNamespace:
    """The fields of a search result the letter reads."""
    return SimpleNamespace(
        id=id_,
        title=title,
        path=f"motor/van-{id_}",
        photo=None,
        price=None,
        price_period=None,
        salary_min=None,
        salary_max=None,
        salary_period=None,
        location=None,
    )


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


async def test_a_letter_that_did_not_go_is_tried_again_next_run(db, login, make, monkeypatch):
    owner = await login.user()
    search = await make.search(owner)
    search.notify, search.frequency = True, "daily"
    await db.flush()

    async def two_new_ads(*_):
        return [_card(10, "Van"), _card(11, "Van 2")]

    sent_ok = False

    async def deliver(*_):
        return sent_ok

    monkeypatch.setattr(searches, "_matches", two_new_ads)
    monkeypatch.setattr(searches, "deliver", deliver)

    # mail is down: the cursor stays, so the same ads are still new later; the search steps aside
    assert await searches.notify_new(db, MemoryRedis(), "https://site.test") == 0
    assert (search.last_seen_id, search.last_notified_at) == (0, None)
    assert search.retry_at is not None
    assert await searches.notify_new(db, MemoryRedis(), "https://site.test") == 0  # not yet

    search.retry_at = datetime.now(UTC) - timedelta(minutes=1)
    await db.flush()
    sent_ok = True
    assert await searches.notify_new(db, MemoryRedis(), "https://site.test") == 1
    assert search.last_seen_id == 11 and search.last_notified_at is not None
    assert search.retry_at is None


async def test_someone_who_switched_letters_off_does_not_hold_the_search_back(db, login, make, monkeypatch):
    owner = await login.user(notify_email=False)
    search = await make.search(owner)
    search.notify = True
    await db.flush()

    async def one_new_ad(*_):
        return [_card(7, "Van")]

    monkeypatch.setattr(searches, "_matches", one_new_ad)
    assert await searches.notify_new(db, MemoryRedis(), "https://site.test") == 0
    assert search.last_seen_id == 7
