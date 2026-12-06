"""The staff action journal: who did what to which object, and when. Rows are only ever added; the
database refuses to change or delete them (see migration 0045).

It holds as little personal data as the job allows: the staff member's id, the route, the ids from the
path and the names of the fields that were sent, never their values. So no CV text, contacts, tokens
or notes end up here, and the journal does not need its own deletion rules for people's data."""

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, Integer, SmallInteger, String, func
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class AuditEntry(Base):
    __tablename__ = "audit_log"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    # no foreign key: the journal outlives anything it mentions and is never rewritten by a cascade
    actor_id: Mapped[int] = mapped_column(Integer, index=True)
    method: Mapped[str] = mapped_column(String(8))
    # the route as declared, "/v1/admin/applications/{application_id}", so it groups and filters well
    route: Mapped[str] = mapped_column(String(200))
    # "applications", "users", "employer-requests"...: the part of the admin the route belongs to
    area: Mapped[str] = mapped_column(String(40), index=True)
    # the path ids, {"application_id": 12}
    target: Mapped[dict[str, int | str]] = mapped_column(JSONB, default=dict, server_default="{}")
    # names of the fields in the request body, without their values
    fields: Mapped[list[str]] = mapped_column(ARRAY(String(60)), default=list, server_default="{}")
    status: Mapped[int] = mapped_column(SmallInteger)
