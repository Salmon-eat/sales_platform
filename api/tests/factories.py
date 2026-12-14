"""Made-up rows for database tests: the smallest valid section, category, ad and firm.

Each helper fills only what the schema requires, so a test states exactly what it cares about."""

from datetime import UTC, datetime
from typing import Any

from geoalchemy2.elements import WKTElement
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.sections import JOBS_SECTION
from app.models import (
    Application,
    Category,
    Company,
    Conversation,
    ConversationMessage,
    Listing,
    ListingTranslation,
    Location,
    Order,
    SavedSearch,
    Section,
    User,
)
from app.models.i18n import LANGS


def everywhere(text: str) -> dict[str, str]:
    """The same text in every site language: the database and the address builder need them all."""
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
                Category(section_id=section.id, slug=everywhere(f"test-thing-{n}"), name=everywhere("Thing"))
            )
        return self._category

    async def profession(self) -> Category:
        """A profession in the jobs section (the section itself is made if the database has none)."""
        n = self._next()
        section = await self.db.scalar(select(Section).where(Section.key == JOBS_SECTION))
        if section is None:
            section = await self._add(
                Section(key=JOBS_SECTION, slug=everywhere(JOBS_SECTION), name=everywhere("Empleo"))
            )
        return await self._add(
            Category(section_id=section.id, slug=everywhere(f"test-job-{n}"), name=everywhere(f"Driver {n}"))
        )

    async def province(self) -> Location:
        n = self._next()
        return await self._add(
            Location(
                level="provincia",
                slug=f"provincia-test-{n}",
                ine_code=f"9{n % 10}",  # province codes are two digits; 9x is unused in Spain
                names=everywhere(f"Province {n}"),
            )
        )

    async def town(self, lat: float, lon: float) -> Location:
        """A municipality with its own point, in a made-up province."""
        province = await self.province()
        n = self._next()
        return await self._add(
            Location(
                level="municipio",
                slug=f"town-test-{n}",
                ine_code=f"{province.ine_code}{n:03d}",
                names=everywhere(f"Town {n}"),
                parent_id=province.id,
                geog=WKTElement(f"POINT({lon} {lat})", srid=4326),
            )
        )

    async def listing(
        self, owner: User | None, status: str = "active", category: Category | None = None, **fields: Any
    ) -> Listing:
        category = category or await self.category()
        fields.setdefault("contact", {"phone": "+34600000000"})
        fields.setdefault("location_scope", "spain_wide")
        fields.setdefault("source", "private")
        if status == "active":
            fields.setdefault("published_at", datetime.now(UTC))
        listing = await self._add(
            Listing(
                section_id=category.section_id,
                category_id=category.id,
                status=status,
                original_lang="es",
                owner_id=owner.id if owner else None,
                **fields,
            )
        )
        # every ad has its text in the language it was written in; cards and pages read it
        await self._add(
            ListingTranslation(
                listing_id=listing.id, lang="es", title="Test ad", description="A test ad", slug="test-ad"
            )
        )
        return listing

    async def company(self, owner: User, status: str = "active", **fields: Any) -> Company:
        n = self._next()
        fields.setdefault("phone", "+34600000001")
        return await self._add(
            Company(owner_id=owner.id, name=f"Firm {n}", slug=f"firm-{n}", status=status, **fields)
        )

    async def chat(self, buyer: User, listing: Listing, text: str = "Is it still for sale?") -> Conversation:
        chat = await self._add(
            Conversation(listing_id=listing.id, buyer_id=buyer.id, seller_id=listing.owner_id)
        )
        await self._add(ConversationMessage(conversation_id=chat.id, sender_id=buyer.id, text=text))
        return chat

    async def application(self, listing: Listing, candidate: User | None = None) -> Application:
        """Somebody answered the ad (a vacancy the owner posted)."""
        return await self._add(
            Application(
                listing_id=listing.id,
                user_id=candidate.id if candidate else None,
                name="Ana Candidate",
                phone="+34600000002",
                messenger="phone",
                lang="es",
                consent_at=datetime.now(UTC),
                consent_version="test",
            )
        )

    async def order(self, buyer: User, listing: Listing) -> Order:
        return await self._add(Order(user_id=buyer.id, listing_id=listing.id, product="bump", amount=199))

    async def search(self, owner: User) -> SavedSearch:
        return await self._add(SavedSearch(user_id=owner.id, title="Vans in Madrid"))
