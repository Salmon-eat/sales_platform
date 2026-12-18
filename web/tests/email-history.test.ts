import assert from "node:assert/strict";
import { test } from "node:test";

import {
  emailFilters,
  historyApi,
  historyHref,
  statusBadge,
  totalCount,
} from "@/lib/email-history";

const KINDS = ["code", "payment_ok"];

test("each status gets its own badge and an unknown one is grey", () => {
  assert.equal(statusBadge("sent"), "badge--active");
  assert.equal(statusBadge("queued"), "badge--pending");
  assert.equal(statusBadge("failed"), "badge--rejected");
  assert.equal(statusBadge("skipped"), "badge--muted");
  assert.equal(statusBadge("whatever"), "badge--muted");
});

test("the address is read within the API's limits; unknown values mean all", () => {
  assert.deepEqual(
    emailFilters(
      { q: "ana", kind: "code", status: "failed", page: "3" },
      KINDS,
    ),
    {
      q: "ana",
      kind: "code",
      status: "failed",
      page: 3,
    },
  );
  assert.deepEqual(
    emailFilters({ kind: "nope", status: "all", page: "-2" }, KINDS),
    {
      q: "",
      kind: "",
      status: null,
      page: 1,
    },
  );
  assert.equal(emailFilters({ page: "99999" }, KINDS).page, 1000);
  assert.equal(
    Array.from(emailFilters({ q: "😀".repeat(150) }, KINDS).q).length,
    100,
  );
});

test("links keep the other filters, and another tab starts from page one", () => {
  const filters = emailFilters(
    { q: "ana_b", kind: "code", status: "sent", page: "4" },
    KINDS,
  );
  assert.equal(
    historyHref(filters, { page: 5 }),
    "/admin/emails?q=ana_b&kind=code&status=sent&page=5",
  );
  assert.equal(
    historyHref(filters, { status: "failed" }),
    "/admin/emails?q=ana_b&kind=code&status=failed",
  );
  assert.equal(
    historyHref(filters, { status: null }),
    "/admin/emails?q=ana_b&kind=code",
  );
  assert.equal(historyHref(emailFilters({}, KINDS), {}), "/admin/emails");
  assert.equal(
    historyApi(filters),
    "/admin/emails?q=ana_b&kind=code&status=sent&page=4",
  );
});

test("the all tab counts every status", () => {
  assert.equal(totalCount({ queued: 1, sent: 2, failed: 0, skipped: 3 }), 6);
  assert.equal(totalCount({}), 0);
});
