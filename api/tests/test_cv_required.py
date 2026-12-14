"""Owner's decision of 2026-12-14 (Q6): a candidate applies to a job without a CV, unless the employer
asks for one; job searches can keep only the vacancies that take an application without a CV."""

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Resume, Section
from tests.conftest import Login
from tests.factories import Make


async def test_jobs_without_a_cv_filter(api, db: AsyncSession, make: Make) -> None:
    job = await make.profession()
    free = await make.listing(None, category=job)
    asks = await make.listing(None, category=job, cv_required=True)
    await db.commit()
    section = (await db.get(Section, job.section_id)).key

    everything = (await api.get(f"/v1/listings?lang=es&section={section}")).json()
    assert {item["id"] for item in everything["items"]} == {free.id, asks.id}
    switch = next(g for g in everything["facets"] if g["key"] == "no_cv")
    assert [(v["value"], v["count"]) for v in switch["values"]] == [("1", 1)]

    no_cv = (await api.get(f"/v1/listings?lang=es&section={section}&no_cv=1")).json()
    assert [item["id"] for item in no_cv["items"]] == [free.id]


async def test_one_press_apply_needs_the_file_only_when_the_job_asks(
    api, db: AsyncSession, make: Make, login: Login
) -> None:
    job = await make.profession()
    free = await make.listing(None, category=job)
    asks = await make.listing(None, category=job, cv_required=True)
    candidate = await login.user(phone="+34600111222")
    db.add(Resume(user_id=candidate.id, title="Conductor CE"))
    await db.commit()
    headers = await login.headers(candidate)

    refused = await api.post("/v1/my/apply", json={"listing_id": asks.id}, headers=headers)
    assert refused.status_code == 409
    assert refused.json()["detail"] == "cv_file_required"

    sent = await api.post("/v1/my/apply", json={"listing_id": free.id}, headers=headers)
    assert sent.status_code == 201
    assert sent.json()["with_file"] is False


async def test_the_job_page_says_a_cv_is_needed(api, db: AsyncSession, make: Make) -> None:
    job = await make.profession()
    asks = await make.listing(None, category=job, cv_required=True)
    await db.commit()
    page = (await api.get(f"/v1/listings/{asks.id}?lang=es")).json()
    assert page["cv_required"] is True
