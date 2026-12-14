import base64
import binascii
from math import ceil
from typing import Generic, TypeVar

from pydantic import BaseModel, computed_field

from app.models.i18n import LANGS, Lang  # noqa: F401  (re-exported: routes and schemas import them from here)

T = TypeVar("T")


def base64_file(value: object, max_bytes: int) -> bytes:
    """A file sent inside JSON as base64 (a CV, a photo of the work), decoded; too long a text is refused
    before decoding. The caller's service checks what the bytes really are."""
    # base64 is 4 characters for every 3 bytes, plus padding
    if not isinstance(value, str):
        raise ValueError("invalid file")
    if len(value) > (max_bytes + 2) // 3 * 4:
        raise ValueError("file_too_large")
    try:
        return base64.b64decode(value, validate=True)
    except binascii.Error as exc:
        raise ValueError("invalid file") from exc


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    per_page: int

    @computed_field  # type: ignore[prop-decorator]
    @property
    def pages(self) -> int:
        return ceil(self.total / self.per_page) if self.total else 0
