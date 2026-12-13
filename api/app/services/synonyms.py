"""Learning category synonyms from what visitors search and open.

Two things already run automatically: the vocabulary used for spelling correction is rebuilt from the
live ads every half hour, and zero-result queries are recorded as they happen.

Meaning can't be derived that way: nothing tells us that "холодильник" (fridge) belongs in "Home &
Garden". Visitors show it, though: they search a word, find nothing, then open an ad anyway. This job
looks for that pattern:

    searched "холодильник", found nothing, then opened an ad in Home & Garden
    ... 7 different sessions did the same
    -> "холодильник" is a synonym of Home & Garden

Evidence that strong is applied automatically. Anything weaker waits for a person, because a wrong
synonym is worse than a missing one: it matches every ad in the category.

Approved words go into categories.extra_synonyms, never into the seed file, so seeding the taxonomy
cannot wipe learned words.
"""

import logging
from collections import defaultdict
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal

from sqlalchemy import select, text, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Category, SynonymProposal
from app.models.i18n import LANGS
from app.models.search import SOURCE_OFFLINE
from app.search.text import normalize
from app.search.understanding import MAX_NGRAM, Dictionary

log = logging.getLogger("bazarcito.synonyms")

# separate visits needed before a word becomes a proposal; fewer is noise
MIN_SEARCHES = 3
# ...and how many of them must end in the same category for it to be applied automatically
AUTO_SEARCHES = 6
AUTO_SHARE = 0.6
LOOK_BACK_DAYS = 30
MAX_WORD = 60

# {category id: {language: [words]}}: what to add, gathered first so each category is written once
Wanted = dict[int, dict[str, list[str]]]

# What was typed, what was opened right afterwards, in the same visit. The listing id on the
# listing_view event gives the category; nothing here reads anything personal.
EVIDENCE_SQL = """
WITH searches AS (
    SELECT session, lang, created_at,
           lower(btrim(props ->> 'q')) AS q,
           coalesce((props ->> 'found')::int, -1) AS found
      FROM analytics_events
     WHERE type = 'search'
       AND created_at >= now() - make_interval(days => :days)
       AND props ? 'q'
), empty AS (
    SELECT * FROM searches WHERE found = 0 AND length(q) BETWEEN 3 AND :max_word
), opened AS (
    SELECT e.session, e.created_at, l.category_id
      FROM analytics_events e
      JOIN listings l ON l.id = e.listing_id
     WHERE e.type = 'listing_view'
       AND e.created_at >= now() - make_interval(days => :days)
)
SELECT empty.q AS word,
       empty.lang AS lang,
       opened.category_id AS category_id,
       count(DISTINCT empty.session) AS sessions
  FROM empty
  LEFT JOIN opened
         ON opened.session = empty.session
        AND opened.created_at BETWEEN empty.created_at AND empty.created_at + interval '15 minutes'
 WHERE empty.lang IS NOT NULL
 GROUP BY 1, 2, 3
"""


