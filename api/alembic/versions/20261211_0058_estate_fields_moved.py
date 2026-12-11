"""Real estate's own fields per kind: values whose field changed shape move, not vanish

The taxonomy seed gives homes and rooms "furnishing" (furnished / part / unfurnished) in place of the
yes/no "furnished", and moves the sea view and the beach from "features" to "surroundings". The seed
would drop the old values as unknown, so the ads that have them get the new ones first. Only homes and
rooms have the new fields; other kinds lose these values when the seed runs, as their kind has none.

Revision ID: 0058
Revises: 0057
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0058"
down_revision: str | None = "0057"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# the kinds with the flat, house and room field sets (api/seeds/taxonomy.json, 2026-12-11); a room kind
# split further (habitaciones) passes its fields to the kinds inside it
HOMES = [
    "pisos", "apartamentos", "estudios", "aticos", "duplex", "alojamiento-turistico",
    "casas", "chalets", "chalets-adosados", "villas-de-lujo", "casas-rurales", "fincas-rusticas",
    "casas-prefabricadas",
    "habitaciones", "alojamiento-estudiantes", "alojamiento-trabajadores", "alojamiento-conductores",
]  # fmt: skip

OF_HOMES = """
    l.category_id IN (
        SELECT c.id FROM categories c
        JOIN sections s ON s.id = c.section_id
        LEFT JOIN categories p ON p.id = c.parent_id
        WHERE s.key = 'inmobiliaria' AND coalesce(p.slug->>'es', c.slug->>'es') = ANY(:homes)
    )
"""


def upgrade() -> None:
    homes = {"homes": HOMES}
    # a yes becomes "furnished"; a no said nothing about part-furnished, so it stays unknown
    op.get_bind().execute(
        sa.text(f"""
            UPDATE listings l
            SET attributes = (l.attributes - 'furnished')
                || CASE WHEN l.attributes->'furnished' = 'true'::jsonb
                        THEN '{{"furnishing": "furnished"}}'::jsonb ELSE '{{}}'::jsonb END
            WHERE l.attributes ? 'furnished' AND {OF_HOMES}
        """),
        homes,
    )
    # the view and the beach join whatever surroundings the ad already has; features keep the rest
    op.get_bind().execute(
        sa.text(f"""
            UPDATE listings l
            SET attributes = jsonb_strip_nulls(
                l.attributes
                || jsonb_build_object(
                    'features',
                    (SELECT nullif(jsonb_agg(v), '[]'::jsonb)
                     FROM jsonb_array_elements_text(l.attributes->'features') v
                     WHERE v NOT IN ('sea_view', 'near_beach')),
                    'surroundings',
                    (SELECT jsonb_agg(DISTINCT v)
                     FROM (
                        SELECT v FROM jsonb_array_elements_text(l.attributes->'features') v
                        WHERE v IN ('sea_view', 'near_beach')
                        UNION ALL
                        SELECT v FROM jsonb_array_elements_text(
                            CASE WHEN jsonb_typeof(l.attributes->'surroundings') = 'array'
                                 THEN l.attributes->'surroundings' ELSE '[]'::jsonb END) v
                     ) moved)
                )
            )
            WHERE jsonb_typeof(l.attributes->'features') = 'array'
              AND l.attributes->'features' ?| array['sea_view', 'near_beach']
              AND {OF_HOMES}
        """),
        homes,
    )


def downgrade() -> None:
    # the old shapes come back with the old seed; values are not moved back
    pass
