"""Sign-ups closed (REGISTRATION_OPEN=false): a new address gets no account; an existing one signs in."""

import pytest
from fastapi import HTTPException
from sqlalchemy import func, select

from app.core.config import settings
from app.models import User
from app.services import accounts


async def test_a_new_address_gets_no_account_while_sign_ups_are_closed(db, monkeypatch):
    monkeypatch.setattr(settings, "registration_open", False)
    with pytest.raises(HTTPException) as refused:
        await accounts.get_or_create(db, email="New.Person@example.com")
    assert refused.value.status_code == 403
    assert refused.value.detail == "registration_closed"
    count = select(func.count()).select_from(User).where(User.email == "new.person@example.com")
    assert await db.scalar(count) == 0


async def test_an_existing_account_still_signs_in_while_sign_ups_are_closed(db, monkeypatch):
    # the account exists from before the sign-ups closed, whatever this machine's own setting is
    monkeypatch.setattr(settings, "registration_open", True)
    existing = await accounts.get_or_create(db, email="known@example.com")
    monkeypatch.setattr(settings, "registration_open", False)
    again = await accounts.get_or_create(db, email="Known@Example.com", google_sub="g-1")
    assert again.id == existing.id
