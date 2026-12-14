"""Tier 2/3 filters and service params in the query string (spec §5).

The parser drops unknown keys and values and builds a canonical query string: keys sorted, values
sorted, defaults omitted. When the incoming query differs from the canonical one the page answers
with a permanent redirect, so every filter combination has exactly one URL.
"""

from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from urllib.parse import quote

from app.core.sections import is_jobs_section, is_services_section
from app.models.listing import SELLERS
from app.search.text import normalize

# yes/no filters of jobs; "no_cv": the vacancy takes an application without a CV
BOOL_KEYS = ("housing", "no_experience", "no_language", "no_cv")
# yes/no filters of services: the seller is rated 4+, the provider takes urgent jobs
SERVICE_KEYS = ("rated", "urgent")
SCHEDULES = ("full", "part", "weekends", "shifts")
CONTRACTS = ("fijo_discontinuo", "indefinido", "temporal")
# the "new" switch is 3 days; the drivers' search also offers today, a week, two weeks and a month
POSTED_DAYS = {"1d": 1, "3d": 3, "7d": 7, "15d": 15, "30d": 30}
RADII = (10, 25, 50, 100, 200)
# "distance": nearest first, from the town searched in (no town: the default order)
SORTS = ("new", "old", "relevance", "salary", "price_asc", "price_desc", "distance")
# an explicit sort order: paid ads are not pushed on top of it; so is any "<number attribute>_asc|_desc"
EXPLICIT_SORTS = ("old", "salary", "price_asc", "price_desc", "distance")
SORT_DIRECTIONS = ("_asc", "_desc")


def attr_sort(sort: str | None) -> tuple[str, bool] | None:
    """'area_desc' -> ('area', descending=True): sorting by a number attribute of the section."""
    for direction in SORT_DIRECTIONS:
        if sort and sort.endswith(direction) and sort[: -len(direction)] != "price":
            return sort[: -len(direction)], direction == "_desc"
    return None


def is_explicit_sort(sort: str) -> bool:
    return sort in EXPLICIT_SORTS or attr_sort(sort) is not None


MAX_PAGE = 100
MAX_Q = 200
# several kinds chosen at once ("cars and motorbikes"): their Spanish slugs, each checked by the search;
# the cap only stops abuse, it is above any section's count of kinds (jobs have 150)
MAX_KINDS = 300
MAX_KIND_LEN = 120


MAX_NUMBER = 100_000_000  # a price, a year, kilometres: anything bigger is a typo

Range = tuple[int | None, int | None]  # "from" and "to", either may be open


@dataclass(frozen=True)
class SectionRules:
    """Which filters a section has. The only place that knows jobs differ from other sections: a job has
    a salary, housing, "no experience", a schedule and a contract; a car, a flat or a sofa has a price.
    The whole-board search (no section) mixes both and keeps the job filters. Services also filter by the
    seller's rating and by urgent jobs."""

    jobs: bool = True
    price: bool = False
    services: bool = False

    @classmethod
    def for_section(cls, section_key: str | None) -> "SectionRules":
        jobs = is_jobs_section(section_key)
        services = is_services_section(section_key)
        return cls(jobs=jobs or section_key is None, price=not jobs, services=services)


ANY_SECTION = SectionRules()  # the parser's default: job filters on, no price


@dataclass(frozen=True)
class AttrSpec:
    key: str
    type: str  # bool | enum | multi_enum | int_range | int
    options: tuple[str, ...]
    match_all: bool = False  # several chosen values: all must match (AND), not any (OR)


@dataclass
class Filters:
    q: str | None = None
    salary_min: int | None = None
    housing: bool = False
    no_language: bool = False
    no_experience: bool = False
    no_cv: bool = False
    schedule: tuple[str, ...] = ()
    contract: tuple[str, ...] = ()
    posted: str | None = None
    radius: int | None = None
    seller: str | None = None  # "pro" | "private": who sells, in every section
    rated: bool = False
    urgent: bool = False
    # several kinds of the section at once, by Spanish slug (one kind alone lives in the path)
    kinds: tuple[str, ...] = ()
    attrs: dict[str, tuple[str, ...] | bool] = field(default_factory=dict)
    # "from–to" filters: "price" and the number attributes as "a.year", "a.km"
    ranges: dict[str, Range] = field(default_factory=dict)
    sort: str | None = None  # None = default: relevance with q, otherwise new
    page: int = 1

    @property
    def effective_sort(self) -> str:
        return self.sort or ("relevance" if self.q else "new")

    def without(self, *groups: str) -> "Filters":
        """Copy with some filter groups removed (relaxations, disjunctive facets)."""
        copy = Filters(**{**self.__dict__, "attrs": dict(self.attrs), "ranges": dict(self.ranges)})
        for group in groups:
            if group == "attrs":
                copy.attrs = {}
                copy.ranges = {k: v for k, v in copy.ranges.items() if not k.startswith("a.")}
            elif group.startswith("a.") or group == "price":
                copy.attrs.pop(group[2:], None)
                copy.ranges.pop(group, None)
            elif group in BOOL_KEYS or group in SERVICE_KEYS:
                setattr(copy, group, False)
            elif group in {"schedule", "contract", "kinds"}:
                setattr(copy, group, ())
            else:
                setattr(copy, group, None)
        copy.page = 1
        return copy


def _values(raw: str | Iterable[str] | None) -> list[str]:
    if raw is None:
        return []
    items = [raw] if isinstance(raw, str) else list(raw)
    return [v.strip() for item in items for v in item.split(",") if v.strip()]


