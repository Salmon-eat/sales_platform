"""What the team sees and changes in an employer's request for staff."""

from datetime import date, datetime

from pydantic import BaseModel, Field

from app.schemas.application import ApplicationStatus, Messenger

# an employer's request goes through the same steps as a candidate's
RequestStatus = ApplicationStatus


class StaffMember(BaseModel):
    id: int
    name: str | None
    email: str | None


class AdminEmployerRequest(BaseModel):
    id: int
    company: str
    contact_name: str
    phone: str
    email: str | None
    messenger: Messenger
    category_id: int | None
    profession: str | None
    headcount: int | None
    province: str | None
    salary_amount: int | None
    salary_period: str | None
    contract: str | None
    start_on: date | None
    requirements: str
    text: str
    lang: str
    status: RequestStatus
    assignee: StaffMember | None
    next_action_on: date | None
    staff_note: str | None
    consent_at: datetime
    consent_version: str
    created_at: datetime
    updated_at: datetime
    due: bool = Field(False, description="still open and the next step is due today or earlier")
    notice_failed: bool = Field(
        False, description="the team has not been told by email yet, and should have been"
    )


class AdminEmployerRequestUpdate(BaseModel):
    """Only the fields sent are changed; null clears the assignee, the date or the note."""

    status: RequestStatus | None = None
    assignee_id: int | None = None
    next_action_on: date | None = None
    staff_note: str | None = Field(None, max_length=5000)