async def collect(session: AsyncSession) -> tuple[int, int]:
    """Scan the last month and record synonym proposals. Returns (proposals, applied)."""
    rows = (await session.execute(text(EVIDENCE_SQL), {"days": LOOK_BACK_DAYS, "max_word": MAX_WORD})).all()

    # per (word, language): how often it was searched at all, and where people went afterwards
    totals: dict[tuple[str, str], int] = {}
    by_category: dict[tuple[str, str], dict[int, int]] = {}
    for row in rows:
        word = normalize(row.word)
        if not word or " " in word or len(word) < 3:
            continue  # a whole phrase is not a synonym of one category
        key = (word, row.lang)
        totals[key] = totals.get(key, 0) + row.sessions
        if row.category_id is not None:
            by_category.setdefault(key, {})
            by_category[key][row.category_id] = by_category[key].get(row.category_id, 0) + row.sessions

    strong = {key: n for key, n in totals.items() if n >= MIN_SEARCHES}
    winners = {
        key: max(by_category.get(key, {}).items(), key=lambda kv: kv[1], default=(None, 0)) for key in strong
    }
    # everything the loop below needs, read in two queries rather than two per word
    categories = await _categories(session, {c for c, _ in winners.values() if c is not None})
    # the words here are folded already, so they are their own keys; locked before the categories, the
    # same order as an admin's decision takes
    proposals = await proposals_for(session, list(strong), lock=True)

    written = 0
    sure: Wanted = defaultdict(lambda: defaultdict(list))
    decided: list[SynonymProposal] = []
    for (word, lang), searches in strong.items():
        winner, opened = winners[(word, lang)]
        # nothing to propose if that category already has the word (the search failed for another
        # reason: there are no matching ads)
        category = categories.get(winner) if winner is not None else None
        if category is not None and knows(category, lang, word):
            continue
        proposal = proposals.get((word, lang))
        if proposal is None:
            proposal = new_proposal(word, lang)
            session.add(proposal)
            written += 1
        elif proposal.status != "new" or proposal.source == SOURCE_OFFLINE:
            # already decided, or a word written ahead that only a person may apply or retarget
            continue
        proposal.category_id = winner
        proposal.searches = searches
        proposal.opened = opened
        if category is not None and opened >= AUTO_SEARCHES and opened >= searches * AUTO_SHARE:
            sure[category.id][lang].append(word)
            decided.append(proposal)

    await add_words_to(session, sure)
    now = datetime.now(UTC)
    for proposal in decided:
        proposal.status = "added"
        proposal.decided_at = now
    await session.commit()
    return written, len(decided)


async def _categories(session: AsyncSession, ids: set[int], *, lock: bool = False) -> dict[int, Category]:
    if not ids:
        return {}
    stmt = select(Category).where(Category.id.in_(ids))
    if lock:
        # in id order, so two writers wait for each other instead of deadlocking; populate_existing
        # rereads rows the session already holds, or a list written meanwhile would be overwritten
        stmt = stmt.order_by(Category.id).with_for_update().execution_options(populate_existing=True)
    rows = await session.scalars(stmt)
    return {c.id: c for c in rows}


def new_proposal(word: str, lang: str, **fields: object) -> SynonymProposal:
    """A proposal row with its key: the word folded the way the search folds what visitors type."""
    return SynonymProposal(word=word, key=normalize(word), lang=lang, **fields)


async def proposals_for(
    session: AsyncSession, keys: list[tuple[str, str]], *, lock: bool = False
) -> dict[tuple[str, str], SynonymProposal]:
    """The proposals already recorded for these (folded word, language) pairs, whatever their spelling.

    Whoever changes proposals and categories in one transaction locks the proposals first, in id order,
    then the categories (add_words_to): one order everywhere, so concurrent writers never deadlock.
    """
    if not keys:
        return {}
    stmt = select(SynonymProposal).where(tuple_(SynonymProposal.key, SynonymProposal.lang).in_(keys))
    if lock:
        stmt = stmt.order_by(SynonymProposal.id).with_for_update()
    rows = await session.scalars(stmt)
    return {(p.key, p.lang): p for p in rows}


def knows(category: Category, lang: str, word: str) -> bool:
    """Is this word already one of the category's, from the seed file or learned earlier?"""
    return word in (category.synonyms or {}).get(lang, []) or word in (category.extra_synonyms or {}).get(
        lang, []
    )


async def add_words_to(session: AsyncSession, wanted: Wanted) -> int:
    """Add synonyms to several categories at once; returns how many were new.

    Each category is written once whatever the number of words: the database trigger rebuilds the
    search documents of all its ads on every write. The categories are locked while their lists are
    merged: two admins approving words for one category at once would otherwise both read the old list,
    and the later write would drop the earlier words. Words are kept as they are written ("portátil",
    not "portatil"): the index strips accents itself, and the seed files hold natural spellings too.
    """
    loaded = await _categories(session, set(wanted), lock=True)
    added = 0
    for category_id, by_lang in wanted.items():
        category = loaded.get(category_id)
        if category is None:
            continue
        learned = {lang: list(words) for lang, words in (category.extra_synonyms or {}).items()}
        new_here = 0
        for lang, words in by_lang.items():
            if lang not in LANGS:
                continue
            for word in dict.fromkeys(w.strip() for w in words):
                if word and not knows(category, lang, word) and word not in learned.get(lang, []):
                    learned.setdefault(lang, []).append(word)
                    new_here += 1
        if new_here:
            category.extra_synonyms = learned  # a new dict, so SQLAlchemy sees the change
            log.info("category %s learned %s words", category_id, new_here)
            added += new_here
    return added


