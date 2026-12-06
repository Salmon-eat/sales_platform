"""A vacancy in "Other" names its trade, and the team sees the names to grow the catalogue (EMP-007)."""

from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.models import UserRole
from app.services.listings import own_profession

OTHER = SimpleNamespace(asks_name=True)
WELDING = SimpleNamespace(asks_name=False)


def test_other_needs_the_name_and_cleans_it():
    assert own_profession(OTHER, "  Soldador   TIG ") == "Soldador TIG"  # type: ignore[arg-type]
    for missing in (None, "", " x "):
        with pytest.raises(HTTPException) as refused:
            own_profession(OTHER, missing)  # type: ignore[arg-type]
        assert refused.value.status_code == 422


def test_a_proper_category_drops_the_name():
    assert own_profession(WELDING, "Soldador") is None  # type: ignore[arg-type]


async def test_the_team_sees_the_names_most_frequent_first(api, login, make):
    owner = await login.user()
    first = await make.listing(owner, other_profession="Soldador TIG")
    second = await make.listing(owner, other_profession="soldador tig ")
    await make.listing(owner, other_profession="Apicultor")
    await make.listing(owner, status="draft", other_profession="Apicultor")  # never sent: not counted

    got = (
        await api.get(
            "/v1/admin/other-professions", headers=await login.headers(await login.user(UserRole.MANAGER))
        )
    ).json()
    assert [(row["name"], row["count"]) for row in got[:2]] == [("soldador tig ", 2), ("Apicultor", 1)]
    assert got[0]["listing_ids"] == [second.id, first.id]

    plain = await login.headers(owner)
    assert (await api.get("/v1/admin/other-professions", headers=plain)).status_code == 403
