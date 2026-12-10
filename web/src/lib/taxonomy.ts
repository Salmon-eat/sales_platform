/** A category's stable key: its Spanish slug, the same in every language (config, messages and the API
 * name categories by it). The localized `slug` is only for addresses. An older API may lack `slugs`. */
export const categoryKey = (category: { slug: string; slugs?: Partial<Record<string, string>> }): string =>
  category.slugs?.es ?? category.slug;
