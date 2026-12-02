from types import SimpleNamespace

from app.services.attributes import required_keys
from app.services.listing_rules import AttributeSpec, validate_attributes


def _category(*keys: str) -> SimpleNamespace:
    return SimpleNamespace(required_attributes=list(keys))


def test_a_profession_also_needs_what_its_sector_needs() -> None:
    assert required_keys(_category("brand"), _category("year")) == {"brand", "year"}
    assert required_keys(_category(), None) == set()


def test_a_missing_required_field_is_reported_by_its_key() -> None:
    specs = [
        AttributeSpec("year", "int", (), True),
        AttributeSpec("itv", "bool", (), False),
    ]
    _, errors = validate_attributes(specs, {"itv": True})
    assert errors == ["attr_required:year"]
    clean, errors = validate_attributes(specs, {"year": 2016})
    assert errors == [] and clean == {"year": 2016}
