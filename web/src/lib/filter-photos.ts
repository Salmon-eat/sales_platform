import type { FilterBlock } from "@/lib/sections";

/**
 * The photo of a filter value, for a block shown as photo cards (Motor's vehicle types):
 * public/kinds/<dir>/<attribute>/<value>.webp, the attribute without its "a.". A group listed in
 * `partial` has photos for the listed values only; the others show their words alone.
 */
export function valuePhotos(block: Pick<FilterBlock, "photos">, groupKey: string): ((value: string) => string | undefined) | undefined {
  const photos = block.photos;
  if (!photos) return undefined;
  const only = photos.partial?.[groupKey];
  const attribute = groupKey.replace(/^a\./, "");
  return (value) => (!only || only.includes(value) ? `/kinds/${photos.dir}/${attribute}/${value}.webp` : undefined);
}
