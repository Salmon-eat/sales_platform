"""Moving ads to a new category when an old one is split (Motor: "Remolques y caravanas" became
"Remolques y semirremolques" + "Caravanas y autocaravanas").

Only clear cases move: a title that names the new kind and nothing that points back at the old one.
The rest stays put and is listed for a person to check, since a wrong move hides an ad from its buyers.
The search index follows the ad's category by a database trigger, so only category_id changes.
"""

from dataclasses import dataclass, field

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


@dataclass(frozen=True)
class Split:
    """Ads of `source` whose title has one of `words` go to `target`, unless it also has a `doubt` word."""

    source: str  # Spanish slug of the category the ads are in now
    target: str  # Spanish slug of the category they move to
    words: tuple[str, ...]
    doubt: tuple[str, ...] = ()


@dataclass
class MoveReport:
    moved: list[int] = field(default_factory=list)
    unsure: list[int] = field(default_factory=list)  # name both kinds: left for a person to check


# Postgres word boundaries (\m \M): "portacaravanas" is a trailer, not a caravan
def _pattern(words: tuple[str, ...]) -> str:
    return r"\m(" + "|".join(words) + r")\M"


async def _category_id(db: AsyncSession, slug: str) -> int:
    found = await db.scalar(text("SELECT id FROM categories WHERE slug->>'es' = :slug"), {"slug": slug})
    if found is None:
        raise LookupError(f"no category with the Spanish slug {slug!r}; run seed-taxonomy first")
    return found


async def move_listings(db: AsyncSession, split: Split, *, apply: bool) -> MoveReport:
    """Find (and with apply=True move) the ads of a split category; titles in any language count."""
    source, target = await _category_id(db, split.source), await _category_id(db, split.target)
    rows = await db.execute(
        text(
            """
            SELECT l.id,
                   bool_or(t.title ~* :doubt) AS unsure
            FROM listings l JOIN listing_translations t ON t.listing_id = l.id
            WHERE l.category_id = :source
            GROUP BY l.id
            HAVING bool_or(t.title ~* :words)
            ORDER BY l.id
            """
        ),
        {
            "source": source,
            "words": _pattern(split.words),
            # a pattern that matches nothing when there are no doubt words
            "doubt": _pattern(split.doubt) if split.doubt else r"(?!)",
        },
    )
    report = MoveReport()
    for listing_id, unsure in rows:
        (report.unsure if unsure else report.moved).append(listing_id)
    if apply and report.moved:
        # an ad moved elsewhere meanwhile (by its owner, a moderator) keeps that choice
        done = await db.scalars(
            text(
                "UPDATE listings SET category_id = :target"
                " WHERE id = ANY(:ids) AND category_id = :source RETURNING id"
            ),
            {"target": target, "source": source, "ids": report.moved},
        )
        report.moved = sorted(done.all())
        await db.commit()
    return report


# the splits done so far; a later one is one more entry here
SPLITS: dict[str, Split] = {
    "caravanas": Split(
        source="remolques",
        target="caravanas-y-autocaravanas",
        words=("caravanas?", "autocaravanas?", "camper", "campers", "motorhome", "roulotte"),
        doubt=("remolques?", "semirremolques?", "plataformas?", "portacaravanas"),
    ),
}
