import assert from "node:assert/strict";
import { test } from "node:test";

import { toggleDirection } from "@/lib/pro-directions";

test("a direction goes on and off; its needs keep the direction's order", () => {
  let choice = toggleDirection({}, "motor");
  assert.deepEqual(choice, { motor: [] });
  choice = toggleDirection(choice, "motor", "promote");
  choice = toggleDirection(choice, "motor", "publish");
  assert.deepEqual(choice, { motor: ["publish", "promote"] });
  choice = toggleDirection(choice, "motor", "promote");
  assert.deepEqual(choice, { motor: ["publish"] });
  // a need ticked on a direction not chosen yet chooses it
  assert.deepEqual(toggleDirection({}, "jobs", "candidates"), { jobs: ["candidates"] });
  assert.deepEqual(toggleDirection(choice, "motor"), {});
});
