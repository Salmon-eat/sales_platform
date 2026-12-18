"""What the CV form accepts and what it normalizes silently."""

import pytest
from pydantic import ValidationError

from app.schemas.resume import ResumeIn


def test_the_shortest_useful_cv_is_a_headline() -> None:
    resume = ResumeIn(title="  Водій категорії CE  ")
    assert resume.title == "Водій категорії CE"
    assert resume.about == ""
    assert resume.licences == [] and resume.languages == {}
    assert resume.is_public is True


def test_repeated_licences_and_schedules_are_folded() -> None:
    resume = ResumeIn(title="Будівельник", licences=["ce", "b", "ce"], schedule=["full", "full"])
    assert resume.licences == ["b", "ce"]
    assert resume.schedule == ["full"]


def test_an_unknown_licence_or_level_is_refused() -> None:
    with pytest.raises(ValidationError):
        ResumeIn(title="Водій", licences=["tractor"])
    with pytest.raises(ValidationError):
        ResumeIn(title="Водій", languages={"es": "fluent"})
    with pytest.raises(ValidationError):
        ResumeIn(title="Водій", languages={"klingon": "b1"})


def test_a_cv_takes_every_spoken_language_not_only_the_site_ones() -> None:
    resume = ResumeIn(title="Водій", languages={"uk": "native", "ur": "b1", "ca-valencia": "a2", "zh": "a1"})
    assert resume.languages == {"uk": "native", "ur": "b1", "ca-valencia": "a2", "zh": "a1"}


def test_a_headline_of_two_letters_is_not_a_job() -> None:
    with pytest.raises(ValidationError):
        ResumeIn(title="CE")


def test_experience_stays_within_a_working_life() -> None:
    assert ResumeIn(title="Кухар", experience_years=0).experience_years == 0
    with pytest.raises(ValidationError):
        ResumeIn(title="Кухар", experience_years=61)


async def test_a_save_without_the_visibility_switch_keeps_the_candidates_choice(api, db, login):
    from sqlalchemy import select

    from app.models import Resume

    person = await login.user()
    headers = await login.headers(person)
    hidden = await api.put("/v1/my/resume", json={"title": "Водій", "is_public": False}, headers=headers)
    assert hidden.status_code == 200
    # an older client or a direct call that does not send the switch
    assert (await api.put("/v1/my/resume", json={"title": "Водій CE"}, headers=headers)).status_code == 200
    resume = await db.scalar(select(Resume).where(Resume.user_id == person.id))
    await db.refresh(resume)
    assert (resume.title, resume.is_public) == ("Водій CE", False)