@dataclass(frozen=True)
class Vetting:
    """What adding a word to a category would do, before anyone adds it."""

    type: Literal["new", "known", "clash", "invalid"]
    # for a clash: the category or the town the word already means
    clash_with: str = ""


def vet(dictionary: Dictionary, category_id: int, word: str) -> Vetting:
    """Check a candidate synonym against everything the search already understands.

    The dictionary holds the phrases of every language in one index, so a word is checked across
    languages: "mesa" written for one category must not already name another one or a town, or the
    query would start landing somewhere new. Such words are left out for a person to sort out.
    """
    phrase = normalize(word)
    # folding can lengthen a word (a ligature becomes letters): the key has to fit its column too
    too_long = max(len(word), len(phrase)) > MAX_WORD
    if not phrase or too_long or len(phrase.split()) > MAX_NGRAM:
        return Vetting("invalid")
    entries = dictionary.categories.get(phrase, [])
    if any(e.id == category_id for e in entries):
        return Vetting("known")
    other = next((e for e in entries if e.id != category_id), None)
    if other is not None:
        return Vetting("clash", f"{other.section_key}/{other.slug['es']}")
    place = dictionary.places.get(phrase)
    if place is not None:
        return Vetting("clash", f"town {place.slug}")
    return Vetting("new")


async def decide_many(session: AsyncSession, ids: list[int], *, accept: bool, user_id: int | None) -> int:
    """A person says yes or no to several proposals at once, each to the category it names.

    The rows are locked in a fixed order, so two admins deciding overlapping batches wait for each
    other instead of deadlocking, and a row decided meanwhile is left as it is. Returns how many rows
    this call decided.
    """
    if not ids:
        return 0
    rows = (
        await session.scalars(
            select(SynonymProposal)
            .where(SynonymProposal.id.in_(ids), SynonymProposal.status == "new")
            .order_by(SynonymProposal.id)
            .with_for_update()
        )
    ).all()
    chosen = [p for p in rows if not accept or p.category_id is not None]
    if accept:
        wanted: Wanted = defaultdict(lambda: defaultdict(list))
        for p in chosen:
            wanted[p.category_id][p.lang].append(p.word)
        await add_words_to(session, wanted)
    now = datetime.now(UTC)
    for p in chosen:
        p.status = "added" if accept else "ignored"
        p.decided_at = now
        p.decided_by = user_id
    await session.commit()
    return len(chosen)


async def decide(
    session: AsyncSession,
    proposal_id: int,
    *,
    accept: bool,
    category_id: int | None,
    user_id: int | None,
    words: dict[str, list[str]] | None = None,
) -> SynonymProposal | None:
    """A person says yes or no to one proposal.

    "Yes" may name a different category than the guessed one and may include the word in the other
    languages, so Spanish visitors find the ads too.
    """
    # the proposal is locked before its category, as in decide_many
    proposal = await session.scalar(
        select(SynonymProposal).where(SynonymProposal.id == proposal_id).with_for_update()
    )
    if proposal is None or proposal.status != "new":
        return proposal
    if accept:
        target = category_id or proposal.category_id
        if target is None:
            return proposal
        wanted = {lang: list(items) for lang, items in (words or {}).items()}
        wanted.setdefault(proposal.lang, []).insert(0, proposal.word)
        await add_words_to(session, {target: wanted})
        proposal.category_id = target
        proposal.status = "added"
    else:
        proposal.status = "ignored"
    proposal.decided_at = datetime.now(UTC)
    proposal.decided_by = user_id
    await session.commit()
    return proposal
