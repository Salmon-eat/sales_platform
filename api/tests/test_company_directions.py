"""A firm ticks the directions it wants Citobazar for, and what it wants in each (master spec 1.2, 6.1)."""

from app.core.pro_directions import DIRECTIONS
from app.models import UserRole


async def test_a_firm_saves_its_directions_and_the_manager_sees_them(api, login) -> None:
    owner = await login.user()
    headers = await login.headers(owner)
    body = {
        "name": "Transportes Test",
        # out of order, and a need repeated: kept once, in the form's order
        "directions": {"motor": ["promote", "publish", "publish"], "drivers": ["recruitment"]},
        "contact_name": "  Ana Pérez ",
    }

    saved = await api.put("/v1/my/company", json=body, headers=headers)

    assert saved.status_code == 200, saved.text
    assert saved.json()["directions"] == {"drivers": ["recruitment"], "motor": ["publish", "promote"]}
    assert saved.json()["contact_name"] == "Ana Pérez"
    await api.post("/v1/my/company/actions", json={"action": "submit"}, headers=headers)

    staff = await login.headers(await login.user(UserRole.ADMIN))
    queue = (await api.get("/v1/admin/companies/queue", headers=staff)).json()
    firm = next(f for f in queue if f["name"] == "Transportes Test")
    assert firm["directions"] == {"drivers": ["recruitment"], "motor": ["publish", "promote"]}
    assert firm["contact_name"] == "Ana Pérez"


async def test_an_unknown_direction_or_need_is_refused(api, login) -> None:
    headers = await login.headers(await login.user())
    for directions in ({"pets": ["publish"]}, {"realestate": ["candidates"]}):
        body = {"name": "Firma", "directions": directions}
        response = await api.put("/v1/my/company", json=body, headers=headers)
        assert response.status_code == 422, directions


async def test_a_firm_that_chose_nothing_has_no_directions(api, login) -> None:
    headers = await login.headers(await login.user())
    saved = (await api.put("/v1/my/company", json={"name": "Firma"}, headers=headers)).json()
    assert saved["directions"] == {}
    assert saved["contact_name"] is None


async def test_the_form_gets_the_list_the_api_checks(api, login):
    headers = await login.headers(await login.user())
    got = (await api.get("/v1/my/company/directions", headers=headers)).json()
    assert got == {direction: list(needs) for direction, needs in DIRECTIONS.items()}
