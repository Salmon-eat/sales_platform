from pydantic import BaseModel, Field

from app.schemas.common import Lang
from app.schemas.listing import ListingCard


class FacetValue(BaseModel):
    value: str
    count: int
    label: str | None = None


class FacetGroup(BaseModel):
    key: str = Field(description="query key: housing, schedule, a.trailer_type, radius, ...")
    tier: int = Field(description="2 = common filters, 3 = attributes of the selected category")
    label: str | None = None
    type: str = Field(description="bool | multi | single | range")
    values: list[FacetValue]
    # range only: the unit, what the ads on offer span (the inputs' hints) and the chosen ends
    unit: str | None = None
    min: int | None = None
    max: int | None = None
    chosen_from: int | None = None
    chosen_to: int | None = None


class CategoryFacet(BaseModel):
    id: int
    slug: str
    key: str
    name: str
    count: int
    selected: bool


class PlaceFacet(BaseModel):
    slug: str
    name: str
    count: int
    selected: bool


class SelectedCategory(BaseModel):
    id: int
    key: str
    slug: str
    slugs: dict[str, str]
    name: str
    parent: "SelectedCategory | None" = None


class SelectedPlace(BaseModel):
    slug: str
    level: str
    name: str
    parent_slug: str | None = None
    parent_name: str | None = None


class Relaxation(BaseModel):
    kind: str = Field(description="attributes | radius | province | spain")
    count: int
    query: str = Field(description="canonical query string to apply")
    location: str | None = Field(None, description="location slug to apply (None = keep / remove)")
    label_value: str | None = None


class Understood(BaseModel):
    category: SelectedCategory | None
    location: SelectedPlace | None
    rest_q: str
    complete: bool
    # the section the recognised category lives in; the all-site search has no section of its own and
    # cannot build a link to the category page without it
    section_slug: str | None = None


class ListingCardWithDistance(ListingCard):
    distance_km: float | None = None


class CloseEnough(BaseModel):
    """Nothing carries the typed words; these ads come from the category the words belong to."""

    category: str
    section_slug: str | None = None
    category_slug: str | None = None


class MapPin(BaseModel):
    """Where an ad of the page is on the map: only an ad its author pinned on purpose."""

    id: int
    lat: float
    lon: float


NEAR_MIN_M = 100
NEAR_MAX_M = 50_000  # must match NEAR_MAX_M in web/src/lib/near-me.ts


class NearbyIn(BaseModel):
    """ "Near me": the visitor's spot travels in the body, never in a link, a log line or a cache key."""

    lat: float = Field(ge=27, le=44, description="Spain incl. the Canary Islands")
    lon: float = Field(ge=-19, le=5)
    # the offered radii or one the visitor types in km; the cap keeps the search and its map local
    radius_m: int = Field(600, ge=NEAR_MIN_M, le=NEAR_MAX_M)
    lang: Lang = "es"
    section: str | None = Field(None, max_length=50)
    category: str | None = Field(None, max_length=120)
    per_page: int = Field(20, ge=1, le=50)
    # the page's other filters as the list page has them (q, page, housing, a.licence_class...)
    params: dict[str, list[str]] = Field(default_factory=dict, max_length=40)


class SearchResponse(BaseModel):
    items: list[ListingCardWithDistance]
    total: int
    page: int
    per_page: int
    pages: int
    canonical_query: str
    sort: str
    category: SelectedCategory | None
    location: SelectedPlace | None
    categories: list[CategoryFacet]
    # every kind of the section by its Spanish slug, a kind's count including its own kinds, counted as
    # the categories above (without the category filter): a page that shows all its kinds (real estate's
    # 36) counts each of them on any of its pages, without a search per kind
    category_counts: dict[str, int] = {}
    places: list[PlaceFacet]
    spain_wide: int
    facets: list[FacetGroup]
    understood: Understood | None = None
    relaxations: list[Relaxation] = Field(default_factory=list)
    fuzzy: bool = False
    # words repaired against the site's own vocabulary: [["дiвани", "диван"]] ("sofas" typo -> "sofa")
    corrected: list[list[str]] = Field(
        default_factory=list, description="what was searched instead of what was typed"
    )
    # set when no ad on the page carries the typed words: they are all from the category those
    # words belong to, and the page says so
    close_enough: CloseEnough | None = None
    # "near me" only: the page's ads on the map
    pins: list[MapPin] | None = None


class SuggestProfession(BaseModel):
    slug: str
    key: str
    section_key: str
    name: str
    count: int


class SuggestPlace(BaseModel):
    slug: str
    level: str
    name: str
    parent_name: str | None
    count: int


class SuggestCombo(BaseModel):
    category: SuggestProfession
    place: SuggestPlace
    count: int


class SuggestWord(BaseModel):
    """Completion of a partly typed word from the site's vocabulary.

    "ноут" -> "ноутбук" (laptop), with the category it belongs to shown underneath.
    """

    text: str
    category: str
    section: str
    section_slug: str
    category_slug: str
    count: int


class SuggestResponse(BaseModel):
    professions: list[SuggestProfession]
    places: list[SuggestPlace]
    combos: list[SuggestCombo]
    words: list[SuggestWord] = Field(default_factory=list)
