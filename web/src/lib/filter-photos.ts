import type { FilterBlock } from "@/lib/sections";

/**
 * The photo of a filter value, for a block shown as photo cards (Motor's vehicle types):
 * public/kinds/<dir>/<attribute>/<value>.webp, the attribute without its "a.".
 */
export function valuePhotos(block: Pick<FilterBlock, "photos">, groupKey: string): ((value: string) => string) | undefined {
  const photos = block.photos;
  if (!photos) return undefined;
  const attribute = groupKey.replace(/^a\./, "");
  return (value) => `/kinds/${photos.dir}/${attribute}/${value}.webp`;
}
