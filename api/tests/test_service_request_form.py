"""Requests to the team arrive checked on the server: a company's request for staff with structured
needs (PRO-004), and a direction's form with the answers its form asks (the client's spec, 2026-12-18)."""

from app.models import UserRole


def request(**fields) -> dict:
    return {
        "company": "Transportes Sol",
        "contact_name": "Lucía",
        "phone": "+34 600 111 222",
        "lang": "es",
        "consent": True,
        "headcount": 3,
        **fields,
    }


async def test_a_request_with_a_profession_and_a_province_reaches_the_team_with_its_fields(api, login, make):
    driver, province = await make.profession(), await make.province()
    sent = await api.post(
        "/v1/employer-requests",
        json=request(
            category_id=driver.id,
            province_id=province.id,
            salary_amount=1800,
            salary_period="month",
            contract="indefinido",
            start_on="2027-01-15",
            requirements="  C+E, CAP  ",
        ),
    )
    assert sent.status_code == 201

    manager = await login.headers(await login.user(UserRole.MANAGER))
    [row] = (await api.get("/v1/admin/requests", params={"category_id": driver.id}, headers=manager)).json()[
        "items"
    ]
    assert (row["profession"], row["province"], row["headcount"]) == (
        driver.name["es"],
        province.names["es"],
        3,
    )
    assert (row["salary_amount"], row["salary_period"], row["contract"]) == (1800, "month", "indefinido")
    assert row["requirements"] == "C+E, CAP"

    other = await make.profession()
    found = await api.get("/v1/admin/requests", params={"category_id": other.id}, headers=manager)
    assert found.json()["items"] == []


async def test_a_profession_outside_empleo_or_a_town_instead_of_a_province_is_refused(api, make):
    driver, province = await make.profession(), await make.province()
    not_a_job = await make.category()
    wrong = await api.post(
        "/v1/employer-requests", json=request(category_id=not_a_job.id, province_id=province.id)
    )
    assert (wrong.status_code, wrong.json()["detail"]) == (422, "category")
    nowhere = await api.post("/v1/employer-requests", json=request(category_id=driver.id, province_id=999999))
    assert (nowhere.status_code, nowhere.json()["detail"]) == (422, "province")


async def test_how_many_people_and_a_period_for_the_salary_are_required(api, make):
    driver, province = await make.profession(), await make.province()
    where = {"category_id": driver.id, "province_id": province.id}
    no_headcount = request(**where)
    del no_headcount["headcount"]
    assert (await api.post("/v1/employer-requests", json=no_headcount)).status_code == 422
    no_period = request(**where, salary_amount=1800)
    assert (await api.post("/v1/employer-requests", json=no_period)).status_code == 422


async def test_the_form_gets_the_provinces_to_choose_from(api, make):
    province = await make.province()
    names = [place["name"] for place in (await api.get("/v1/locations/provinces")).json()]
    assert province.names["es"] in names


async def test_each_change_is_written_down_with_who_made_it_and_the_note_text_stays_out(api, db, login, make):
    from sqlalchemy import select, update
    from sqlalchemy.exc import DBAPIError

    from app.models import ServiceRequestEvent

    driver, province = await make.profession(), await make.province()
    sent = await api.post(
        "/v1/employer-requests", json=request(category_id=driver.id, province_id=province.id)
    )
    request_id = sent.json()["id"]
    lucia = await login.user(UserRole.MANAGER, name="Lucía")
    manager = await login.headers(lucia)

    changed = await api.patch(
        f"/v1/admin/requests/{request_id}",
        json={"status": "in_progress", "assignee_id": lucia.id, "staff_note": "Call Ana Pérez +34 600"},
        headers=manager,
    )
    assert changed.status_code == 200
    # sending the same values again changes nothing and writes nothing
    await api.patch(f"/v1/admin/requests/{request_id}", json={"status": "in_progress"}, headers=manager)

    history = (await api.get(f"/v1/admin/requests/{request_id}/history", headers=manager)).json()
    by_field = {row["field"]: row for row in history}
    assert len(history) == 3
    assert (by_field["status"]["old"], by_field["status"]["new"], by_field["status"]["by"]) == (
        "new",
        "in_progress",
        "Lucía",
    )
    assert by_field["assignee"]["new"] == "Lucía"
    assert (by_field["staff_note"]["old"], by_field["staff_note"]["new"]) == (None, None)

    # the record cannot be rewritten afterwards
    first = await db.scalar(
        select(ServiceRequestEvent.id).where(ServiceRequestEvent.request_id == request_id)
    )
    try:
        async with db.begin_nested():
            await db.execute(
                update(ServiceRequestEvent).where(ServiceRequestEvent.id == first).values(new_value="done")
            )
    except DBAPIError as error:
        assert "append-only" in str(error)
    else:
        raise AssertionError("an event row was updated")


