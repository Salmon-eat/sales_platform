"""Spelling correction of typed words against the words in live ads.

Postgres can stem Spanish and English but has no stemmer for Ukrainian or Russian. Instead of a
dictionary per language, we keep a vocabulary of every word that appears in a live ad and match an
unknown word against it by trigrams.

This covers both common cases:
    "дiвани"  (typo, Latin "i")  -> "диван" (sofa)
    "coches"  (other ending)     -> "coche"
and works the same in all four languages, since the vocabulary comes from the content.

A word is only replaced by one that exists in live ads, so a correction always has results.
"""

import logging

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.search import SearchWord
from app.search.text import close_by_edits, normalize, one_alphabet

log = logging.getLogger("bazarcito.spelling")

MIN_LENGTH = 4
# how alike two words must be; trigram similarity, 1.0 is identical
SIMILAR_ENOUGH = 0.42
# a word from a single ad is a weak suggestion; prefer the ones many ads use
CANDIDATES = 5


async def known(session: AsyncSession, words: list[str]) -> set[str]:
    if not words:
        return set()
    rows = await session.scalars(select(SearchWord.word).where(SearchWord.word.in_(words)))
    return set(rows.all())


async def repair(session: AsyncSession, query: str) -> tuple[str, list[tuple[str, str]]]:
    """Returns the query to search with, and what was changed in it.

    Words already in the vocabulary are left as they are: a word that already finds something is
    never corrected.
    """
    words = normalize(query).split()
    if not words:
        return query, []

    # a word mixing two keyboard layouts is converted to one alphabet before the lookup
    one_script = {word: one_alphabet(word) for word in words}
    seen = await known(session, words + [w for w in one_script.values() if w])
    fixed: list[str] = []
    changes: list[tuple[str, str]] = []
    for word in words:
        if word in seen or len(word) < MIN_LENGTH or word.isdigit():
            fixed.append(word)
            continue
        same_script = one_script[word]
        if same_script and same_script in seen:
            fixed.append(same_script)
            changes.append((word, same_script))
            continue
        better = await _closest(session, same_script or word)
        if better:
            fixed.append(better)
            changes.append((word, better))
        else:
            fixed.append(word)
    return " ".join(fixed), changes


async def _closest(session: AsyncSession, word: str) -> str | None:
    """The most frequent vocabulary word that is close enough to this one."""
    similarity = func.similarity(SearchWord.word, word)
    rows = await session.execute(
        select(SearchWord.word, SearchWord.hits, similarity.label("score"))
        # the trigram index answers `%` quickly; the threshold below is the real filter
        .where(SearchWord.word.op("%")(word))
        .order_by(similarity.desc(), SearchWord.hits.desc())
        .limit(CANDIDATES)
    )
    # close by trigrams, or one keystroke away: the second catches "leptop" -> "laptop",
    # which shares too few trigrams to pass a threshold that is safe for everything else
    best = [
        (w, hits, score)
        for w, hits, score in rows.all()
        if score >= SIMILAR_ENOUGH or close_by_edits(word, w)
    ]
    if not best:
        return None
    # among equally close words, the one more ads use
    best.sort(key=lambda row: (round(row[2], 2), row[1]), reverse=True)
    return best[0][0]


COLLECT_SQL = """
SELECT word, ndoc
  FROM ts_stat('SELECT tsv_all FROM listing_search')
 WHERE length(word) BETWEEN 3 AND 60 AND word !~ '^[0-9]+$'
"""

# words left over from ads that are gone
PRUNE_SQL = "DELETE FROM search_words WHERE updated_at < now() - interval '2 days'"


async def refresh(session: AsyncSession) -> int:
    """Rebuild the vocabulary from the live ads (worker job, and a CLI command).

    Words are stored normalized the same way as a typed query. Otherwise the same word from an ad
    and from the search box could differ ("розкладний" vs "розкладнии", "folding"), and a correct
    word would keep getting "corrected".
    """
    counted: dict[str, int] = {}
    for word, ndoc in (await session.execute(text(COLLECT_SQL))).all():
        same = normalize(word)
        if len(same) < 3 or same.isdigit():
            continue
        counted[same] = counted.get(same, 0) + int(ndoc)

    if counted:
        await session.execute(
            text(
                "INSERT INTO search_words (word, hits, updated_at) VALUES (:word, :hits, now()) "
                "ON CONFLICT (word) DO UPDATE SET hits = EXCLUDED.hits, updated_at = now()"
            ),
            [{"word": word, "hits": hits} for word, hits in counted.items()],
        )
    await session.execute(text(PRUNE_SQL))
    await session.commit()
    return await session.scalar(select(func.count()).select_from(SearchWord)) or 0
