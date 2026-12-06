"""The team edits the stop words in the admin, and the next ad is screened against the new list."""

from app.models import UserRole
from app.services import screening


async def test_a_word_added_in_the_admin_flags_the_next_ad_and_removing_it_stops(api, db, login):
    manager = await login.headers(await login.user(UserRole.MANAGER))
    # a double space and a line break inside the phrase still match
    text = ("Se vende moto", "Pago por adelantado vía Bizum  \n Express")
    assert "stop_word:money" not in await screening.check(db, *text)

    added = await api.post(
        "/v1/admin/stop-words", json={"group": "money", "word": "  Bizum-Express! "}, headers=manager
    )
    assert added.status_code == 201
    assert added.json()["word"] == "bizum express"
    assert "stop_word:money" in await screening.check(db, *text)

    again = await api.post(
        "/v1/admin/stop-words", json={"group": "money", "word": "bizum express"}, headers=manager
    )
    assert (again.status_code, again.json()["detail"]) == (409, "exists")

    removed = await api.delete(f"/v1/admin/stop-words/{added.json()['id']}", headers=manager)
    assert removed.status_code == 204
    assert "stop_word:money" not in await screening.check(db, *text)


async def test_the_starting_list_came_over_from_the_code(db):
    words = await screening.stop_words(db)
    assert set(words) == {"papers", "drugs", "weapons", "adult", "money"}
    assert "предоплат" in words["money"]


async def test_an_unknown_group_or_an_empty_word_is_refused(api, login):
    manager = await login.headers(await login.user(UserRole.MANAGER))
    # "İ" grows to two characters when lowercased, so 41 of them no longer fit once normalized
    for body in (
        {"group": "politics", "word": "algo"},
        {"group": "money", "word": "!!"},
        {"group": "money", "word": "İ" * 41},
    ):
        assert (await api.post("/v1/admin/stop-words", json=body, headers=manager)).status_code == 422
