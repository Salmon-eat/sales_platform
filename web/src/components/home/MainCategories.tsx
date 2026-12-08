import { ArrowRight } from "lucide-react";
import { getTranslations } from "next-intl/server";

import type { Locale } from "@/i18n/routing";
import { getTaxonomy, orFallback } from "@/lib/api";
import type { Taxonomy } from "@/lib/types";

import { cardTarget, MAIN_CARDS, type MainCard, PHOTO_WIDTHS } from "./main-cards";
import { SectionGridList } from "./SectionPicker";

type Resolved = { card: MainCard; href: string; name: string; panelKey: string };

/** Where a card leads and what it is called: the card has its own name (the client's wording, not the
 * section's menu name). A card of a section the board no longer has is dropped. */
function resolve(card: MainCard, locale: Locale, sections: Taxonomy["sections"], title: (key: string) => string): Resolved | null {
  const target = cardTarget(card, locale, sections);
  return target ? { card, ...target, name: title(card.key) } : null;
}

/** "Main categories": a photo card per direction of the site, in the client's order. */
export async function MainCategories({ locale }: { locale: Locale }) {
  const t = await getTranslations("home");
  // a card may lead to a category, so the addresses come from the whole taxonomy
  const { sections } = await orFallback(getTaxonomy(locale), { sections: [] });
  const cards = MAIN_CARDS.map((card) =>
    resolve(card, locale, sections, (key) => t(`cards.${key}.title` as "cards.choferes.title")),
  ).filter((c): c is Resolved => c !== null);
  const largest = PHOTO_WIDTHS[PHOTO_WIDTHS.length - 1];

  return (
    <section className="home-block" aria-labelledby="main-categories">
      <div className="home-block__head main-categories__head">
        <h2 id="main-categories">{t("mainTitle")}</h2>
        <p>{t("mainLead")}</p>
      </div>
      <SectionGridList
        cards={cards.map(({ card, href, name, panelKey }) => {
          const Icon = card.icon;
          return {
            section: { key: panelKey, href, name },
            className: `section-card section-card--${card.tone}`,
            inside: (
              <>
                <img
                  className="section-card__photo"
                  src={`/home/${card.key}-${largest}.webp`}
                  srcSet={PHOTO_WIDTHS.map((w) => `/home/${card.key}-${w}.webp ${w}w`).join(", ")}
                  sizes="(max-width: 640px) 50vw, 33vw"
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
                <span className="section-card__icon" aria-hidden>
                  <Icon size={26} strokeWidth={2} />
                </span>
                <span className="section-card__title">{name}</span>
                <span className="section-card__text">{t(`cards.${card.key}.text` as "cards.empleo.text")}</span>
                <span className="section-card__go" aria-hidden>
                  <ArrowRight size={18} strokeWidth={2.5} />
                </span>
              </>
            ),
          };
        })}
      />
    </section>
  );
}
