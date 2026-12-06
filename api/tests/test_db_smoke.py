"""The database test setup itself: a migrated schema, real sign-in, rollback between tests."""

from sqlalchemy import func, select

from app.models import User, UserRole


async def test_signed_in_user_reads_their_own_account(api, login):
    me = await login.user()
    response = await api.get("/v1/account/me", headers=await login.headers(me))
    assert response.status_code == 200
    assert response.json()["email"] == me.email


async def test_no_token_no_account(api):
    assert (await api.get("/v1/account/me")).status_code == 401


async def test_ordinary_user_is_kept_out_of_the_admin(api, login):
    user = await login.user(UserRole.USER)
    response = await api.get("/v1/admin/employer-requests", headers=await login.headers(user))
    assert response.status_code == 403


async def test_each_test_starts_with_no_made_up_people(db):
    # the people made in the tests above were rolled back with their transactions
    made_up = select(func.count()).select_from(User).where(User.email.like("%@example.test"))
    assert await db.scalar(made_up) == 0
