import assert from "node:assert/strict";
import { test } from "node:test";

import { emailStatus, statusBadge } from "@/lib/email-history";

test("each status gets its own badge and an unknown one is grey", () => {
  assert.equal(statusBadge("sent"), "badge--active");
  assert.equal(statusBadge("queued"), "badge--pending");
  assert.equal(statusBadge("failed"), "badge--rejected");
  assert.equal(statusBadge("skipped"), "badge--muted");
  assert.equal(statusBadge("whatever"), "badge--muted");
});

test("only a known status is read from the address", () => {
  assert.equal(emailStatus("failed"), "failed");
  assert.equal(emailStatus("all"), null);
  assert.equal(emailStatus(undefined), null);
});
