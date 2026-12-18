from collections import defaultdict

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AttributeDefinition, Category, Section
from app.models.i18n import tr
from app.schemas.taxonomy import (
    AdminAttribute,
    AdminCategory,
    AdminSection,
    AttributeOption,
    AttributeOut,
    CategoryNode,
    SectionOut,
    TaxonomyOut,
)
from app.services.attributes import required_keys


async def _load(session: AsyncSession, enabled_only: bool):  # noqa: ANN202
    sections = (await session.scalars(select(Section).order_by(Section.sort, Section.id))).all()
    stmt = select(Category).order_by(Category.sort, Category.id)
    if enabled_only:
        stmt = stmt.where(Category.is_enabled)
    categories = (await session.scalars(stmt)).all()
    attributes = (
        await session.scalars(select(AttributeDefinition).order_by(AttributeDefinition.facet_order))
    ).all()

    attrs_by_category: dict[int, list[AttributeDefinition]] = defaultdict(list)
    attrs_by_section: dict[int, list[AttributeDefinition]] = defaultdict(list)
    for attr in attributes:
        if attr.section_id is not None:
            attrs_by_section[attr.section_id].append(attr)
        else:
            attrs_by_category[attr.category_id].append(attr)  # type: ignore[index]
    children: dict[int | None, list[Category]] = defaultdict(list)
    for category in categories:
        children[category.parent_id].append(category)
    return sections, children, attrs_by_category, attrs_by_section


def _attribute_out(attr: AttributeDefinition, lang: str) -> AttributeOut:
    return AttributeOut(
        key=attr.key,
        type=attr.type,
        label=tr(attr.label, lang),
        unit=tr(attr.unit, lang) if attr.unit else None,
        options=[
            AttributeOption(
                value=o["value"],
                label=tr(o["label"], lang),
                name=tr(o["name"], lang) if o.get("name") else None,
            )
            for o in attr.options
        ],
        filterable=attr.filterable,
        facet_order=attr.facet_order,
        required=attr.required,
        seo_indexable=attr.seo_indexable,
        defined_on=attr.category_id,
    )


def _one_spelling_each(words: list[tuple[str, str]]) -> list[str]:
    """Case aside, one spelling of each word, the first written: the name "Camarero" before the synonym
    "camarero"."""
    kept: dict[str, str] = {}
    for _, word in words:
        kept.setdefault(word.casefold(), word)
    return list(kept.values())


async def build_taxonomy(session: AsyncSession, lang: str) -> TaxonomyOut:
    sections, children, attrs, section_attrs = await _load(session, enabled_only=True)

    def node(
        category: Category, inherited: list[AttributeOut], parent: Category | None = None
    ) -> CategoryNode:
        own = [_attribute_out(a, lang) for a in attrs[category.id]]
        effective = sorted([*inherited, *own], key=lambda a: a.facet_order)
        # a field required everywhere (on its definition) or required in this category
        flagged = {a.key for a in section_attrs[category.section_id] if a.required and category.takes(a)}
        flagged |= {a.key for a in effective if a.required}
        return CategoryNode(
            id=category.id,
            slug=tr(category.slug, lang),
            slugs=category.slug,
            name=tr(category.name, lang),
            icon=category.icon,
            synonyms=category.synonyms.get(lang, []),
            search_words=_one_spelling_each(category.written_words()),
            attributes=effective,
            required=sorted(flagged | required_keys(category, parent)),
            asks_name=category.asks_name,
            open_for_posts=category.open_for_posts,
            section_fields=category.section_fields,
            children=[node(child, effective, category) for child in children[category.id]],
        )

    return TaxonomyOut(
        sections=[
            SectionOut(
                key=s.key,
                # an old section kept for its history may lack a newer language: Spanish then
                slug=tr(s.slug, lang),
                slugs=s.slug,
                name=tr(s.name, lang),
                is_enabled=s.is_enabled,
                kind=s.kind,
                attributes=[_attribute_out(a, lang) for a in section_attrs[s.id]],
                categories=[node(c, []) for c in children[None] if c.section_id == s.id],
            )
            for s in sections
        ]
    )


async def build_admin_taxonomy(session: AsyncSession) -> list[AdminSection]:
    sections, children, attrs, section_attrs = await _load(session, enabled_only=False)

    def node(category: Category) -> AdminCategory:
        return AdminCategory(
            id=category.id,
            parent_id=category.parent_id,
            slug=category.slug,
            name=category.name,
            synonyms=category.synonyms,
            icon=category.icon,
            sort=category.sort,
            is_enabled=category.is_enabled,
            asks_name=category.asks_name,
            open_for_posts=category.open_for_posts,
            pays_per_trip=category.pays_per_trip,
            attributes=[AdminAttribute.model_validate(a, from_attributes=True) for a in attrs[category.id]],
            children=[node(child) for child in children[category.id]],
        )

    return [
        AdminSection(
            id=s.id,
            key=s.key,
            slug=s.slug,
            name=s.name,
            is_enabled=s.is_enabled,
            kind=s.kind,
            sort=s.sort,
            attributes=[AdminAttribute.model_validate(a, from_attributes=True) for a in section_attrs[s.id]],
            categories=[node(c) for c in children[None] if c.section_id == s.id],
        )
        for s in sections
    ]
