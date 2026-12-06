"""A flat for sale shows its price per m² next to the price (CORE-061)."""

from app.models import Listing


def flat(**fields: object) -> Listing:
    return Listing(**{"price": 180_000, "price_kind": "fixed", "attributes": {"area": 75}, **fields})


def test_a_sale_with_an_area_has_a_price_per_metre():
    assert flat().price_per_square_metre == 2400


def test_no_figure_where_it_would_mislead():
    assert flat(price_period="month", price=900).price_per_square_metre is None  # a rent
    assert flat(price_kind="negotiable", price=None).price_per_square_metre is None
    assert flat(attributes={}).price_per_square_metre is None
    assert flat(attributes={"area": 0}).price_per_square_metre is None
    assert flat(attributes={"area": True}).price_per_square_metre is None
