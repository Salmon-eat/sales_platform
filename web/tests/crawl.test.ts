import assert from "node:assert/strict";
import { test } from "node:test";

import { crawlLinkProps, isCrawlTrap } from "@/lib/crawl";

test("a clean path or pagination alone is followable", () => {
  assert.equal(isCrawlTrap("/ua/robota/budivnytstvo"), false);
  assert.equal(isCrawlTrap("/es/empleo/transporte?page=3"), false);
  assert.equal(isCrawlTrap("/es/empleo#list"), false);
});

test("filters, a search or a sign-in with a way back are a trap, in any order", () => {
  assert.equal(isCrawlTrap("/ua/robota/okhorona/mashynist-ekskavatora?no_language=1&posted=3d"), true);
  assert.equal(isCrawlTrap("/es/empleo?page=2&posted=7d"), true);
  assert.equal(isCrawlTrap("/es/empleo?posted=7d&page=2"), true);
  assert.equal(isCrawlTrap("/ua/robota?a.official=1"), true);
  assert.equal(isCrawlTrap("/fr/connexion?next=%2Fes%2Fempleo"), true);
});

test("a trap link gets nofollow next to its own rel and no prefetch", () => {
  assert.deepEqual(crawlLinkProps("/es/empleo?q=chofer"), { rel: "nofollow", prefetch: false });
  assert.deepEqual(crawlLinkProps("/es/empleo?page=2&q=x", "next"), { rel: "next nofollow", prefetch: false });
  assert.deepEqual(crawlLinkProps("/es/empleo?page=2", "next"), { rel: "next" });
  assert.deepEqual(crawlLinkProps("/es/empleo?posted=1d", "nofollow"), { rel: "nofollow", prefetch: false });
  assert.deepEqual(crawlLinkProps("/es/empleo"), {});
});
