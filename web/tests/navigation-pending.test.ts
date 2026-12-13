import assert from "node:assert/strict";
import { test } from "node:test";

import { leadsElsewhere, navStore, looksSwitched, scopeOf, startsNavigation, waitsForPage } from "@/lib/navigation-pending";

const HERE = "https://citobazar.com/ua/transport/avto?a.fuel=diesel";
const plain = { button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false };
const link = (href: string, extra: Partial<{ target: string; hasDownload: boolean }> = {}) => ({
  href,
  target: "",
  hasDownload: false,
  ...extra,
});

test("another page of the site loads; the same page, a #spot, other sites and apps do not", () => {
  assert.equal(leadsElsewhere("/ua/transport/avto?a.fuel=gasolina", HERE), true);
  assert.equal(leadsElsewhere("/ua/transport/moto", HERE), true);
  assert.equal(leadsElsewhere(HERE, HERE), false);
  assert.equal(leadsElsewhere(`${HERE}#filters`, HERE), false);
  assert.equal(leadsElsewhere("https://example.com/", HERE), false);
  assert.equal(leadsElsewhere("tel:+34600000000", HERE), false);
  assert.equal(leadsElsewhere("mailto:a@b.c", HERE), false);
});

test("a click opening a new tab, a download or another button starts nothing here", () => {
  const to = "/ua/transport/moto";
  assert.equal(startsNavigation(plain, link(to), HERE), true);
  assert.equal(startsNavigation({ ...plain, ctrlKey: true }, link(to), HERE), false);
  assert.equal(startsNavigation({ ...plain, metaKey: true }, link(to), HERE), false);
  assert.equal(startsNavigation({ ...plain, shiftKey: true }, link(to), HERE), false);
  assert.equal(startsNavigation({ ...plain, button: 1 }, link(to), HERE), false);
  assert.equal(startsNavigation(plain, link(to, { target: "_blank" }), HERE), false);
  assert.equal(startsNavigation(plain, link(to, { target: "_self" }), HERE), true);
  assert.equal(startsNavigation(plain, link(to, { hasDownload: true }), HERE), false);
  assert.equal(startsNavigation(plain, link(""), HERE), false);
});

test("a link on a list page changes the list, unless it is one of the cards", () => {
  // stands in for a DOM element: which marked areas it sits inside
  const inside = (...areas: string[]) =>
    ({ closest: (selector: string) => (areas.some((a) => selector.includes(a)) ? {} : null) }) as unknown as Element;
  assert.equal(scopeOf(inside("data-list-page")), "list");
  assert.equal(scopeOf(inside("data-list-page", "data-list-items")), "page");
  assert.equal(scopeOf(inside()), "page");
});

test("the store: a start is pending until its page comes; an old timer never ends a newer start", () => {
  const seen: boolean[] = [];
  const stop = navStore.subscribe(() => seen.push(navStore.get().pending));
  navStore.start("list");
  const first = navStore.get();
  assert.deepEqual([first.pending, first.scope], [true, "list"]);
  navStore.start("page");
  navStore.finish(first.id); // the first one's give-up timer
  assert.equal(navStore.get().pending, true);
  navStore.finish();
  assert.equal(navStore.get().pending, false);
  navStore.finish(); // nothing pending: no news
  stop();
  assert.deepEqual(seen, [true, true, false]);
});

test("a waiting choice looks switched after an odd number of clicks; every click is kept", () => {
  assert.equal(looksSwitched(["tile"], "tile"), true);
  assert.equal(looksSwitched(["tile", "a.fuel:diesel", "tile"], "tile"), false);
  assert.equal(looksSwitched(["a.fuel:diesel"], "tile"), false);
  // the click whose page is coming counts too: three clicks on one choice end switched
  assert.equal(looksSwitched(["tile", "tile", "tile"], "tile"), true);
});

test("a choice waits only for the same list on its way, never for another page", () => {
  assert.equal(waitsForPage("kind:coches", { pending: true, scope: "list", id: 3 }), true);
  // another section or an ad is coming: the click goes as a plain link
  assert.equal(waitsForPage("kind:coches", { pending: true, scope: "page", id: 3 }), false);
  assert.equal(waitsForPage("kind:coches", { pending: false, scope: "list", id: 3 }), false);
  assert.equal(waitsForPage(null, { pending: true, scope: "list", id: 3 }), false);
});
