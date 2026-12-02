"""Spanish postal codes -> municipalities, from the GeoNames postal data (CC BY 4.0).

Each GeoNames row names a code, a place and, for almost every row, the 5-digit INE municipality code,
the same code our municipalities are keyed by. Rows without it (PO boxes, some villages) are matched
by the place name inside the code's province: the first two digits of a Spanish postal code are the
INE province number. A row that matches nothing is reported and skipped, never guessed.

The table is derived data, so every import replaces it completely.
"""

import io
import zipfile
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.importers.locations import RAW_DIR, Log, ensure_sources, norm
from app.models import Location, PostalCode

SOURCES = {
    # the postal export shares its file name with the places dump, so it gets a name of its own here
    "geonames_postal": ("ES_postal.zip", "https://download.geonames.org/export/zip/ES.zip"),
}


@dataclass(frozen=True)
class PostalRow:
    code: str
    place: str
    ine_code: str  # empty when GeoNames does not give one

    @property
    def province(self) -> str:
        return self.code[:2]


@dataclass
class Municipalities:
    """What a postal row can be matched against."""

    by_ine: dict[str, int]  # INE code -> municipality id
    by_name: dict[tuple[str, str], set[int]]  # (province, normalized name) -> municipality ids


@dataclass
class PostalReport:
    codes: int = 0
    shared: list[str] = field(default_factory=list)  # codes used by more than one municipality
    matched_by_name: list[str] = field(default_factory=list)
    unmatched: list[str] = field(default_factory=list)


def read_postal_rows(path: Path) -> list[PostalRow]:
    rows = []
    with zipfile.ZipFile(path) as z, z.open("ES.txt") as fh:
        for line in io.TextIOWrapper(fh, encoding="utf-8"):
            c = line.rstrip("\n").split("\t")
            if len(c) < 9:
                continue
            code, place, ine_code = c[1].strip(), c[2].strip(), c[8].strip()
            if len(code) != 5 or not code.isdigit():
                continue
            valid_ine = len(ine_code) == 5 and ine_code.isdigit()
            rows.append(PostalRow(code, place, ine_code if valid_ine else ""))
    return rows


def match_postal_rows(
    rows: list[PostalRow], towns: Municipalities, report: PostalReport
) -> dict[str, set[int]]:
    """Postal code -> municipality ids.

    The INE code decides. A place name is used only for a code that no row gives an INE code for, and
    only when the name points to a single municipality of the province. When the names of one code
    still lead to different towns, the towns that own the neighbouring codes (same first four digits)
    win: codes are handed out by area, and hamlets share their names across a province.
    """
    result: dict[str, set[int]] = defaultdict(set)
    for row in rows:
        if row.ine_code in towns.by_ine:
            result[row.code].add(towns.by_ine[row.ine_code])
    neighbours: dict[str, set[int]] = defaultdict(set)
    for code, ids in result.items():
        neighbours[code[:4]] |= ids

    by_name: dict[str, set[int]] = defaultdict(set)
    for row in rows:
        if row.code in result:
            continue
        found = towns.by_name.get((row.province, norm(row.place)), set())
        if len(found) == 1:
            by_name[row.code] |= found
            report.matched_by_name.append(f"{row.code} {row.place}")
        else:
            report.unmatched.append(f"{row.code} {row.place}")
    for code, ids in by_name.items():
        result[code] = (ids & neighbours[code[:4]]) or ids

    report.codes = len(result)
    report.shared = sorted(code for code, ids in result.items() if len(ids) > 1)
    return result


async def load_municipalities(session: AsyncSession) -> Municipalities:
    """Municipalities by INE code and by every name they are known under, villages included."""
    by_ine: dict[str, int] = {}
    by_name: dict[tuple[str, str], set[int]] = defaultdict(set)

    def add_names(town_id: int, province: str, names: dict[str, str], aliases: list[str]) -> None:
        for name in [*names.values(), *aliases]:
            by_name[(province, norm(name))].add(town_id)

    towns = await session.execute(
        select(Location.id, Location.ine_code, Location.names, Location.aliases).where(
            Location.level == "municipio"
        )
    )
    for town_id, ine_code, names, aliases in towns:
        by_ine[ine_code] = town_id
        add_names(town_id, ine_code[:2], names, aliases)

    # a village name leads to the municipality it belongs to
    parent = aliased(Location)
    villages = await session.execute(
        select(parent.id, parent.ine_code, Location.names, Location.aliases)
        .join(parent, Location.parent_id == parent.id)
        .where(Location.level == "localidad", parent.level == "municipio")
    )
    for town_id, ine_code, names, aliases in villages:
        add_names(town_id, ine_code[:2], names, aliases)
    return Municipalities(by_ine, by_name)


async def import_postal_codes(
    session: AsyncSession,
    raw_dir: Path = RAW_DIR,
    download: bool = False,
    log: Log = print,
) -> PostalReport:
    report = PostalReport()
    paths = ensure_sources(raw_dir, download, log, SOURCES)
    log("reading GeoNames postal codes")
    rows = read_postal_rows(paths["geonames_postal"])
    matched = match_postal_rows(rows, await load_municipalities(session), report)

    values = [{"code": code, "location_id": town_id} for code, ids in matched.items() for town_id in ids]
    await session.execute(delete(PostalCode))
    for start in range(0, len(values), 1000):
        await session.execute(insert(PostalCode), values[start : start + 1000])
    await session.commit()
    return report
