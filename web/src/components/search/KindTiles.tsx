import { CrawlLink as Link } from "@/components/CrawlLink";
import { getTranslations } from "next-intl/server";

import { iconByName } from "@/lib/category-icons";
import { facetValueLabel } from "@/lib/facets";
import { KIND_SEARCH_FROM } from "@/lib/kind-search";
import { buildKindTiles } from "@/lib/kind-tiles";
import type { Linker, ListState } from "@/lib/list-url";
import { LIST_PAGE_MARK, toggleMark } from "@/lib/navigation-pending";
import type { Pairs } from "@/lib/search-url";
import { isJobsSection, sectionUi } from "@/lib/sections";
import type { CategoryNode, SearchResponse } from "@/lib/types";

import { KindCatalogue } from "./KindCatalogue";
import { KindSearch, KindShown } from "./KindSearch";
import { ScrollRow } from "./ScrollRow";

type Props = {
  /** the SECTION_UI entry the row follows: the section's, or a category page's (lib/sections) */
  uiKey: string;
  /** the tiles: a section's categories, or the kinds inside a category on a category page */
  categories: CategoryNode[];
  level: "sector" | "profession";
  data: SearchResponse;
  pairs: Pairs;
  state: ListState;
  link: Linker;
};

/**
 * The row of tiles under a section's head, sideways with arrows when it is too long, and the families'
 * catalogue below it. What they hold is built by lib/kind-tiles from the section's data; this draws it.
 */
export async function KindTiles({ uiKey, ...input }: Props) {
  const t = await getTranslations("search");
  // the page's words: the keys its configuration names are checked against the messages (lib/message-keys)
  const tPage = await getTranslations(
    `banners.${uiKey}` as "banners.inmobiliaria",
  );
  const tMenu = await getTranslations("menu");
  const model = buildKindTiles({
    ...input,
    ui: sectionUi(uiKey),
    labels: {
      all: t("allKinds"),
      quick: (key) => tPage(`quick.${key}`),
      family: (key) => tMenu(`groups.${key}`),
      facetValue: (group, value, label) =>
        facetValueLabel(group, value, label, t),
    },
  });
  if (!model) return null;
  // vacancies on the jobs pages, ads everywhere else
  const countKey = isJobsSection(input.state.section.key)
    ? "found"
    : "foundAds";

  const row = (
    <>
      <ScrollRow
        className={[
          "kind-tiles",
          model.withPhotos && "kind-tiles--photos",
          model.rows === 2 && "kind-tiles--rows-2",
        ]
          .filter(Boolean)
          .join(" ")}
        label={t("categoriesAds")}
      >
        {model.tiles.map((tile) => {
          const Icon = iconByName(tile.icon);
          const link = (
            <Link
              key={tile.key}
              href={tile.href}
              scroll={false}
              rel={tile.nofollow ? "nofollow" : undefined}
              className={[
                "kind-tile",
                tile.photo && "kind-tile--photo",
                tile.on && "kind-tile--on",
              ]
                .filter(Boolean)
                .join(" ")}
              aria-current={tile.on ? "page" : undefined}
              {...(tile.choice ? toggleMark(tile.choice) : {})}
            >
              {tile.photo && (
                <img
                  src={tile.photo}
                  alt=""
                  width={240}
                  height={160}
                  loading="lazy"
                  className="kind-tile__photo"
                />
              )}
              {/* on a photo the icon sits small before the name, as in the client's mock-up */}
              <Icon size={tile.photo ? 16 : 24} strokeWidth={1.8} aria-hidden />
              <span>{tile.label}</span>
              {tile.count !== undefined && (
                <small className="kind-tile__count">
                  {t(countKey, { count: tile.count })}
                </small>
              )}
            </Link>
          );
          // "all" stays whatever is typed: it is the way back
          return tile.key === "all" ? (
            link
          ) : (
            <KindShown key={tile.key} kindKey={tile.key}>
              {link}
            </KindShown>
          );
        })}
      </ScrollRow>
      {model.catalogue && (
        <KindCatalogue
          catalogue={model.catalogue}
          summary={tPage("all", { count: model.catalogue.total })}
        />
      )}
    </>
  );

  return (
    // a tile changes the list below it: the list dims while it comes
    <div className="container" {...LIST_PAGE_MARK}>
      {Object.keys(model.searchIndex).length >= KIND_SEARCH_FROM ? (
        <KindSearch index={model.searchIndex}>{row}</KindSearch>
      ) : (
        row
      )}
    </div>
  );
}
