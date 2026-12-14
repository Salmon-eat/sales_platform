"""A job's salary always says gross or net, and a driver can be paid per trip

The owner's decision of 2026-12-14 (spec §13, Q5): a vacancy shows its salary range with the period and
whether it is gross or net, every time; drivers are paid by the month, the hour or the trip.

- listings.salary_basis (gross | net) sits next to the salary; the API asks for it with every salary.
  Until now only the transport kinds had it, as the characteristic "salary_basis": those values move
  here and the characteristic goes (the seed no longer has it either).
- salary_period accepts "trip". A per-trip pay has no honest monthly figure, so salary_monthly_min stays
  empty for it (the "salary from" filter does not guess).

Revision ID: 0067
Revises: 0066
Create Date: 2026-12-14
"""

import json
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0067"
down_revision: str | None = "0066"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# the characteristic as the seed of 0066 defined it on the jobs' transport sector, so a rollback puts it
# back with its values (an ad holding a key no definition knows could not be saved)
OLD_LABEL = {
    "es": "El salario indicado es", "en": "The salary shown is", "pt": "O salário indicado é",
    "fr": "Le salaire indiqué est", "de": "Das angegebene Gehalt ist", "uk": "Вказана зарплата",
    "ru": "Указанная зарплата",
}  # fmt: skip
OLD_OPTIONS = [
    {"value": "gross", "label": {
        "es": "Bruto", "en": "Gross", "pt": "Bruto", "fr": "Brut", "de": "Brutto",
        "uk": "Брутто (до податків)", "ru": "Брутто (до налогов)",
    }},
    {"value": "net", "label": {
        "es": "Neto orientativo", "en": "Approximate net", "pt": "Líquido aproximado", "fr": "Net indicatif",
        "de": "Ungefähr netto", "uk": "Орієнтовно нетто", "ru": "Ориентировочно нетто",
    }},
]  # fmt: skip
TRANSPORT = """
    SELECT c.id FROM categories c JOIN sections s ON s.id = c.section_id
    WHERE s.key = 'empleo' AND c.parent_id IS NULL AND c.slug->>'es' = 'transporte'
"""


def upgrade() -> None:
    # op.f(): the full name as written; the naming convention would prefix "ck_listings_" once more
    op.add_column("listings", sa.Column("salary_basis", sa.String(5)))
    op.create_check_constraint(
        op.f("ck_listings_salary_basis"), "listings", "salary_basis IN ('gross', 'net')"
    )
    # a basis without a salary means nothing; older ads with a salary may still lack one
    op.create_check_constraint(
        op.f("ck_listings_salary_basis_pair"), "listings", "salary_basis IS NULL OR salary_period IS NOT NULL"
    )
    op.drop_constraint("ck_listings_salary_period", "listings")
    op.create_check_constraint(
        op.f("ck_listings_salary_period"),
        "listings",
        "salary_period IN ('hour', 'day', 'week', 'month', 'trip')",
    )
    op.execute(
        """
        UPDATE listings SET salary_basis = attributes->>'salary_basis'
        WHERE salary_period IS NOT NULL AND attributes->>'salary_basis' IN ('gross', 'net')
        """
    )
    # the characteristic goes now, not at the next seed: an ad keeping a key no definition knows could
    # not be saved again ("attr_foreign")
    op.execute(
        """
        UPDATE listings l SET attributes = l.attributes - 'salary_basis'
        FROM categories c
        WHERE c.id = l.category_id AND l.attributes ? 'salary_basis'
          AND EXISTS (
            SELECT 1 FROM attribute_definitions d
            WHERE d.key = 'salary_basis' AND d.category_id IN (c.id, c.parent_id)
          )
        """
    )
    op.execute("DELETE FROM attribute_definitions WHERE key = 'salary_basis' AND category_id IS NOT NULL")


def downgrade() -> None:
    # the old schema knows no per-trip pay: such an ad goes back to "salary not stated"
    op.execute(
        """
        UPDATE listings SET salary_min = NULL, salary_max = NULL, salary_period = NULL,
            salary_monthly_min = NULL, salary_basis = NULL
        WHERE salary_period = 'trip'
        """
    )
    # the jobs' transport sector and its kinds get their characteristic back, definition and values
    op.execute(
        sa.text(
            f"""
            INSERT INTO attribute_definitions (category_id, key, type, label, options, facet_order)
            SELECT id, 'salary_basis', 'enum', CAST(:label AS jsonb), CAST(:options AS jsonb), 40
            FROM ({TRANSPORT}) t
            ON CONFLICT (category_id, key) DO NOTHING
            """
        ).bindparams(label=json.dumps(OLD_LABEL), options=json.dumps(OLD_OPTIONS))
    )
    op.execute(
        """
        UPDATE listings l SET attributes = l.attributes || jsonb_build_object('salary_basis', l.salary_basis)
        FROM categories c
        JOIN sections s ON s.id = c.section_id
        LEFT JOIN categories p ON p.id = c.parent_id
        WHERE c.id = l.category_id AND l.salary_basis IS NOT NULL AND s.key = 'empleo'
          AND 'transporte' IN (c.slug->>'es', p.slug->>'es')
        """
    )
    op.drop_constraint("ck_listings_salary_period", "listings")
    op.create_check_constraint(
        op.f("ck_listings_salary_period"), "listings", "salary_period IN ('hour', 'day', 'week', 'month')"
    )
    op.drop_constraint("ck_listings_salary_basis_pair", "listings")
    op.drop_constraint("ck_listings_salary_basis", "listings")
    op.drop_column("listings", "salary_basis")
