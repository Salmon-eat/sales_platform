import assert from "node:assert/strict";
import { test } from "node:test";

import { directionsLine, toggleDirection } from "@/lib/pro-directions";

const OPTIONS = { motor: ["publish", "catalogue", "enquiries", "promote"], jobs: ["publish", "candidates"] };

test("a direction goes on and off; its needs keep the direction's order", () => {
  let choice = toggleDirection(OPTIONS, {}, "motor");
  assert.deepEqual(choice, { motor: [] });
  choice = toggleDirection(OPTIONS, choice, "motor", "promote");
  choice = toggleDirection(OPTIONS, choice, "motor", "publish");
  assert.deepEqual(choice, { motor: ["publish", "promote"] });
  choice = toggleDirection(OPTIONS, choice, "motor", "promote");
  assert.deepEqual(choice, { motor: ["publish"] });
  // a need ticked on a direction not chosen yet chooses it
  assert.deepEqual(toggleDirection(OPTIONS, {}, "jobs", "candidates"), { jobs: ["candidates"] });
  assert.deepEqual(toggleDirection(OPTIONS, choice, "motor"), {});
});

test("a need the API does not offer for the direction is not kept", () => {
  assert.deepEqual(toggleDirection(OPTIONS, {}, "jobs", "catalogue"), { jobs: [] });
});

test("the team reads each direction with its needs", () => {
  const line = directionsLine({ motor: ["publish", "promote"], jobs: [] }, (d) => d.toUpperCase(), (n) => n[0]);
  assert.equal(line, "MOTOR: p, p · JOBS");
  assert.equal(directionsLine({}, String, String), "");
});
