from datetime import datetime
from typing import Any

from geoalchemy2 import Geography
from sqlalchemy import CheckConstraint, Computed, DateTime, ForeignKey, String, Text, func
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base
from app.models.i18n import LANGS

LOCATION_LEVELS = ("comunidad", "provincia", "municipio", "localidad")

# a place is found by its name in any site language (migration 0038 keeps the column the same)
SEARCH_TEXT_SQL = (
    "public.f_unaccent(lower("
    + "".join(f"coalesce(names->>'{code}', '') || ' ' || " for code in LANGS)
    + "public.f_text_join(aliases)))"
)


class Location(Base):
    """Spain as a tree with INE codes: comunidad -> provincia -> municipio.

    Below a municipality sit localidades (villages, pedanías, parroquias from GeoNames). They are for
    search/autocomplete and a listing's own point only; listings and URLs use the municipality (spec §3).
    """

    __tablename__ = "locations"

    id: Mapped[int] = mapped_column(primary_key=True)
    level: Mapped[str] = mapped_column(String(20))
    parent_id: Mapped[int | None] = mapped_column(ForeignKey("locations.id", ondelete="RESTRICT"))
    # comunidad: CODAUTO (2), provincia: CPRO (2), municipio: CPRO+CMUN (5), localidad: none
    ine_code: Mapped[str | None] = mapped_column(String(5))
    geonames_id: Mapped[int | None] = mapped_column(unique=True)
    slug: Mapped[str] = mapped_column(String(120), unique=True)
    names: Mapped[dict[str, str]] = mapped_column(JSONB)
    aliases: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list, server_default="{}")
    population: Mapped[int | None]
    geog: Mapped[Any | None] = mapped_column(Geography("POINT", srid=4326, spatial_index=False))
    search_text: Mapped[str] = mapped_column(Text, Computed(SEARCH_TEXT_SQL, persisted=True), deferred=True)


class SlugHistory(Base):
    __tablename__ = "slug_history"

    id: Mapped[int] = mapped_column(primary_key=True)
    entity_type: Mapped[str] = mapped_column(String(20))  # section | category | location
    entity_id: Mapped[int]
    lang: Mapped[str] = mapped_column(String(2))  # "*" for locations
    old_slug: Mapped[str] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PostalCode(Base):
    """A Spanish postal code and the municipality it belongs to (GeoNames postal data).

    A code is kept as text: codes start with the province number, and 08001 must not become 8001.
    Nearly every code belongs to one municipality; the few shared by two are stored once per
    municipality, and the visitor picks one.
    """

    __tablename__ = "postal_codes"
    __table_args__ = (CheckConstraint("code ~ '^[0-9]{5}$'", name="ck_postal_codes_code"),)

    code: Mapped[str] = mapped_column(String(5), primary_key=True)
    location_id: Mapped[int] = mapped_column(
        ForeignKey("locations.id", ondelete="CASCADE"), primary_key=True, index=True
    )