async def test_deleting_the_account_of_who_made_a_change_keeps_the_history(api, db, login, make):
    from sqlalchemy import select, update
    from sqlalchemy.exc import DBAPIError

    from app.models import ServiceRequestEvent, User

    driver, province = await make.profession(), await make.province()
    sent = await api.post(
        "/v1/employer-requests", json=request(category_id=driver.id, province_id=province.id)
    )
    gone = await login.user(UserRole.MANAGER)
    await api.patch(
        f"/v1/admin/requests/{sent.json()['id']}",
        json={"status": "done"},
        headers=await login.headers(gone),
    )
    event_id = await db.scalar(
        select(ServiceRequestEvent.id).where(ServiceRequestEvent.request_id == sent.json()["id"])
    )
    # while the account exists, its name cannot be wiped from the record
    try:
        async with db.begin_nested():
            await db.execute(
                update(ServiceRequestEvent).where(ServiceRequestEvent.id == event_id).values(actor_id=None)
            )
    except DBAPIError as error:
        assert "append-only" in str(error)
    else:
        raise AssertionError("the author was wiped while their account exists")

    await db.delete(await db.get(User, gone.id))
    await db.flush()

    event = await db.scalar(
        select(ServiceRequestEvent).where(ServiceRequestEvent.request_id == sent.json()["id"])
    )
    await db.refresh(event)
    assert (event.actor_id, event.old_value, event.new_value) == (None, "new", "done")


# ---------- a direction's form (the blocks of Citobazar specialists) ----------


def direction_request(direction: str, answers: dict, **fields) -> dict:
    return {
        "direction": direction,
        "contact_name": "Marta",
        "phone": "+34 600 333 444",
        "lang": "uk",
        "consent": True,
        "answers": answers,
        **fields,
    }


async def switch(api, login, key: str, on: bool) -> None:
    admin = await login.headers(await login.user(UserRole.ADMIN))
    answer = await api.patch(f"/v1/admin/request-directions/{key}", json={"is_enabled": on}, headers=admin)
    assert answer.status_code == 200


async def test_only_open_directions_are_offered_with_their_forms(api, login):
    keys = [d["key"] for d in (await api.get("/v1/request-directions")).json()]
    # the migration opens the staff and the drivers; the rest wait for the team's word
    assert keys == ["drivers", "staff"]
    await switch(api, login, "motor", True)
    offered = {d["key"]: d for d in (await api.get("/v1/request-directions")).json()}
    motor = offered["motor"]
    assert (motor["page"], motor["company"]) == ("motor", "optional")
    need = next(f for f in motor["fields"] if f["key"] == "need")
    assert need["required"] and "parts" in need["options"]


async def test_a_direction_request_reaches_the_queue_with_its_answers(api, login, make):
    await switch(api, login, "motor", True)
    province = await make.province()
    answers = {
        "need": "car",
        "brand": " BMW ",
        "budget": 20000,
        "year_from": 2015,
        "year_to": 2020,
        "oem": "",
    }
    sent = await api.post(
        "/v1/service-requests",
        json=direction_request("motor", answers, province_id=province.id, text="  Cabrio  "),
    )
    assert sent.status_code == 201

    manager = await login.headers(await login.user(UserRole.MANAGER))
    [row] = (await api.get("/v1/admin/requests", params={"direction": "motor"}, headers=manager)).json()[
        "items"
    ]
    assert row["id"] == sent.json()["id"]
    # the empty answer is left out, the words are trimmed
    assert row["answers"] == {
        "need": "car",
        "brand": "BMW",
        "budget": 20000,
        "year_from": 2015,
        "year_to": 2020,
    }
    assert (row["text"], row["company"], row["province"], row["status"]) == (
        "Cabrio",
        None,
        province.names["es"],
        "new",
    )
    by_need = await api.get("/v1/admin/requests", params={"need": "parts"}, headers=manager)
    assert by_need.json()["items"] == []


async def test_a_closed_direction_and_the_staff_form_take_no_direction_requests(api):
    closed = await api.post("/v1/service-requests", json=direction_request("legal", {"need": "taxes"}))
    assert (closed.status_code, closed.json()["detail"]) == (422, "direction")
    # the staff direction keeps its own form, with the fields the team sorts by
    staff = await api.post("/v1/service-requests", json=direction_request("staff", {}, company="Sol"))
    assert (staff.status_code, staff.json()["detail"]) == (422, "direction")


async def test_the_staff_form_is_closed_with_its_direction(api, login, make):
    driver, province = await make.profession(), await make.province()
    await switch(api, login, "staff", False)
    sent = request(category_id=driver.id, province_id=province.id)
    closed = await api.post("/v1/employer-requests", json=sent)
    assert (closed.status_code, closed.json()["detail"]) == (422, "direction")


