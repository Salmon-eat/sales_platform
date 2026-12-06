"""stop words move from the code into a table the team edits in the admin

Revision ID: 0048
Revises: 0047
Create Date: 2026-12-07
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0048"
down_revision: str | None = "0047"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# the list that lived in app/services/screening.py until now, so nothing is lost on the move
STARTING_WORDS = {
    "papers": (
        "поддельные", "підроблені", "fake documents", "documentos falsos", "falsificad",
        "липовые", "липові", "купить права", "купити права", "carnet sin examen",
    ),
    "drugs": ("кокаин", "кокаїн", "марихуан", "cocaina", "cocaína", "marihuana", "hachís", "mdma"),
    "weapons": ("оружие", "зброя", "pistola", "munición", "глушитель"),
    "adult": ("эскорт", "ескорт", "escort", "intim", "интим", "інтим"),
    "money": (
        "быстрый заработок", "швидкий заробіток", "dinero rápido", "easy money",
        "предоплат", "передоплат", "western union", "вложите", "вкладіть",
    ),
}


def upgrade() -> None:
    table = op.create_table(
        "stop_words",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("word_group", sa.String(20), nullable=False),
        sa.Column("word", sa.String(80), nullable=False),
        sa.Column("added_by", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("word", name="uq_stop_words_word"),
        sa.CheckConstraint(
            "word_group IN ('papers', 'drugs', 'weapons', 'adult', 'money')", name="ck_stop_words_known_group"
        ),
        sa.CheckConstraint("word = lower(word) AND length(word) >= 2", name="ck_stop_words_normalized"),
    )
    op.bulk_insert(
        table,
        [{"word_group": group, "word": word} for group, words in STARTING_WORDS.items() for word in words],
    )


def downgrade() -> None:
    op.drop_table("stop_words")