def parse_range(raw: str | Iterable[str] | None) -> Range | None:
    """From "3000-8000", "2015-" (from) or "-150000" (up to); the ends swapped if given backwards."""
    vals = _values(raw)
    if not vals or "-" not in vals[0]:
        return None
    lo_text, _, hi_text = vals[0].partition("-")

    def number(text: str) -> int | None:
        text = text.strip().replace(" ", "")
        return int(text) if text.isdigit() and int(text) <= MAX_NUMBER else None

    lo, hi = number(lo_text), number(hi_text)
    if lo is None and hi is None:
        return None
    if lo is not None and hi is not None and hi < lo:
        lo, hi = hi, lo
    return lo, hi


def range_text(value: Range) -> str:
    lo, hi = value
    return f"{'' if lo is None else lo}-{'' if hi is None else hi}"


def parse_filters(
    raw: Mapping[str, str | list[str]],
    attr_specs: Mapping[str, AttrSpec] | None = None,
    radius_allowed: bool = False,
    rules: SectionRules = ANY_SECTION,
) -> Filters:
    specs = attr_specs or {}
    f = Filters()

    if q := " ".join(" ".join(_values(raw.get("q"))).split())[:MAX_Q].strip():
        f.q = q
    # salary, housing, "no experience", schedule, contract: things a job has and a car does not
    if rules.jobs:
        if (vals := _values(raw.get("salary_min"))) and vals[0].isdigit() and 0 < int(vals[0]) <= 100_000:
            f.salary_min = int(vals[0])
        for key in BOOL_KEYS:
            setattr(f, key, "1" in _values(raw.get(key)))
        f.schedule = tuple(sorted({v for v in _values(raw.get("schedule")) if v in SCHEDULES}))
        f.contract = tuple(sorted({v for v in _values(raw.get("contract")) if v in CONTRACTS}))
    # only the form here; which kinds exist is the search's to check (the categories are in the database)
    f.kinds = tuple(sorted({v for v in _values(raw.get("kinds")) if len(v) <= MAX_KIND_LEN}))[:MAX_KINDS]
    if (vals := _values(raw.get("posted"))) and vals[0] in POSTED_DAYS:
        f.posted = vals[0]
    # a business or a private person sells things; a job always has an employer behind it
    if rules.price and (vals := _values(raw.get("seller"))) and vals[0] in SELLERS:
        f.seller = vals[0]
    if rules.services:
        for key in SERVICE_KEYS:
            setattr(f, key, "1" in _values(raw.get(key)))
    if (
        radius_allowed
        and (vals := _values(raw.get("radius")))
        and vals[0].isdigit()
        and int(vals[0]) in RADII
    ):
        f.radius = int(vals[0])
    by_attr = attr_sort(vals[0]) if (vals := _values(raw.get("sort"))) else None
    # "nearest" needs a town to measure from (the same condition as the radius): without one it is dropped,
    # so the default order (paid ads first, relevance for a text) comes back
    if vals and vals[0] == "distance" and not radius_allowed:
        vals = []
    if vals and (vals[0] in SORTS or (by_attr and getattr(specs.get(by_attr[0]), "type", None) == "int")):
        default = "relevance" if f.q else "new"
        f.sort = None if vals[0] == default else vals[0]
    if (vals := _values(raw.get("page"))) and vals[0].isdigit():
        f.page = max(1, min(int(vals[0]), MAX_PAGE))
    # jobs have a salary, not a price
    if rules.price and (price := parse_range(raw.get("price"))):
        f.ranges["price"] = price

    # tier 3: a.<key>, only for attributes of the selected category
    for name, value in raw.items():
        if not name.startswith("a.") or (spec := specs.get(name[2:])) is None:
            continue
        vals = _values(value)
        if spec.type == "bool":
            if "1" in vals:
                f.attrs[spec.key] = True
        elif spec.type in {"enum", "multi_enum"}:
            chosen = tuple(sorted({v for v in vals if v in spec.options}))
            if chosen:
                f.attrs[spec.key] = chosen
        elif spec.type == "int" and (bounds := parse_range(value)):
            f.ranges[name] = bounds
    return f


def canonical_query(f: Filters) -> str:
    pairs: list[tuple[str, str]] = []
    for key, value in sorted(f.attrs.items()):
        pairs.append((f"a.{key}", "1" if value is True else ",".join(value)))  # type: ignore[arg-type]
    pairs += [(key, "1") for key in (*BOOL_KEYS, *SERVICE_KEYS) if getattr(f, key)]
    if f.schedule:
        pairs.append(("schedule", ",".join(f.schedule)))
    if f.contract:
        pairs.append(("contract", ",".join(f.contract)))
    if f.kinds:
        pairs.append(("kinds", ",".join(f.kinds)))
    if f.posted:
        pairs.append(("posted", f.posted))
    if f.radius:
        pairs.append(("radius", str(f.radius)))
    if f.seller:
        pairs.append(("seller", f.seller))
    if f.salary_min:
        pairs.append(("salary_min", str(f.salary_min)))
    pairs += [(key, range_text(value)) for key, value in f.ranges.items()]
    if f.q:
        pairs.append(("q", f.q))
    if f.sort:
        pairs.append(("sort", f.sort))
    if f.page > 1:
        pairs.append(("page", str(f.page)))
    pairs.sort(key=lambda kv: kv[0])
    return "&".join(f"{k}={quote(v, safe=',')}" for k, v in pairs)


def cache_params(f: Filters) -> dict[str, object]:
    """Stable dict for cache keys (page and sort don't change facet counts)."""
    return {
        **{k: v for k, v in f.__dict__.items() if k not in {"page", "sort", "attrs", "q"}},
        "q": normalize(f.q) if f.q else None,
        "attrs": {k: v for k, v in sorted(f.attrs.items())},
        "ranges": {k: v for k, v in sorted(f.ranges.items())},
    }
