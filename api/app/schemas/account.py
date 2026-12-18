from datetime import datetime

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.schemas.common import Lang, normalize_phone


class EmailIn(BaseModel):
    email: EmailStr
    lang: Lang = "es"


class CodeRequestIn(EmailIn):
    """Asking for a code sends an email, so it is guarded like the public forms."""

    captcha: str | None = Field(None, max_length=2048, description="Cloudflare Turnstile token")


class CodeIn(EmailIn):
    code: str = Field(min_length=4, max_length=8, pattern=r"^\d+$")
    # the separate, unticked newsletter box of the register form: on at once
    newsletter: bool = False


class GoogleLoginIn(BaseModel):
    credential: str = Field(min_length=20, max_length=4096)
    lang: Lang = "es"
    newsletter: bool = False


class AccountOut(BaseModel):
    id: int
    email: str | None
    name: str | None
    phone: str | None
    avatar: str | None
    lang: str
    role: str
    created_at: datetime
    notify_email: bool = True
    # the newsletter: "off" or "on"
    marketing: str = "off"


class NewsletterIn(BaseModel):
    on: bool
    # the language of the page the switch was on: the consent log names the text seen in it
    lang: Lang | None = None


class AccountSession(BaseModel):
    token: str
    expires_at: datetime
    user: AccountOut


class AccountUpdate(BaseModel):
    name: str | None = Field(None, max_length=200)
    phone: str | None = Field(None, max_length=30)
    lang: Lang | None = None
    notify_email: bool | None = None

    @field_validator("name")
    @classmethod
    def _strip(cls, value: str | None) -> str | None:
        return value.strip() if value else value

    @field_validator("phone")
    @classmethod
    def _phone(cls, value: str | None) -> str | None:
        value = (value or "").strip()
        return normalize_phone(value) if value else None


class FavoritesIn(BaseModel):
    ids: list[int] = Field(default_factory=list, max_length=200)
    replace: bool = Field(
        False, description="true: the account keeps exactly these; false: merge with what is saved"
    )
