from datetime import datetime

from pydantic import BaseModel


class AuditEntryOut(BaseModel):
    id: int
    at: datetime
    actor_id: int
    # the staff member's name as it is now; empty once their account is gone
    actor_name: str | None
    method: str
    route: str
    area: str
    target: dict[str, int | str]
    fields: list[str]
    status: int
