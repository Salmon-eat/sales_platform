"""SearchBackend contract. The API and pages depend only on this module, so the Postgres implementation
can be replaced by Meilisearch (spec §1: after ~50k active listings or facets p95 > 300 ms)."""

from dataclasses import dataclass, field
from typing import Protocol

from app.search.params import AttrSpec, Filters, SectionRules


@dataclass(frozen=True)
class PlaceRef:
    id: int
    level: str  # municipio | provincia | comunidad
    slug: str
    lat: float | None = None
    lon: float | None = None
    parent_id: int | None = None


@dataclass(frozen=True)
class Near:
    """Around the visitor's own spot: only ads whose author published a pin (app.services.listing_point).
    The spot comes in a request body and lives as long as the request; nothing stores or logs it."""

    lat: float
    lon: float
    radius_m: int


@dataclass
class SearchQuery:
    lang: str
    section_id: int | None
    category_ids: tuple[int, ...]  # the chosen category + its children
    place: PlaceRef | None
    filters: Filters
    attr_specs: dict[str, AttrSpec] = field(default_factory=dict)
    per_page: int = 20
    # which filters this section has: the job ones, a price (see SectionRules)
    rules: SectionRules = field(default_factory=SectionRules)
    # Fuzzy (trigram) matching scans every ad, which gets slow with thousands of them. The caller turns
    # it off for the first attempt and enables it only when the plain search and the spelling correction
    # both return almost nothing.
    allow_fuzzy: bool = True
    # Saved-search alerts read "what is new since id N": they need plain id order, without the pinned
    # and paid ads first and without trusting the publication date to follow the id.
    newest_id_first: bool = False
    # "near me": replaces the place; nearest first
    near: Near | None = None


@dataclass
class Hit:
    listing_id: int
    distance_km: float | None = None


@dataclass
class SearchPage:
    hits: list[Hit]
    total: int
    used_fuzzy: bool = False  # FTS found < 5, trigram similarity was added
    # of the ads on this page, how many contain the typed words themselves rather than matching only
    # through the words of their category ("пилосос" (vacuum cleaner) -> every ad in "Home & Garden")
    own_words: int = 0


@dataclass
class Bucket:
    value: str
    count: int


@dataclass
class FacetResult:
    total: int
    groups: dict[str, list[Bucket]]  # tier 2/3: "housing", "schedule", "a.trailer_type", "radius", ...
    categories: list[Bucket]  # category id -> count (tier 1, without the category filter)
    places: list[Bucket]  # municipality id -> count (tier 1, without the location filter)
    spain_wide: int = 0
    # "from–to" filters ("price", "a.year"): the lowest and highest value the other filters leave
    ranges: dict[str, tuple[int | None, int | None]] = field(default_factory=dict)


class SearchBackend(Protocol):
    async def search(self, query: SearchQuery) -> SearchPage: ...

    async def facets(self, query: SearchQuery) -> FacetResult: ...

    async def count(self, query: SearchQuery) -> int: ...
