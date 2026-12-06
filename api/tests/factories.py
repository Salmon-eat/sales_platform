"""Made-up rows for database tests: the smallest valid section, category, ad and firm.

Each helper fills only what the schema requires, so a test states exactly what it cares about."""

from datetime import UTC, datetime
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Category, Company, Listing, Section, User

# the database insists on a name and a slug in every language of the original four
LANGS = ("es", "en", "uk", "ru")


def everywhere(text: str) -> dict[str, str]:
    return dict.fromkeys(LANGS, text)


class Make:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.count = 0
        self._category: Category | None = None

    def _next(self) -> int:
        self.count += 1
        return self.count

    async def _add[T](self, row: T) -> T:
        self.db.add(row)
        await self.db.flush()
        return row

    async def category(self) -> Category:
        """A category in a section of things for sale (not jobs), shared by the test's ads."""
        if self._category is None:
            n = self._next()
            section = await self._add(
                Section(key=f"test-goods-{n}", slug=everywhere(f"test-goods-{n}"), name=everywhere("Goods"))
            )
            self._category = await self._add(
                Category(
                    section_id=section.id, slug=everywhere(f"test-thing-{n}"), name=everywhere("Thing")
                )
            )
        return self._category

    async def listing(self, owner: User | None, status: str = "active", **fields: Any) -> Listing:
        category = await self.category()
        fields.setdefault("contact", {"phone": "+34600000000"})
        if status == "active":
            fields.setdefault("published_at", datetime.now(UTC))
        return await self._add(
            Listing(
                section_id=category.section_id,
                category_id=category.id,
                location_scope="spain_wide",
                status=status,
                original_lang="es",
                source="private",
                owner_id=owner.id if owner else None,
                **fields,
            )
        )

    async def company(self, owner: User, status: str = "active", **fields: Any) -> Company:
        n = self._next()
        fields.setdefault("phone", "+34600000001")
        return await self._add(
            Company(owner_id=owner.id, name=f"Firm {n}", slug=f"firm-{n}", status=status, **fields)
        )
