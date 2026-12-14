"""Owner's decision of 2026-12-14 (Q6): a candidate applies to a job without a CV, unless the employer
asks for one; job searches can keep only the vacancies that take an application without a CV."""

import base64

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Application, ApplicationFile, Resume, Section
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


PDF = base64.b64encode(b"%PDF-1.4 a test CV").decode()


def guest_form(listing_id: int, **fields: object) -> dict[str, object]:
    return {
        "name": "Ana",
        "phone": "+34600222333",
        "lang": "es",
        "listing_id": listing_id,
        "consent": True,
        **fields,
    }


async def files_of(db: AsyncSession, application_id: int) -> list[str]:
    return list(
        await db.scalars(
            select(ApplicationFile.filename).where(ApplicationFile.application_id == application_id)
        )
    )


async def test_the_guest_form_is_refused_without_the_cv_a_job_asks_for(
    api, db: AsyncSession, make: Make
) -> None:
    asks = await make.listing(None, category=await make.profession(), cv_required=True)
    await db.commit()

    refused = await api.post("/v1/applications", json=guest_form(asks.id))
    assert refused.status_code == 409
    assert refused.json()["detail"] == "cv_file_required"
    # not a file a CV can be: nothing is saved, not even the application
    wrong = await api.post(
        "/v1/applications", json=guest_form(asks.id, cv={"filename": "a.pdf", "data": "aGVsbG8="})
    )
    assert wrong.status_code == 415
    assert await db.scalar(select(func.count()).select_from(Application)) == 0

    sent = await api.post(
        "/v1/applications", json=guest_form(asks.id, cv={"filename": "Ana CV.pdf", "data": PDF})
    )
    assert sent.status_code == 201
    assert await files_of(db, sent.json()["id"]) == ["Ana CV.pdf"]


async def test_a_repeat_guest_answer_brings_the_cv_the_job_asks_for_now(
    api, db: AsyncSession, make: Make
) -> None:
    job = await make.listing(None, category=await make.profession())
    await db.commit()
    first = (await api.post("/v1/applications", json=guest_form(job.id))).json()

    job.cv_required = True
    await db.commit()
    refused = await api.post("/v1/applications", json=guest_form(job.id))
    assert refused.status_code == 409
    repeat = (
        await api.post("/v1/applications", json=guest_form(job.id, cv={"filename": "cv.pdf", "data": PDF}))
    ).json()
    assert repeat == {"id": first["id"], "duplicate": True, "chat_token": None}
    assert await files_of(db, first["id"]) == ["cv.pdf"]


async def test_a_repeat_one_press_answer_brings_the_accounts_file(
    api, db: AsyncSession, make: Make, login: Login
) -> None:
    job = await make.listing(None, category=await make.profession())
    candidate = await login.user(phone="+34600111333")
    resume = Resume(user_id=candidate.id, title="Conductor CE")
    db.add(resume)
    await db.commit()
    headers = await login.headers(candidate)
    first = (await api.post("/v1/my/apply", json={"listing_id": job.id}, headers=headers)).json()
    assert await files_of(db, first["application_id"]) == []

    job.cv_required = True
    resume.file_name, resume.file_type, resume.file_size = "cv.pdf", "application/pdf", 18
    resume.file_data = b"%PDF-1.4 a test CV"
    await db.commit()
    repeat = (await api.post("/v1/my/apply", json={"listing_id": job.id}, headers=headers)).json()
    assert repeat["duplicate"] is True
    assert await files_of(db, first["application_id"]) == ["cv.pdf"]
