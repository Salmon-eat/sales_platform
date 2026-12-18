from typing import Any

from pydantic import BaseModel, Field

Localized = dict[str, str]


# ---------- public: one language ----------


class AttributeOption(BaseModel):
    value: str
    label: str
    # the bare name where it differs in use from the label (a language: "Іспанська" vs "Іспанською")
    name: str | None = None


class AttributeOut(BaseModel):
    key: str
    type: str
    label: str
    unit: str | None = Field(None, description="a number's unit: km, CV")
    options: list[AttributeOption]
    filterable: bool
    facet_order: int
    required: bool
    seo_indexable: bool
    defined_on: int | None = Field(
        description="category id where the attribute is defined (may be a parent); null for section tags"
    )


class CategoryNode(BaseModel):
    id: int
    slug: str
    slugs: Localized
    name: str
    icon: str | None
    synonyms: list[str]
    search_words: list[str] = Field(
        default_factory=list,
        description="every name and synonym in every language, learned ones too: a page's quick filter of "
        "its kinds finds them by what visitors type, whatever their language",
    )
    attributes: list[AttributeOut] = Field(description="own + inherited from the parent sector")
    required: list[str] = Field(
        default_factory=list, description="attribute keys an ad here must fill, section tags included"
    )
    asks_name: bool = Field(False, description="the ad names its own trade here (other_profession)")
    open_for_posts: bool = Field(True, description="false: a retired kind, no new ads; old ones stay")
    section_fields: list[str] | None = Field(
        None, description="the section's fields an ad here carries; null: all of them (spare parts: few)"
    )
    children: list["CategoryNode"] = Field(default_factory=list)


class SectionOut(BaseModel):
    key: str
    slug: str
    slugs: Localized
    name: str
    is_enabled: bool
    kind: str = Field(description="listings (vacancies, ads) or services (permanent agency services)")
    attributes: list[AttributeOut] = Field(description="listing tags of the whole section")
    categories: list[CategoryNode]


class TaxonomyOut(BaseModel):
    sections: list[SectionOut]


# ---------- admin: every language ----------


class AdminAttribute(BaseModel):
    id: int
    key: str
    type: str
    label: Localized
    unit: Localized | None = None
    options: list[dict[str, Any]]
    filterable: bool
    facet_order: int
    required: bool
    seo_indexable: bool


class AdminCategory(BaseModel):
    id: int
    parent_id: int | None
    slug: Localized
    name: Localized
    synonyms: dict[str, list[str]]
    icon: str | None
    sort: int
    is_enabled: bool
    asks_name: bool = False
    open_for_posts: bool = True
    pays_per_trip: bool = Field(False, description="a salary may be per trip in this kind")
    attributes: list[AdminAttribute]
    children: list["AdminCategory"] = Field(default_factory=list)


class AdminSection(BaseModel):
    id: int
    key: str
    slug: Localized
    name: Localized
    is_enabled: bool
    kind: str = Field(description="listings (vacancies, ads) or services (permanent agency services)")
    sort: int
    attributes: list[AdminAttribute] = Field(description="listing tags of the whole section")
    categories: list[AdminCategory]
