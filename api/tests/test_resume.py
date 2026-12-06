"""What the CV form accepts and what it normalizes silently."""

import pytest
from pydantic import ValidationError

from app.schemas.resume import ResumeIn


def test_the_shortest_useful_cv_is_a_headline() -> None:
    resume = ResumeIn(title="  Водій категорії CE  ")
    assert resume.title == "Водій категорії CE"
    assert resume.about == ""
    assert resume.licences == [] and resume.languages == {}


def test_the_form_cannot_switch_the_cv_visibility() -> None:
    # no "show my CV to companies" feature or consent text yet, so saving never touches the flag
    resume = ResumeIn(title="Водій", is_public=False)
    assert "is_public" not in resume.model_dump()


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
        ResumeIn(title="Водій", languages={"pl": "b1"})


def test_a_headline_of_two_letters_is_not_a_job() -> None:
    with pytest.raises(ValidationError):
        ResumeIn(title="CE")


def test_experience_stays_within_a_working_life() -> None:
    assert ResumeIn(title="Кухар", experience_years=0).experience_years == 0
    with pytest.raises(ValidationError):
        ResumeIn(title="Кухар", experience_years=61)
