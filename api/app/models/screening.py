from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base

# what a stop word points at; the admin shows each group under its own name in the moderation queue
STOP_WORD_GROUPS = ("papers", "drugs", "weapons", "adult", "money")
MAX_WORD = 80


class StopWord(Base):
    """A word or stem that marks an ad for a closer look by a moderator. The team edits the list in
    the admin; screening reads it on every save, so a new word works without a deploy."""

    __tablename__ = "stop_words"
    __table_args__ = (
        CheckConstraint(
            "word_group IN ({})".format(", ".join(f"'{g}'" for g in STOP_WORD_GROUPS)),
            name="known_group",
        ),
        CheckConstraint("word = lower(word) AND length(word) >= 2", name="normalized"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    group: Mapped[str] = mapped_column("word_group", String(20))
    word: Mapped[str] = mapped_column(String(MAX_WORD), unique=True)
    added_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
