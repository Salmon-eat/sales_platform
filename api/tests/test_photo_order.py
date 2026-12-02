import pytest
from fastapi import HTTPException

from app.services.my_listings import photo_order


def test_the_new_order_numbers_photos_from_the_cover() -> None:
    assert photo_order([11, 12, 13], [13, 11, 12]) == {13: 0, 11: 1, 12: 2}


@pytest.mark.parametrize(
    "wanted",
    [
        [11, 12],  # a photo left out (a stale page): refused, not pushed to the end unseen
        [11, 12, 13, 14],  # a photo of another ad
        [11, 11, 12],  # the same photo twice
    ],
)
def test_the_order_must_list_every_photo_once(wanted: list[int]) -> None:
    with pytest.raises(HTTPException) as error:
        photo_order([11, 12, 13], wanted)
    assert error.value.status_code == 422
    assert error.value.detail[0]["msg"] == "photo_order"
