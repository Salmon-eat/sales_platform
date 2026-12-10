"""A list of reviews names every author and seller with one query, however long the list is."""

from datetime import UTC, datetime

from sqlalchemy import event

from app.models import SellerReview
from app.services import reviews


def count_queries(db) -> list[object]:
    seen: list[object] = []
    event.listen(db.sync_session, "do_orm_execute", seen.append)
    return seen


async def test_each_review_keeps_its_own_names_and_the_list_costs_the_same(db, login):
    seller = await login.user()
    named = await login.user(name="Ana")
    no_name = await login.user(name=None, email="pepe@example.test")
    gone = await login.user(deleted_at=datetime.now(UTC))
    db.add_all(
        [
            SellerReview(seller_id=seller.id, author_id=named.id, rating=5),
            SellerReview(seller_id=seller.id, author_id=no_name.id, rating=4),
            SellerReview(seller_id=seller.id, author_id=gone.id, rating=3),
        ]
    )
    await db.commit()
    rows = sorted(await reviews.about(db, seller.id), key=lambda r: r["rating"], reverse=True)
    assert [r["author_name"] for r in rows] == ["Ana", "pepe", "—"]
    assert {r["seller_name"] for r in rows} == {seller.name}

    db.expunge_all()  # names come from the database, not from users this test still holds
    queries = count_queries(db)
    await reviews.about(db, seller.id, limit=1)
    short = len(queries)
    db.expunge_all()
    queries.clear()
    await reviews.about(db, seller.id)
    assert len(queries) == short == 2


async def test_no_reviews_need_no_names(db):
    assert await reviews.as_dicts(db, []) == []
