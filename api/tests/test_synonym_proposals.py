"""Slang written ahead goes through the review queue: queued once, vetted, decided in batches."""

import json
from collections import defaultdict
from uuid import uuid4

from sqlalchemy import event, func, select

from app.importers.synonym_proposals import Batch, BatchError, import_batches, read_batch, read_batches
from app.models import AnalyticsEvent, Category, Section, SynonymProposal, UserRole
from app.models.search import SOURCE_OFFLINE, SOURCE_SEARCH
from app.search.text import normalize
from app.search.understanding import CategoryEntry, Dictionary, PlaceEntry
from app.services import synonyms
from app.services.synonyms import new_proposal

MADRID = PlaceEntry(1, "municipio", "madrid", {"es": "Madrid"}, 3_000_000)


def dictionary_of(*categories: tuple[Category, str, list[str]]) -> Dictionary:
    """The search's dictionary over test categories: their names and the given synonyms, and Madrid."""
    phrases: dict[str, list[CategoryEntry]] = defaultdict(list)
    by_id: dict[int, CategoryEntry] = {}
    for category, section_key, words in categories:
        entry = CategoryEntry(
            id=category.id,
            section_id=category.section_id,
            section_key=section_key,
            parent_id=category.parent_id,
            slug=category.slug,
            name=category.name,
            is_name=True,
        )
        by_id[category.id] = entry
        for word in [*category.name.values(), *words]:
            phrases[normalize(word)].append(entry)
    return Dictionary(dict(phrases), {"madrid": MADRID}, by_id, "1", 0.0)


async def two_categories(make, db) -> tuple[Category, Category, dict[int, str]]:
    """A thing for sale and a profession, with the key of each one's section."""
    thing = await make.category()
    job = await make.profession()
    sections = {c.id: (await db.get(Section, c.section_id)).key for c in (thing, job)}
    return thing, job, sections


def key(category: Category, section: str) -> str:
    return f"{section}/{category.slug['es']}"


def count_queries(db) -> list[object]:
    seen: list[object] = []
    event.listen(db.sync_session, "do_orm_execute", seen.append)
    return seen


async def test_a_batch_is_queued_for_review_and_importing_it_again_changes_nothing(db, make):
    thing, job, sections = await two_categories(make, db)
    d = dictionary_of((thing, sections[thing.id], ["cacharro"]), (job, sections[job.id], []))
    batch = Batch(
        "ai-001",
        {
            key(job, sections[job.id]): {"es": ["curro de chófer", "chófer"], "uk": ["шофер"]},
            # already understood for this category: nothing to review
            key(thing, sections[thing.id]): {"es": ["cacharro", "trasto"]},
        },
    )

    report = await import_batches(db, d, [batch])
    assert report.queued == 4 and report.known == 1
    assert report.queued_by_lang == {"es": 3, "uk": 1}
    rows = (await db.scalars(select(SynonymProposal).order_by(SynonymProposal.id))).all()
    assert {(r.word, r.lang, r.category_id) for r in rows} == {
        ("curro de chófer", "es", job.id),
        ("chófer", "es", job.id),
        ("шофер", "uk", job.id),
        ("trasto", "es", thing.id),
    }
    # natural spelling kept for the admin and the index; nothing applied before a person says so
    assert all(r.source == SOURCE_OFFLINE and r.batch == "ai-001" and r.status == "new" for r in rows)
    assert not (await db.get(Category, job.id)).extra_synonyms

    again = await import_batches(db, d, [batch])
    assert again.queued == 0 and again.proposed == 4


async def test_words_that_already_mean_something_else_are_left_out_with_the_reason(db, make):
    thing, job, sections = await two_categories(make, db)
    d = dictionary_of((thing, sections[thing.id], ["cacharro"]), (job, sections[job.id], []))
    batch = Batch(
        "ai-002",
        {
            key(job, sections[job.id]): {
                # another category's synonym, a town (in another language too), too long a phrase
                # and a word folding longer than its column (each ligature becomes three letters)
                "es": ["cacharro", "Madrid", "uno dos tres cuatro cinco seis", "ruta", "\ufb03" * 21],
            },
            # the same phrase for another category, in Spanish and (folded alike) in Portuguese
            key(thing, sections[thing.id]): {"es": ["ruta"], "pt": ["Rúta"]},
            "nope/missing": {"es": ["algo"]},
        },
    )

    report = await import_batches(db, d, [batch])
    assert report.queued == 1  # "ruta", for the job: the first category that wrote it
    assert report.unknown_keys == ["ai-002: nope/missing"]
    assert len(report.invalid) == 2 and "cinco" in report.invalid[0]
    reasons = " | ".join(report.clashes)
    assert f"already means {key(thing, sections[thing.id])}" in reasons
    assert "already means town madrid" in reasons
    assert reasons.count("written for two categories") == 2


