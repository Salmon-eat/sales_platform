"""A flat for sale shows its price per m² next to the price (CORE-061)."""

from app.models import Listing


def flat(**fields: object) -> Listing:
    sale = {"operation": "sale", "area": 75}
    return Listing(**{"price": 180_000, "price_kind": "fixed", "attributes": sale, **fields})


def test_a_sale_with_an_area_has_a_price_per_metre():
    assert flat().price_per_square_metre == 2400


def test_cheap_land_keeps_its_cents():
    land = flat(price=10_000, attributes={"operation": "sale", "area": 30_000})
    assert land.price_per_square_metre == 0.33
    huge = flat(price=4_000, attributes={"operation": "sale", "area": 1_000_000})
    assert huge.price_per_square_metre is None  # never "€0/m²"


def test_no_figure_where_it_would_mislead():
    assert flat(price_period="month", price=900).price_per_square_metre is None  # a rent
    # a holiday let priced as one sum is still not a sale
    assert flat(attributes={"operation": "holiday", "area": 75}).price_per_square_metre is None
    assert flat(price_kind="negotiable", price=None).price_per_square_metre is None
    assert flat(attributes={}).price_per_square_metre is None
    assert flat(attributes={"operation": "sale", "area": 0}).price_per_square_metre is None
    assert flat(attributes={"operation": "sale", "area": True}).price_per_square_metre is None
