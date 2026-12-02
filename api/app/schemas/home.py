from pydantic import BaseModel, Field

from app.schemas.company import CompanyCard
from app.schemas.listing import ListingCard


class HomeTotals(BaseModel):
    listings: int
    today: int = Field(description="published in the last 24 hours")
    sections: int


class HomeSection(BaseModel):
    key: str
    slug: str
    name: str
    count: int
    categories: list[dict[str, str]] = Field(description="a few category names shown under the section")


class HomeStrip(BaseModel):
    """The newest ads of one section, for sections flagged home_strip in the taxonomy."""

    key: str
    slug: str
    name: str
    listings: list[ListingCard]


class HomeOut(BaseModel):
    totals: HomeTotals
    sections: list[HomeSection]
    fresh: list[ListingCard]
    strips: list[HomeStrip] = Field(
        default_factory=list, description="sections with their own row; empty ones left out"
    )
    top: list[ListingCard] = Field(
        default_factory=list, description="paid TOP ads, in random order; marked as advertising on the page"
    )
    companies: list[CompanyCard] = Field(
        default_factory=list, description="firms in the catalogue's order: paid, then verified, then recent"
    )
