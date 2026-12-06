"""Employers' requests as the team's work: when one is due, when its email notice counts as failed,
what the letter says, and what the admin may change."""

from datetime import UTC, date, datetime, timedelta

import pytest
from pydantic import ValidationError

from app.models.pages import EmployerRequest
from app.schemas.employer_request import AdminEmployerRequestUpdate
from app.services.employer_requests import NOTICE_GRACE, is_due, notice_failed, notice_letter

TODAY = date(2026, 12, 6)
NOW = datetime(2026, 12, 6, 12, 0, tzinfo=UTC)


def _row(**fields) -> EmployerRequest:
    defaults = {"status": "new", "next_action_on": None, "staff_notified_at": None, "created_at": NOW}
    return EmployerRequest(**(defaults | fields))


@pytest.mark.parametrize(
    ("status", "next_action_on", "expected"),
    [
        ("new", TODAY, True),
        ("in_progress", TODAY - timedelta(days=3), True),
        ("new", TODAY + timedelta(days=1), False),
        ("new", None, False),
        ("done", TODAY - timedelta(days=1), False),
        ("rejected", TODAY, False),
    ],
)
def test_a_request_is_due_only_while_open(status, next_action_on, expected) -> None:
    assert is_due(_row(status=status, next_action_on=next_action_on), TODAY) is expected


def test_a_fresh_request_is_not_yet_a_failed_notice() -> None:
    assert not notice_failed(_row(created_at=NOW - timedelta(minutes=1)), NOW)


def test_an_unannounced_request_past_the_grace_time_shows_as_failed() -> None:
    assert notice_failed(_row(created_at=NOW - NOTICE_GRACE - timedelta(minutes=1)), NOW)


def test_an_announced_request_never_shows_as_failed() -> None:
    row = _row(created_at=NOW - timedelta(days=2), staff_notified_at=NOW - timedelta(days=2))
    assert not notice_failed(row, NOW)


def test_the_letter_names_the_company_and_links_to_the_admin_only() -> None:
    subject, body = notice_letter("uk", "Transportes Sol", 42)
    assert "Transportes Sol" in subject
    assert body.endswith("/admin/employer-requests/42")


def test_a_line_break_in_the_company_name_stays_out_of_the_subject() -> None:
    subject, _ = notice_letter("en", "Acme\r\nBcc: x@y.z", 7)
    assert "\n" not in subject and "\r" not in subject


def test_a_team_member_in_a_language_the_admin_lacks_gets_spanish() -> None:
    subject, _ = notice_letter("de", "Acme", 1)
    assert subject.startswith("Nueva solicitud")


def test_the_update_changes_only_the_fields_sent() -> None:
    body = AdminEmployerRequestUpdate.model_validate({"assignee_id": None})
    assert body.model_fields_set == {"assignee_id"}


def test_an_unknown_status_is_refused() -> None:
    with pytest.raises(ValidationError):
        AdminEmployerRequestUpdate.model_validate({"status": "lost"})


def test_a_note_has_a_length_limit() -> None:
    with pytest.raises(ValidationError):
        AdminEmployerRequestUpdate.model_validate({"staff_note": "x" * 5001})
