import type { Messages } from "next-intl";

/**
 * Message keys the configuration names (SECTION_UI, SECTION_BANNERS), checked against the messages: a key
 * with no words fails the type check instead of showing up raw on the page.
 */
type Banners = Messages["banners"];
type KeysUnder<Field extends string> = {
  [Page in keyof Banners]: Banners[Page] extends Record<Field, infer Words> ? keyof Words & string : never;
}[keyof Banners];

/** a page's short card (banners.<page>.quick.<key>) */
export type QuickKey = KeysUnder<"quick">;
/** a promise on a page's banner (banners.<page>.ticks.<key>) */
export type TickKey = KeysUnder<"ticks">;
/** a direction of a page's catalogue (banners.<page>.directions.<key>) */
export type DirectionKey = KeysUnder<"directions">;
/** a family of kinds in the menus (menu.groups.<key>) */
export type FamilyKey = keyof Messages["menu"]["groups"] & string;

type Search = Messages["search"];
type BlockGroup = "driverBlocks" | "motorBlocks" | "listBlocks";
type KindPage = { [Page in keyof Banners]: Banners[Page] extends Record<"kind", string> ? Page & string : never }[keyof Banners];
/** the heading of a block of filters: search.<group>.<key>, or a page's word for its kinds (banners.<page>.kind) */
export type BlockTitleKey =
  | { [Group in BlockGroup]: `search.${Group}.${keyof Search[Group] & string}` }[BlockGroup]
  | `banners.${KindPage}.kind`;
