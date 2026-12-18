"""Employers' requests become the one queue of requests to the Citobazar team

The client's spec of 2026-12-18 (blocks of Citobazar specialists in six sections): one queue of requests
split by direction instead of six systems. The owner chose to move the employers' requests into it, so
nothing is lost and the team works in one place.

- employer_requests -> service_requests (with its sequence, keys, indexes and checks renamed as the
  models' naming convention names them); employer_request_events -> service_request_events.
- service_requests.direction (drivers | staff | realty | motor | legal | services): every old row is
  "staff"; answers: what a direction's own form asked; company may be empty (a private person);
  agreed_amount and outcome: what the team agreed and how it ended.
- ten statuses instead of four; the old four keep their meaning.
- request_directions: which directions take requests now. Only the staff and the drivers are switched
  on: the others wait until the team confirms it has the specialists (the spec's §15).

Revision ID: 0071
Revises: 0070
Create Date: 2026-12-18
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0071"
down_revision: str | None = "0070"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

DIRECTIONS = ("drivers", "staff", "realty", "motor", "legal", "services")
STATUSES = (
    "new",
    "in_review",
    "needs_info",
    "contacted",
    "in_progress",
    "proposal_sent",
    "accepted",
    "done",
    "cancelled",
    "rejected",
)
OLD_STATUSES = ("new", "in_progress", "done", "rejected")
EVENT_FIELDS = ("status", "assignee", "next_action_on", "staff_note", "agreed_amount", "outcome")
OLD_EVENT_FIELDS = ("status", "assignee", "next_action_on", "staff_note")


def _in(values: Sequence[str]) -> str:
    return ", ".join(f"'{v}'" for v in values)


# (old name, new name) of everything the two tables own
RENAMES = {
    "table": [
        ("employer_requests", "service_requests"),
        ("employer_request_events", "service_request_events"),
    ],
    "sequence": [
        ("employer_requests_id_seq", "service_requests_id_seq"),
        ("employer_request_events_id_seq", "service_request_events_id_seq"),
    ],
    "index": [
        ("pk_employer_requests", "pk_service_requests"),
        ("ix_employer_requests_assignee_id", "ix_service_requests_assignee_id"),
        ("ix_employer_requests_category_id", "ix_service_requests_category_id"),
        ("ix_employer_requests_status", "ix_service_requests_status"),
        ("pk_employer_request_events", "pk_service_request_events"),
        ("ix_employer_request_events_request_id", "ix_service_request_events_request_id"),
    ],
    "service_requests": [
        ("ck_employer_requests_headcount_range", "ck_service_requests_headcount_range"),
        ("ck_employer_requests_phone_e164", "ck_service_requests_phone_e164"),
        ("fk_employer_requests_assignee_id_users", "fk_service_requests_assignee_id_users"),
        ("fk_employer_requests_category_id_categories", "fk_service_requests_category_id_categories"),
        ("fk_employer_requests_province_id_locations", "fk_service_requests_province_id_locations"),
    ],
    "service_request_events": [
        ("fk_employer_request_events_actor_id_users", "fk_service_request_events_actor_id_users"),
        (
            "fk_employer_request_events_request_id_employer_requests",
            "fk_service_request_events_request_id_service_requests",
        ),
    ],
    "trigger": [("employer_request_events_no_update", "service_request_events_no_update")],
    "function": [("employer_request_events_frozen", "service_request_events_frozen")],
}


def _rename(forward: bool) -> None:
    def pairs(kind: str) -> list[tuple[str, str]]:
        return [(a, b) if forward else (b, a) for a, b in RENAMES[kind]]

    tables = dict(pairs("table"))
    for old, new in tables.items():
        op.execute(f"ALTER TABLE {old} RENAME TO {new}")
    for old, new in pairs("sequence"):
        op.execute(f"ALTER SEQUENCE {old} RENAME TO {new}")
    for old, new in pairs("index"):
        op.execute(f"ALTER INDEX {old} RENAME TO {new}")
    # constraints are renamed on the table as it is called at this point
    for table in ("service_requests", "service_request_events"):
        current = table if forward else table.replace("service_request", "employer_request")
        for old, new in pairs(table):
            op.execute(f"ALTER TABLE {current} RENAME CONSTRAINT {old} TO {new}")
    # the history stays append-only: its trigger and function keep their body (which lets a deleted
    # account's actor become empty), only their names follow the table
    events = tables["employer_request_events" if forward else "service_request_events"]
    trigger, function = pairs("trigger"), pairs("function")
    op.execute(f"ALTER TRIGGER {trigger[0][0]} ON {events} RENAME TO {trigger[0][1]}")
    op.execute(f"ALTER FUNCTION {function[0][0]}() RENAME TO {function[0][1]}")


def upgrade() -> None:
    # the checks with a new list of values are made again under the new names
    op.execute("ALTER TABLE employer_requests DROP CONSTRAINT ck_employer_requests_status")
    op.execute(
        "ALTER TABLE employer_request_events "
        "DROP CONSTRAINT ck_employer_request_events_ck_employer_request_events_field"
    )
    _rename(forward=True)

    op.add_column(
        "service_requests", sa.Column("direction", sa.String(10), nullable=False, server_default="staff")
    )
    op.add_column(
        "service_requests",
        sa.Column("answers", postgresql.JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
    )
    op.add_column("service_requests", sa.Column("agreed_amount", sa.Integer()))
    op.add_column("service_requests", sa.Column("outcome", sa.Text()))
    op.alter_column("service_requests", "company", nullable=True)
    op.create_index("ix_service_requests_direction", "service_requests", ["direction"])
    op.create_index("ix_service_requests_created_at", "service_requests", ["created_at"])
    op.create_check_constraint(
        op.f("ck_service_requests_direction"), "service_requests", f"direction IN ({_in(DIRECTIONS)})"
    )
    op.create_check_constraint(
        op.f("ck_service_requests_status"), "service_requests", f"status IN ({_in(STATUSES)})"
    )
    op.create_check_constraint(
        op.f("ck_service_requests_agreed_amount"), "service_requests", "agreed_amount >= 0"
    )
    op.create_check_constraint(
        op.f("ck_service_request_events_field"), "service_request_events", f"field IN ({_in(EVENT_FIELDS)})"
    )

    directions = op.create_table(
        "request_directions",
        sa.Column("key", sa.String(10), primary_key=True),
        sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint(f"key IN ({_in(DIRECTIONS)})", name=op.f("ck_request_directions_key")),
    )
    op.bulk_insert(
        directions, [{"key": key, "is_enabled": key in ("drivers", "staff")} for key in DIRECTIONS]
    )


def downgrade() -> None:
    op.drop_table("request_directions")
    # the old table knows only the employers' requests and four statuses
    op.execute("DELETE FROM service_requests WHERE direction <> 'staff'")
    op.execute(
        "UPDATE service_requests SET status = CASE "
        "WHEN status IN ('accepted', 'done') THEN 'done' "
        "WHEN status IN ('cancelled', 'rejected') THEN 'rejected' "
        "WHEN status = 'new' THEN 'new' ELSE 'in_progress' END"
    )
    op.execute(f"DELETE FROM service_request_events WHERE field NOT IN ({_in(OLD_EVENT_FIELDS)})")
    op.execute("UPDATE service_requests SET company = contact_name WHERE company IS NULL")
    op.drop_constraint(op.f("ck_service_request_events_field"), "service_request_events", type_="check")
    op.drop_constraint(op.f("ck_service_requests_agreed_amount"), "service_requests", type_="check")
    op.drop_constraint(op.f("ck_service_requests_status"), "service_requests", type_="check")
    op.drop_constraint(op.f("ck_service_requests_direction"), "service_requests", type_="check")
    op.drop_index("ix_service_requests_created_at", table_name="service_requests")
    op.drop_index("ix_service_requests_direction", table_name="service_requests")
    op.alter_column("service_requests", "company", nullable=False)
    op.drop_column("service_requests", "outcome")
    op.drop_column("service_requests", "agreed_amount")
    op.drop_column("service_requests", "answers")
    op.drop_column("service_requests", "direction")
    _rename(forward=False)
    op.execute(
        f"ALTER TABLE employer_requests ADD CONSTRAINT ck_employer_requests_status "
        f"CHECK (status IN ({_in(OLD_STATUSES)}))"
    )
    op.execute(
        "ALTER TABLE employer_request_events ADD CONSTRAINT "
        "ck_employer_request_events_ck_employer_request_events_field "
        f"CHECK (field IN ({_in(OLD_EVENT_FIELDS)}))"
    )
