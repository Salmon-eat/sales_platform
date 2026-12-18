"""Requests to the team as the team's work: when one is due, when its email notice counts as failed, what
the letter says, what the admin may change, and the directions' forms."""

from datetime import UTC, date, datetime, timedelta
from typing import get_args

import pytest
from pydantic import ValidationError

from app.core.request_directions import BY_KEY, DIRECTION_KEYS, AnswerError, clean_answers
from app.models.service_request import SERVICE_STATUSES, ServiceRequest
from app.schemas.service_request import AdminServiceRequestUpdate, DirectionKey, RequestStatus
from app.services.service_requests import NOTICE_GRACE, is_due, notice_failed, notice_letter

TODAY = date(2026, 12, 6)
NOW = datetime(2026, 12, 6, 12, 0, tzinfo=UTC)


def _row(**fields) -> ServiceRequest:
    defaults = {
        "id": 42,
        "direction": "staff",
        "company": "Transportes Sol",
        "contact_name": "Ana",
        "status": "new",
        "next_action_on": None,
        "staff_notified_at": None,
        "created_at": NOW,
    }
    return ServiceRequest(**(defaults | fields))


def test_the_api_types_name_the_same_directions_and_statuses_as_the_database() -> None:
    assert get_args(DirectionKey) == DIRECTION_KEYS
    assert get_args(RequestStatus) == SERVICE_STATUSES


@pytest.mark.parametrize(
    ("status", "next_action_on", "expected"),
    [
        ("new", TODAY, True),
        ("in_progress", TODAY - timedelta(days=3), True),
        ("needs_info", TODAY, True),
        ("new", TODAY + timedelta(days=1), False),
        ("new", None, False),
        ("done", TODAY - timedelta(days=1), False),
        ("cancelled", TODAY, False),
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


def test_the_letter_names_the_sender_and_the_direction_and_links_to_the_admin_only() -> None:
    letter = notice_letter("uk", _row())
    assert "Transportes Sol" in letter.subject and "персонал" in letter.subject
    assert letter.button is not None and letter.button.url.endswith("/admin/requests/42")
    # contacts and the request itself stay in the admin
    assert letter.items == ()


def test_a_private_person_is_named_by_their_name() -> None:
    subject = notice_letter("en", _row(direction="realty", company=None, contact_name="Marta")).subject
    assert subject == "New request (real estate): Marta (#42)"


def test_a_line_break_in_the_name_stays_out_of_the_subject() -> None:
    subject = notice_letter("en", _row(company="Acme\r\nBcc: x@y.z")).subject
    assert "\n" not in subject and "\r" not in subject


def test_a_team_member_in_a_language_the_admin_lacks_gets_spanish() -> None:
    subject = notice_letter("de", _row()).subject
    assert subject.startswith("Nueva solicitud")


def test_the_update_changes_only_the_fields_sent() -> None:
    body = AdminServiceRequestUpdate.model_validate({"assignee_id": None})
    assert body.model_fields_set == {"assignee_id"}


def test_an_unknown_status_or_a_negative_sum_is_refused() -> None:
    with pytest.raises(ValidationError):
        AdminServiceRequestUpdate.model_validate({"status": "lost"})
    with pytest.raises(ValidationError):
        AdminServiceRequestUpdate.model_validate({"agreed_amount": -1})


def test_a_note_has_a_length_limit() -> None:
    with pytest.raises(ValidationError):
        AdminServiceRequestUpdate.model_validate({"staff_note": "x" * 5001})


def test_a_vehicle_search_keeps_its_years_in_order() -> None:
    motor = BY_KEY["motor"]
    assert clean_answers(motor, {"need": "car", "year_from": 2010, "year_to": 2010}) == {
        "need": "car",
        "year_from": 2010,
        "year_to": 2010,
    }
    with pytest.raises(AnswerError, match="year_to"):
        clean_answers(motor, {"need": "car", "year_from": 2020, "year_to": 2010})


def test_blank_words_count_as_no_answer() -> None:
    with pytest.raises(AnswerError, match="need"):
        clean_answers(BY_KEY["services"], {"need": "   "})
    assert clean_answers(BY_KEY["legal"], {"need": "taxes", "call_time": "  "}) == {"need": "taxes"}


def test_every_shortcut_is_a_value_of_the_first_field() -> None:
    for direction in BY_KEY.values():
        for value in direction.shortcuts:
            assert value in direction.fields[0].options
