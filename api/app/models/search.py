from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, Text, func
from sqlalchemy.dialects.postgresql import TSVECTOR
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class ListingSearch(Base):
    """Search document of a listing; rebuilt by DB triggers (migration 0005), never written by the app."""

    __tablename__ = "listing_search"

    listing_id: Mapped[int] = mapped_column(ForeignKey("listings.id", ondelete="CASCADE"), primary_key=True)
    tsv_title: Mapped[str] = mapped_column(TSVECTOR)
    tsv_category: Mapped[str] = mapped_column(TSVECTOR)
    tsv_location: Mapped[str] = mapped_column(TSVECTOR)
    tsv_body: Mapped[str] = mapped_column(TSVECTOR)
    tsv_all: Mapped[str] = mapped_column(TSVECTOR)
    trgm_text: Mapped[str] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SearchWord(Base):
    """A word that appears in the ads, in any language: the site's own vocabulary.

    Misspelled or inflected words are corrected against it, so a correction always points at a word
    that some ad contains.
    """

    __tablename__ = "search_words"

    word: Mapped[str] = mapped_column(String(60), primary_key=True)
    hits: Mapped[int] = mapped_column(default=1, server_default="1")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


SOURCE_SEARCH = "search"
SOURCE_OFFLINE = "offline"


class SynonymProposal(Base):
    """A word that found nothing, and the category people opened after searching for it.

    The nightly job uses these rows to add synonyms without manual edits: it looks at what visitors
    typed and which category they opened next. Strong, repeated evidence is applied automatically; the
    rest waits for an admin to approve it, because a wrong synonym is worse than a missing one: it
    attaches to every ad in the category.
    """

    __tablename__ = "synonym_proposals"

    id: Mapped[int] = mapped_column(primary_key=True)
    # as written: shown to the admin and added to the category
    word: Mapped[str] = mapped_column(String(60))
    # the word folded as the search folds it (search.text.normalize): one row per key and language,
    # whichever spelling came first
    key: Mapped[str] = mapped_column(String(60))
    lang: Mapped[str] = mapped_column(String(2))
    category_id: Mapped[int | None] = mapped_column(ForeignKey("categories.id", ondelete="CASCADE"))
    searches: Mapped[int] = mapped_column(default=0, server_default="0")
    # how many of those searches ended with somebody opening an ad of that category
    opened: Mapped[int] = mapped_column(default=0, server_default="0")
    status: Mapped[str] = mapped_column(String(10), default="new", server_default="new")
    # "search": learned from visitors (the nightly job); "offline": a batch of slang written ahead
    # (seeds/search_synonym_proposals/), which only a person may apply
    source: Mapped[str] = mapped_column(String(12), default=SOURCE_SEARCH, server_default=SOURCE_SEARCH)
    batch: Mapped[str | None] = mapped_column(String(40))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    decided_by: Mapped[int | None]


class SearchMiss(Base):
    __tablename__ = "search_misses"

    id: Mapped[int] = mapped_column(primary_key=True)
    lang: Mapped[str] = mapped_column(String(2))
    section: Mapped[str] = mapped_column(String(50), default="", server_default="")
    q: Mapped[str] = mapped_column(String(200))
    hits: Mapped[int] = mapped_column(default=1, server_default="1")
    first_seen: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_seen: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
