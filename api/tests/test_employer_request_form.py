"""An employer's request for staff arrives with structured needs, checked on the server (PRO-004)."""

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
    [row] = (
        await api.get("/v1/admin/employer-requests", params={"category_id": driver.id}, headers=manager)
    ).json()["items"]
    assert (row["profession"], row["province"], row["headcount"]) == (
        driver.name["es"],
        province.names["es"],
        3,
    )
    assert (row["salary_amount"], row["salary_period"], row["contract"]) == (1800, "month", "indefinido")
    assert row["requirements"] == "C+E, CAP"

    other = await make.profession()
    found = await api.get("/v1/admin/employer-requests", params={"category_id": other.id}, headers=manager)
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
