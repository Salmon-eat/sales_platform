from typing import Any

from sqlalchemy import ForeignKey, String
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

Localized = dict[str, str]


SECTION_KINDS = ("listings", "services")
# what a visitor may ask an ad's author for (owner, 2026-12-14): a viewing or a quote; "none" on a category
# switches its section's off (spare parts are not viewed)
REQUEST_KIND_OVERRIDES = ("viewing", "quote", "none")


class Section(Base):
    """Top level: empleo, servicios, vivienda. Enabled/disabled by data, not code.

    kind = listings: vacancies/ads published and closed by managers (Jobs, Housing);
    kind = services: permanent services of the agency (documents, training): content pages with an
    application form, never listings."""

    __tablename__ = "sections"

    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(50), unique=True)
    kind: Mapped[str] = mapped_column(String(20), default="listings", server_default="listings")
    slug: Mapped[Localized] = mapped_column(JSONB)
    name: Mapped[Localized] = mapped_column(JSONB)
    is_enabled: Mapped[bool] = mapped_column(default=True, server_default="true")
    sort: Mapped[int] = mapped_column(default=0, server_default="0")
    # gets its own row of newest ads on the home page (client spec 2.0 §4: Motor, Inmobiliaria)
    home_strip: Mapped[bool] = mapped_column(default=False, server_default="false")
    # viewing | quote: the request a visitor sends an ad's author here; null: none
    request_kind: Mapped[str | None] = mapped_column(String(10))

    categories: Mapped[list["Category"]] = relationship(back_populates="section", lazy="raise")


class Category(Base):
    """Sector (parent_id NULL) or profession (parent = sector)."""

    __tablename__ = "categories"

    id: Mapped[int] = mapped_column(primary_key=True)
    section_id: Mapped[int] = mapped_column(ForeignKey("sections.id", ondelete="RESTRICT"))
    parent_id: Mapped[int | None] = mapped_column(ForeignKey("categories.id", ondelete="RESTRICT"))
    slug: Mapped[Localized] = mapped_column(JSONB)
    name: Mapped[Localized] = mapped_column(JSONB)
    synonyms: Mapped[dict[str, list[str]]] = mapped_column(JSONB, default=dict, server_default="{}")
    # words added from the admin, kept apart from the seed file so seeding never wipes them
    extra_synonyms: Mapped[dict[str, list[str]]] = mapped_column(JSONB, default=dict, server_default="{}")
    icon: Mapped[str | None] = mapped_column(String(50))
    sort: Mapped[int] = mapped_column(default=0, server_default="0")
    is_enabled: Mapped[bool] = mapped_column(default=True, server_default="true")
    seo_text: Mapped[Localized] = mapped_column(JSONB, default=dict, server_default="{}")
    # attribute keys an ad in this category must fill: its own, its sector's or the section's. Kept on
    # the category because a section-wide field (a car's year) is not needed in every category (spare parts)
    required_attributes: Mapped[list[str]] = mapped_column(
        ARRAY(String(50)), default=list, server_default="{}"
    )
    # "Other": the ad names its own trade, and the team sees those names to grow the catalogue
    asks_name: Mapped[bool] = mapped_column(default=False, server_default="false")
    # a salary may be per trip here: each kind whose people make the trips (drivers, couriers), not
    # the dispatchers and managers of the same sector
    pays_per_trip: Mapped[bool] = mapped_column(default=False, server_default="false")
    # null: the section's request kind; viewing | quote | none for a category that differs
    request_kind_override: Mapped[str | None] = mapped_column(String(10))
    # a retired kind takes no new ads but keeps its old ones, its page and its search: the client's catalogue
    # replaced it, and its ads are moved only after a check (the drivers' 36 specialities, 2026-12-09)
    open_for_posts: Mapped[bool] = mapped_column(default=True, server_default="true")
    # the section-wide fields an ad here carries; none named: all of them. Spare parts and machines have no
    # mileage, fuel label or upholstery (master spec 1.2: no car fields for parts or machines)
    section_fields: Mapped[list[str] | None] = mapped_column(ARRAY(String(50)))
    # ads here are compared only with ads of the same value of this field: brakes with brakes, not with
    # tyres (master spec 1.2); none: the whole kind compares together
    compare_by: Mapped[str | None] = mapped_column(String(50))

    section: Mapped[Section] = relationship(back_populates="categories", lazy="raise")
    attributes: Mapped[list["AttributeDefinition"]] = relationship(lazy="raise")

    def takes(self, attribute: "AttributeDefinition") -> bool:
        """Whether an ad here carries this field: its own and its sector's always, a section-wide one
        unless the category lists the section fields it takes."""
        if attribute.section_id is None or self.section_fields is None:
            return True
        return attribute.key in self.section_fields

    def compare_group(self, attributes: dict[str, Any] | None) -> str:
        """What an ad of this kind is compared within: the kind, and the value of its compare_by field."""
        # the id: a Spanish slug can repeat in another section (maquinaria-agricola in jobs and in Motor)
        value = (attributes or {}).get(self.compare_by) if self.compare_by else None
        return f"{self.id}:{value}" if isinstance(value, str) and value else str(self.id)

    def written_words(self) -> list[tuple[str, str]]:
        """Every (language, phrase) that means this category: its names, then the seeded and the learned
        synonyms. The search treats them all alike: a learned word must work wherever a seeded one does."""
        words = [*self.name.items()]
        for known in (self.synonyms or {}, self.extra_synonyms or {}):
            words += [(lang, word) for lang, items in known.items() for word in items]
        return words


class AttributeDefinition(Base):
    """Listing attribute defined either on a category (tier-3 filter, inherited by child categories)
    or on a whole section (listing tags such as "for students", "temporary protection": tier-2 filters
    shown in the whole section). Exactly one of category_id / section_id is set."""

    __tablename__ = "attribute_definitions"

    id: Mapped[int] = mapped_column(primary_key=True)
    category_id: Mapped[int | None] = mapped_column(ForeignKey("categories.id", ondelete="CASCADE"))
    section_id: Mapped[int | None] = mapped_column(ForeignKey("sections.id", ondelete="CASCADE"))
    key: Mapped[str] = mapped_column(String(50))
    type: Mapped[str] = mapped_column(String(20))  # bool | enum | multi_enum | int_range | int | text
    label: Mapped[Localized] = mapped_column(JSONB)
    # a number's unit in 4 languages ("km", "CV"); none for a year or a count
    unit: Mapped[Localized | None] = mapped_column(JSONB)
    # [{"value": "frigorifico", "label": {"es": ..., "en": ..., "uk": ..., "ru": ...}}]
    options: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list, server_default="[]")
    filterable: Mapped[bool] = mapped_column(default=True, server_default="true")
    facet_order: Mapped[int] = mapped_column(default=0, server_default="0")
    # a multi_enum filter where a listing must have every chosen value (equipment), not just one
    match_all: Mapped[bool] = mapped_column(default=False, server_default="false")
    required: Mapped[bool] = mapped_column(default=False, server_default="false")
    seo_indexable: Mapped[bool] = mapped_column(default=False, server_default="false")