async def test_the_last_calendar_day_is_a_valid_end_of_the_period(api, login):
    manager = await login.headers(await login.user(UserRole.MANAGER))
    answer = await api.get("/v1/admin/requests", params={"created_to": "9999-12-31"}, headers=manager)
    assert answer.status_code == 200


async def test_answers_the_form_would_not_send_are_refused(api):
    async def detail(answers: dict, **fields) -> str:
        sent = await api.post("/v1/service-requests", json=direction_request("drivers", answers, **fields))
        assert sent.status_code == 422
        return sent.json()["detail"]

    good = {"licence": "ce", "headcount": 2}
    assert await detail(good) == "company"
    assert await detail({"headcount": 2}, company="Sol") == "answers.licence"
    assert await detail({**good, "licence": "z"}, company="Sol") == "answers.licence"
    assert await detail({**good, "headcount": 0}, company="Sol") == "answers.headcount"
    assert await detail({**good, "headcount": True}, company="Sol") == "answers.headcount"
    assert await detail({**good, "start_on": "soon"}, company="Sol") == "answers.start_on"
    assert await detail({**good, "salary": 9}, company="Sol") == "answers.salary"


async def test_a_private_person_names_no_company_where_the_direction_asks_none(api, login):
    await switch(api, login, "realty", True)
    sent = await api.post(
        "/v1/service-requests",
        json=direction_request("realty", {"need": "valuation", "link": "https://x.es/a"}, company="Acme"),
    )
    assert sent.status_code == 201
    manager = await login.headers(await login.user(UserRole.MANAGER))
    row = (await api.get(f"/v1/admin/requests/{sent.json()['id']}", headers=manager)).json()
    assert (row["company"], row["answers"]["need"]) == (None, "valuation")
    bad_link = await api.post(
        "/v1/service-requests",
        json=direction_request("realty", {"need": "buy", "link": "javascript:alert(1)"}),
    )
    assert (bad_link.status_code, bad_link.json()["detail"]) == (422, "answers.link")


async def test_only_an_admin_opens_or_closes_a_direction(api, login):
    manager = await login.headers(await login.user(UserRole.MANAGER))
    refused = await api.patch(
        "/v1/admin/request-directions/motor", json={"is_enabled": True}, headers=manager
    )
    assert refused.status_code == 403
    listed = (await api.get("/v1/admin/request-directions", headers=manager)).json()
    assert [d["key"] for d in listed] == ["drivers", "staff", "realty", "motor", "legal", "services"]
    assert {d["key"]: d["is_enabled"] for d in listed}["motor"] is False


async def test_the_agreed_sum_is_kept_and_the_outcome_words_stay_out_of_the_history(api, login, make):
    driver, province = await make.profession(), await make.province()
    sent = await api.post(
        "/v1/employer-requests", json=request(category_id=driver.id, province_id=province.id)
    )
    manager = await login.headers(await login.user(UserRole.MANAGER))
    url = f"/v1/admin/requests/{sent.json()['id']}"
    changed = await api.patch(
        url,
        json={"status": "proposal_sent", "agreed_amount": 450, "outcome": "Hired Ana Pérez"},
        headers=manager,
    )
    assert (changed.json()["agreed_amount"], changed.json()["outcome"]) == (450, "Hired Ana Pérez")
    by_field = {row["field"]: row for row in (await api.get(f"{url}/history", headers=manager)).json()}
    assert (by_field["agreed_amount"]["old"], by_field["agreed_amount"]["new"]) == (None, "450")
    assert (by_field["outcome"]["old"], by_field["outcome"]["new"]) == (None, None)
    assert by_field["status"]["new"] == "proposal_sent"


async def test_the_queue_narrows_by_status_and_by_the_day_it_came_in(api, login, make):
    from datetime import date, timedelta

    driver, province = await make.profession(), await make.province()
    sent = await api.post(
        "/v1/employer-requests", json=request(category_id=driver.id, province_id=province.id)
    )
    manager = await login.headers(await login.user(UserRole.MANAGER))
    today = date.today()

    async def ids(**params) -> list[int]:
        found = await api.get("/v1/admin/requests", params={"direction": "staff", **params}, headers=manager)
        return [row["id"] for row in found.json()["items"]]

    assert sent.json()["id"] in await ids(created_from=(today - timedelta(days=1)).isoformat())
    assert sent.json()["id"] not in await ids(created_to=(today - timedelta(days=2)).isoformat())
    assert sent.json()["id"] in await ids(status="new")
    assert sent.json()["id"] not in await ids(status="in_review")
