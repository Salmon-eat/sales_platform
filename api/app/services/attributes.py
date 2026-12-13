"""Which attribute definitions apply to a listing or a search: the section's tags + the category's own
and inherited ones. The single place for this rule (listing form, validation, search, card page)."""

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AttributeDefinition, Category
from app.services.listing_rules import AttributeSpec


async def attribute_definitions(
    session: AsyncSession,
    *,
    section_id: int | None,
    category: Category | None,
    filterable_only: bool = False,
) -> list[AttributeDefinition]:
    """Section tags first (tier 2), then category attributes (tier 3), each by facet_order; of the
    section's, only those the category takes (spare parts have no mileage)."""
    rows = await _all_definitions(
        session, section_id=section_id, category=category, filterable_only=filterable_only
    )
    return [a for a in rows if category is None or category.takes(a)]


async def _all_definitions(
    session: AsyncSession, *, section_id: int | None, category: Category | None, filterable_only: bool = False
) -> list[AttributeDefinition]:
    owners = []
    if section_id is not None:
        owners.append(AttributeDefinition.section_id == section_id)
    if category is not None:
        ids = [category.id] + ([category.parent_id] if category.parent_id else [])
        owners.append(AttributeDefinition.category_id.in_(ids))
    if not owners:
        return []
    stmt = select(AttributeDefinition).where(or_(*owners))
    if filterable_only:
        stmt = stmt.where(AttributeDefinition.filterable)
    rows = (await session.scalars(stmt)).all()
    return sorted(rows, key=lambda a: (a.section_id is None, a.facet_order, a.id))


def required_keys(category: Category, parent: Category | None) -> set[str]:
    """Keys an ad in the category must fill: the category's own list plus its sector's."""
    return {*category.required_attributes, *(parent.required_attributes if parent else [])}


async def attribute_specs(session: AsyncSession, category: Category) -> list[AttributeSpec]:
    """What an ad in the category may and must carry, for validating it."""
    rows = await _all_definitions(session, section_id=category.section_id, category=category)
    parent = await session.get(Category, category.parent_id) if category.parent_id else None
    required = required_keys(category, parent)
    return [
        AttributeSpec(
            a.key,
            a.type,
            tuple(o["value"] for o in a.options),
            category.takes(a) and (a.required or a.key in required),
            offered=category.takes(a),
        )
        for a in rows
    ]
