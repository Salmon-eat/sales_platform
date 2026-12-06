"""The team can take an abusive review down and bring it back; readers and the rating follow."""

from sqlalchemy import select

from app.models import AuditEntry, SellerReview, UserRole


async def seller_with_reviews(db, login):
    seller, fair, rude = await login.user(), await login.user(), await login.user()
    kept = SellerReview(seller_id=seller.id, author_id=fair.id, rating=5, text="Quick and honest")
    abusive = SellerReview(seller_id=seller.id, author_id=rude.id, rating=1, text="(insults)")
    db.add_all([kept, abusive])
    await db.flush()
    return seller, kept, abusive


async def test_a_hidden_review_leaves_the_page_and_the_rating_and_can_come_back(api, db, login):
    seller, kept, abusive = await seller_with_reviews(db, login)
    manager = await login.headers(await login.user(UserRole.MANAGER))

    assert (await api.post(f"/v1/admin/reviews/{abusive.id}/hide", headers=manager)).status_code == 204
    page = (await api.get(f"/v1/sellers/{seller.id}")).json()
    assert [r["id"] for r in page["reviews"]] == [kept.id]
    assert (page["rating"], page["reviews_count"]) == (5.0, 1)

    hidden = (await api.get("/v1/admin/reviews", params={"hidden": "true"}, headers=manager)).json()
    assert [r["id"] for r in hidden["items"]] == [abusive.id]

    assert (await api.post(f"/v1/admin/reviews/{abusive.id}/show", headers=manager)).status_code == 204
    page = (await api.get(f"/v1/sellers/{seller.id}")).json()
    assert page["reviews_count"] == 2


async def test_hiding_is_journalled(api, db, login):
    _, _, abusive = await seller_with_reviews(db, login)
    manager = await login.user(UserRole.MANAGER)
    await api.post(f"/v1/admin/reviews/{abusive.id}/hide", headers=await login.headers(manager))
    [entry] = list(await db.scalars(select(AuditEntry)))
    assert (entry.actor_id, entry.route, entry.target) == (
        manager.id,
        "/admin/reviews/{review_id}/hide",
        {"review_id": abusive.id},
    )


async def test_an_unknown_review_is_not_found(api, login):
    manager = await login.headers(await login.user(UserRole.MANAGER))
    assert (await api.post("/v1/admin/reviews/999999/hide", headers=manager)).status_code == 404


async def test_removing_a_hidden_review_and_writing_again_keeps_it_hidden(api, db, login, make):
    from app.services import reviews

    seller, author = await login.user(), await login.user()
    await make.chat(author, await make.listing(seller))  # writing to the seller allows a review
    review = await reviews.leave(db, author, seller.id, 1, "(insults)", None)
    await reviews.set_hidden(db, review.id, True)

    await reviews.remove(db, author, seller.id)
    again = await reviews.leave(db, author, seller.id, 1, "(the same insults)", None)

    assert again.id == review.id and again.is_hidden
    assert (await api.get(f"/v1/sellers/{seller.id}")).json()["reviews_count"] == 0


async def test_a_withdrawn_hidden_review_cannot_be_shown_and_leaves_the_authors_list(api, db, login, make):
    from app.services import reviews

    seller, author = await login.user(), await login.user()
    await make.chat(author, await make.listing(seller))
    review = await reviews.leave(db, author, seller.id, 1, "", None)  # a rating without text is allowed
    await reviews.set_hidden(db, review.id, True)
    await reviews.remove(db, author, seller.id)

    manager = await login.headers(await login.user(UserRole.MANAGER))
    response = await api.post(f"/v1/admin/reviews/{review.id}/show", headers=manager)
    assert (response.status_code, response.json()["detail"]) == (409, "withdrawn")
    assert await reviews.written_by(db, author) == []
    assert (await api.get(f"/v1/sellers/{seller.id}")).json()["reviews_count"] == 0

    # writing again brings it back for the author, still hidden by the team
    await reviews.leave(db, author, seller.id, 2, "Second try", None)
    assert [r["id"] for r in await reviews.written_by(db, author)] == [review.id]
    assert (await api.get(f"/v1/sellers/{seller.id}")).json()["reviews_count"] == 0

