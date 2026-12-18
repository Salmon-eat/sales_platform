"""The send history in the admin: admins only, filtered by address, kind and status, counts per status."""

from datetime import UTC, datetime

from app.models import Email, UserRole


def _email(**fields) -> Email:
    now = datetime.now(UTC)
    defaults = {"kind": "payment_ok", "lang": "es", "status": "sent", "next_at": now, "subject": "S"}
    return Email(**{**defaults, **fields})


async def test_the_history_lists_letters_newest_first_with_counts_per_status(api, db, login):
    ana = await login.user(email="ana.history@example.com")
    db.add_all(
        [
            _email(to_email="ana.history@example.com", user_id=ana.id),
            _email(kind="code", to_email="bob.history@example.com", status="failed", error="refused"),
            # still queued: no address yet, the account's address is shown
            _email(kind="ad_published", user_id=ana.id, status="queued"),
        ]
    )
    await db.flush()
    admin = await login.headers(await login.user(UserRole.ADMIN))

    page = (await api.get("/v1/admin/emails", params={"q": "history@"}, headers=admin)).json()
    assert [row["kind"] for row in page["items"]] == ["ad_published", "code", "payment_ok"]
    assert page["items"][0]["to_email"] == "ana.history@example.com"
    assert page["counts"] == {"queued": 1, "sent": 1, "failed": 1, "skipped": 0}
    assert page["total"] == 3

    failed = (
        await api.get("/v1/admin/emails", params={"q": "history@", "status": "failed"}, headers=admin)
    ).json()
    assert [(row["to_email"], row["error"]) for row in failed["items"]] == [
        ("bob.history@example.com", "refused")
    ]
    assert failed["total"] == 1
    # the tabs keep their numbers whichever one is open
    assert failed["counts"]["sent"] == 1

    by_kind = (
        await api.get("/v1/admin/emails", params={"q": "ana.history", "kind": "payment_ok"}, headers=admin)
    ).json()
    assert [row["kind"] for row in by_kind["items"]] == ["payment_ok"]
    by_person = (await api.get("/v1/admin/emails", params={"q": str(ana.id)}, headers=admin)).json()
    assert {row["kind"] for row in by_person["items"]} == {"payment_ok", "ad_published"}


async def test_only_admins_read_the_history(api, login):
    manager = await login.headers(await login.user(UserRole.MANAGER))
    assert (await api.get("/v1/admin/emails", headers=manager)).status_code == 403


async def test_the_search_keeps_underscores_and_survives_a_huge_number(api, db, login):
    db.add_all(
        [
            _email(to_email="ivan_petrov@example.com"),
            # without the underscore kept, this one would match too
            _email(to_email="ivanXpetrov@example.com"),
        ]
    )
    await db.flush()
    admin = await login.headers(await login.user(UserRole.ADMIN))

    found = (await api.get("/v1/admin/emails", params={"q": "ivan_petrov"}, headers=admin)).json()
    assert [row["to_email"] for row in found["items"]] == ["ivan_petrov@example.com"]
    huge = await api.get("/v1/admin/emails", params={"q": "99999999999"}, headers=admin)
    assert huge.status_code == 200
    assert huge.json()["total"] == 0


async def test_a_queued_letter_shows_the_address_it_will_go_to(api, db, login):
    person = await login.user(email="new.address@example.com")
    # a failed try went to the old address; the next one takes the account's current address
    db.add(_email(user_id=person.id, to_email="old.address@example.com", status="queued", attempts=1))
    await db.flush()
    admin = await login.headers(await login.user(UserRole.ADMIN))

    page = (await api.get("/v1/admin/emails", params={"q": str(person.id)}, headers=admin)).json()
    assert [row["to_email"] for row in page["items"]] == ["new.address@example.com"]