async def test_deciding_a_batch_writes_each_category_once_and_costs_the_same_for_one_or_many(db, make, login):
    thing, job, _ = await two_categories(make, db)
    admin = await login.user(UserRole.MANAGER)
    rows = [
        new_proposal(word, lang, category_id=category.id, source=SOURCE_OFFLINE, batch="b")
        for word, lang, category in (
            ("trasto", "es", thing),
            ("штука", "uk", thing),
            ("chófer", "es", job),
            ("шофер", "uk", job),
        )
    ]
    one = new_proposal("cosa", "es", category_id=thing.id, source=SOURCE_OFFLINE, batch="b")
    db.add_all([*rows, one])
    await db.commit()

    queries = count_queries(db)
    assert await synonyms.decide_many(db, [one.id], accept=True, user_id=admin.id) == 1
    single = len(queries)
    queries.clear()
    assert await synonyms.decide_many(db, [r.id for r in rows], accept=True, user_id=admin.id) == 4
    assert len(queries) == single

    await db.refresh(thing)
    await db.refresh(job)
    # every word went to its own category, not to its neighbour's
    assert thing.extra_synonyms == {"es": ["cosa", "trasto"], "uk": ["штука"]}
    assert job.extra_synonyms == {"es": ["chófer"], "uk": ["шофер"]}
    assert all(r.status == "added" and r.decided_by == admin.id for r in rows)

    # already decided: a second decision changes nothing; an empty list costs nothing
    assert await synonyms.decide_many(db, [rows[0].id], accept=False, user_id=admin.id) == 0
    assert await synonyms.decide_many(db, [], accept=True, user_id=admin.id) == 0


async def test_the_admin_decides_a_batch_and_filters_the_queue_by_source(api, db, make, login):
    thing = await make.category()
    manager = await login.headers(await login.user(UserRole.MANAGER))
    offline = new_proposal("trasto", "es", category_id=thing.id, source=SOURCE_OFFLINE, batch="b")
    learned = new_proposal("cachivache", "es", category_id=thing.id, searches=4)
    db.add_all([offline, learned])
    await db.commit()

    listed = (await api.get("/v1/admin/search-words/proposals?source=offline", headers=manager)).json()
    assert listed["total"] == 1
    assert [p["word"] for p in listed["items"]] == ["trasto"] and listed["items"][0]["batch"] == "b"
    count = (await api.get("/v1/admin/search-words/count", headers=manager)).json()
    assert count == {"waiting": 2, SOURCE_SEARCH: 1, SOURCE_OFFLINE: 1}

    r = await api.post(
        "/v1/admin/search-words/decide", json={"action": "ignore", "ids": [offline.id]}, headers=manager
    )
    assert r.json() == {"decided": 1}
    await db.refresh(offline)
    assert offline.status == "ignored"
    # nobody else may decide
    assert (
        await api.post("/v1/admin/search-words/decide", json={"action": "add", "ids": [1]})
    ).status_code == 401


async def test_the_nightly_job_never_applies_or_retargets_a_word_written_ahead(db, make):
    thing = await make.category()
    other = await make.profession()
    ad = await make.listing(None)
    ad.section_id, ad.category_id = other.section_id, other.id
    # written ahead with its accent and a capital; visitors type it folded
    written = new_proposal("Trastó", "es", category_id=thing.id, source=SOURCE_OFFLINE, batch="b")
    db.add(written)
    # seven visits searched "trasto", found nothing, then opened an ad of the other category
    for _ in range(7):
        session = uuid4().hex
        db.add(
            AnalyticsEvent(
                visitor=session, session=session, type="search", lang="es", props={"q": "trasto", "found": 0}
            )
        )
        db.add(
            AnalyticsEvent(visitor=session, session=session, type="listing_view", lang="es", listing_id=ad.id)
        )
    await db.commit()

    await synonyms.collect(db)
    await db.refresh(written)
    await db.refresh(other)
    assert written.status == "new" and written.category_id == thing.id
    # no second row for the folded spelling either
    assert (await db.scalar(select(func.count()).select_from(SynonymProposal))) == 1
    assert not other.extra_synonyms


def test_batch_files_are_checked_and_the_shipped_ones_read(tmp_path):
    bad = tmp_path / "bad.json"
    bad.write_text(json.dumps({"batch": "x", "categories": {"a/b": {"xx": ["w"]}}}), encoding="utf-8")
    try:
        read_batch(bad)
    except BatchError as e:
        assert "languages" in str(e)
    else:
        raise AssertionError("an unknown language must be refused")
    # every batch in the repository is well formed
    assert all(b.name for b in read_batches())
