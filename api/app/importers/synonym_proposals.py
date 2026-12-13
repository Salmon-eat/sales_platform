"""Batches of slang written ahead, loaded into the search words review queue.

Each file in seeds/search_synonym_proposals/ is one batch: colloquial names, regional words and common
misspellings for categories, in the site's languages, written offline (by hand or with an AI) before
visitors could teach them. They are not applied here: every word becomes a proposal with source
"offline", and a person approves it in the admin (/admin/search-words), because a wrong synonym attaches
itself to every ad of a category.

Running the import again changes nothing already decided or queued, so a batch can be extended and
re-imported. Words the search already understands, or that already mean another category or a town,
are reported and left out (synonyms.vet).

File format:

    {"batch": "ai-slang-001",
     "categories": {"<section key>/<category slug.es>": {"es": ["curro"], "uk": ["шабашка"]}}}
"""

import json
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import SynonymProposal
from app.models.i18n import LANGS
from app.models.search import SOURCE_OFFLINE
from app.search.text import normalize
from app.search.understanding import Dictionary
from app.services.synonyms import proposals_for, vet

BATCH_DIR = Path(__file__).resolve().parents[2] / "seeds" / "search_synonym_proposals"
MAX_BATCH_NAME = 40


class BatchError(ValueError):
    pass


@dataclass(frozen=True)
class Batch:
    name: str
    # {"<section key>/<slug.es>": {language: [words]}}
    categories: dict[str, dict[str, list[str]]]


@dataclass
class ProposalReport:
    queued: int = 0
    queued_by_lang: Counter[str] = field(default_factory=Counter)
    # the search already understands the word for that category
    known: int = 0
    # proposed before (queued or decided): left as it is
    proposed: int = 0
    clashes: list[str] = field(default_factory=list)
    invalid: list[str] = field(default_factory=list)
    unknown_keys: list[str] = field(default_factory=list)


def read_batch(path: Path) -> Batch:
    data = json.loads(path.read_text(encoding="utf-8"))
    name = data.get("batch")
    if not isinstance(name, str) or not 0 < len(name) <= MAX_BATCH_NAME:
        raise BatchError(f"{path.name}: 'batch' must be a name of 1-{MAX_BATCH_NAME} characters")
    categories = data.get("categories")
    if not isinstance(categories, dict):
        raise BatchError(f"{path.name}: 'categories' must be an object")
    for key, by_lang in categories.items():
        if not isinstance(by_lang, dict) or not set(by_lang) <= set(LANGS):
            raise BatchError(f"{path.name}: {key}: languages must be among {', '.join(LANGS)}")
        if not all(isinstance(w, list) and all(isinstance(x, str) for x in w) for w in by_lang.values()):
            raise BatchError(f"{path.name}: {key}: each language holds a list of words")
    return Batch(name, categories)


def read_batches(folder: Path = BATCH_DIR) -> list[Batch]:
    return [read_batch(path) for path in sorted(folder.glob("*.json"))]


async def import_batches(
    session: AsyncSession, dictionary: Dictionary, batches: list[Batch]
) -> ProposalReport:
    """Queue the batches' words for review; returns what was queued and what was left out, and why."""
    report = ProposalReport()
    # the dictionary already holds every enabled category: no query needed to resolve the keys
    by_key = {f"{e.section_key}/{e.slug['es']}": e.id for e in dictionary.by_category_id.values()}

    # (word, language) -> (category id, batch): one row per pair, as the table allows
    wanted: dict[tuple[str, str], tuple[int, str]] = {}
    for batch in batches:
        for key, by_lang in batch.categories.items():
            category_id = by_key.get(key)
            if category_id is None:
                report.unknown_keys.append(f"{batch.name}: {key}")
                continue
            for lang, words in by_lang.items():
                for word in dict.fromkeys(w.strip() for w in words):
                    verdict = vet(dictionary, category_id, word)
                    if verdict.type == "invalid":
                        report.invalid.append(f"{key} {lang}: {word!r}")
                    elif verdict.type == "known":
                        report.known += 1
                    elif verdict.type == "clash":
                        report.clashes.append(f"{key} {lang}: {word!r} already means {verdict.clash_with}")
                    else:
                        pair = (word, lang)
                        earlier = wanted.get(pair)
                        if earlier is not None and earlier[0] != category_id:
                            report.clashes.append(f"{key} {lang}: {word!r} is written for two categories")
                        else:
                            wanted.setdefault(pair, (category_id, batch.name))

    # one word, two spellings ("portátil", "portatil"): the first one written is queued
    seen: set[tuple[str, str]] = set()
    existing = await proposals_for(session, list(wanted))
    for (word, lang), (category_id, batch_name) in wanted.items():
        folded = (normalize(word), lang)
        if (word, lang) in existing or folded in seen:
            report.proposed += 1
            continue
        seen.add(folded)
        session.add(
            SynonymProposal(
                word=word, lang=lang, category_id=category_id, source=SOURCE_OFFLINE, batch=batch_name
            )
        )
        report.queued += 1
        report.queued_by_lang[lang] += 1
    await session.commit()
    return report
