from math import ceil
from typing import Generic, TypeVar

from pydantic import BaseModel, computed_field

from app.models.i18n import LANGS, Lang  # noqa: F401  (re-exported: routes and schemas import them from here)

T = TypeVar("T")


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    per_page: int

    @computed_field  # type: ignore[prop-decorator]
    @property
    def pages(self) -> int:
        return ceil(self.total / self.per_page) if self.total else 0
