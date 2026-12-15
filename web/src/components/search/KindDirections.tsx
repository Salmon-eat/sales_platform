import { Check } from "lucide-react";
import { CrawlLink as Link } from "@/components/CrawlLink";
import { getTranslations } from "next-intl/server";

import { iconByName } from "@/lib/category-icons";
import { facetValueLabel } from "@/lib/facets";
import { buildDirections } from "@/lib/kind-directions";
import type { Linker, ListState } from "@/lib/list-url";
import { LIST_PAGE_MARK } from "@/lib/navigation-pending";
import type { Pairs } from "@/lib/search-url";
import { sectionUi } from "@/lib/sections";
import type { CategoryNode, SearchResponse } from "@/lib/types";

import { KindSearch, KindShown } from "./KindSearch";
import { KindTile } from "./KindTile";
import { ScrollRow } from "./ScrollRow";

type Props = {
  uiKey: string;
  categories: CategoryNode[];
  data: SearchResponse;
  pairs: Pairs;
  state: ListState;
  link: Linker;
};

/**
 * The big photo cards of a section's directions (Motor: vehicles, machinery, parts) and, under the open
 * one, its row of photo cards. What they hold is built by lib/kind-directions; this draws it.
 */
export async function KindDirections({ uiKey, ...input }: Props) {
  const [t, tPage] = await Promise.all([getTranslations("search"), getTranslations(`banners.${uiKey}` as "banners.motor")]);
  const model = buildDirections({
    ...input,
    ui: sectionUi(uiKey),
    labels: {
      direction: (key) => tPage(`directions.${key}.name`),
      facetValue: (group, value, label) => facetValueLabel(group, value, label, t),
    },
  });
  if (!model) return null;
  const open = model.open;
  const OpenIcon = iconByName(model.cards.find((c) => c.on)?.icon ?? null);

  const row = open && (
    <ScrollRow className="kind-tiles kind-tiles--photos" label={open.label}>
      {open.tiles.map((tile) => (
        <KindShown key={tile.key} kindKey={tile.key}>
          <KindTile tile={tile} countLabel={(count) => t("foundAds", { count })} />
        </KindShown>
      ))}
    </ScrollRow>
  );

  return (
    // a card changes the list below it: the list dims while it comes
    <div className="container kind-directions" {...LIST_PAGE_MARK}>
      {/* three cards in a row on a computer; on a phone they scroll sideways, with an arrow to say so */}
      <ScrollRow className="kind-directions__cards" label={tPage("kind")}>
        {model.cards.map((card) => {
          const Icon = iconByName(card.icon);
          return (
            <Link
              key={card.key}
              href={card.href}
              scroll={false}
              className={card.on ? "direction-card direction-card--on" : "direction-card"}
              aria-current={card.on ? "page" : undefined}
            >
              <img src={card.photo} alt="" width={480} height={270} className="direction-card__photo" />
              <span className="direction-card__name">
                <Icon size={26} strokeWidth={1.8} aria-hidden />
                {card.label}
              </span>
              {card.on && (
                <span className="direction-card__check" aria-hidden>
                  <Check size={18} strokeWidth={3} />
                </span>
              )}
            </Link>
          );
        })}
      </ScrollRow>
      {open && (
        <section className="direction-panel" aria-label={open.label}>
          <header className="direction-panel__head">
            <OpenIcon size={24} strokeWidth={1.8} aria-hidden />
            <h2>{tPage("dirHead", { name: open.label })}</h2>
            <p>{tPage(`directions.${open.key}.hint`)}</p>
          </header>
          {/* even a short row: its words reach the kinds inside (a make finds "Cars") (owner, 2026-12-15) */}
          <KindSearch index={open.searchIndex}>{row}</KindSearch>
        </section>
      )}
    </div>
  );
}
