import type { SectionUi } from "@/lib/sections";
import type { CardTag } from "@/lib/types";

/** on a card the chips under the facts: a few, like the client's page (SECTION_UI.cardChips changes it) */
const DEFAULT_CHIPS = 3;

export type CardFact = { key: string; icon: string; text: string };

/**
 * The facts a section's card names with icons (SECTION_UI.cardFacts), in that order, and the other tags
 * left as chips. A fact the ad does not have is left out. `words` gives a fact's words from its value
 * ("2 hab.") or null to keep the tag's own words ("Diésel", "Planta: 3").
 */
export function cardFacts(
  tags: CardTag[],
  ui: Pick<SectionUi, "cardFacts" | "cardHides" | "cardChips">,
  words: (key: string, value: string) => string | null,
): { facts: CardFact[]; chips: CardTag[] } {
  const wanted = ui.cardFacts ?? [];
  const factKeys = new Set(wanted.map((f) => f.key));
  const hidden = new Set(ui.cardHides ?? []);
  const facts = wanted.flatMap((fact) => {
    const tag = tags.find((tg) => tg.key === fact.key);
    if (!tag?.value) return [];
    return [{ ...fact, text: words(fact.key, tag.value) ?? tag.label }];
  });
  const chips = tags
    .filter((tg) => !factKeys.has(tg.key) && !hidden.has(tg.key.split(".")[0]))
    .slice(0, ui.cardChips ?? DEFAULT_CHIPS);
  return { facts, chips };
}
