import assert from "node:assert/strict";
import { test } from "node:test";

import { POPUP_TOP_PX, scrollToShow } from "@/lib/popup-scroll";

test("a row in sight leaves the list where it is", () => {
  assert.equal(scrollToShow(100, 300, 200, 40), 100);
});

test("a row below the bottom edge scrolls up just enough to show it", () => {
  assert.equal(scrollToShow(0, 300, 320, 40), 60);
});

test("a row above, or hidden under the sticky top row, scrolls down to sit below that row", () => {
  assert.equal(scrollToShow(200, 300, 210, 40), 210 - POPUP_TOP_PX);
  // the first row: never past the top
  assert.equal(scrollToShow(50, 300, 10, 40), 0);
});
