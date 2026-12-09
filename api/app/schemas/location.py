from pydantic import BaseModel


class LocationRef(BaseModel):
    level: str
    slug: str
    name: str
    # the posting form picks a town by id; filters and links use the slug
    id: int | None = None


class PostalPlace(LocationRef):
    """A municipality found by a postal code; the province tells apart towns that share a code."""

    province: str | None = None


class PlaceCount(LocationRef):
    """A place with active ads, and how many."""

    count: int
    province: str | None = None


class PlacesWithAds(BaseModel):
    provinces: list[PlaceCount]
    towns: list[PlaceCount]
    villages: list[PlaceCount]
    spain_wide: int


class LocationOut(BaseModel):
    id: int
    level: str
    slug: str
    name: str
    ine_code: str | None
    population: int | None
    lat: float | None
    lon: float | None
    parents: list[LocationRef]


class AdminLocation(BaseModel):
    id: int
    level: str
    slug: str
    ine_code: str | None
    names: dict[str, str]
    aliases: list[str]
    population: int | None
    lat: float | None
    lon: float | None
    parent_name: str | None
