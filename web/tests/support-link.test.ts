import assert from "node:assert/strict";
import test from "node:test";

import { supportToken, withoutSupportToken } from "@/lib/support-link";

const token = "Ab3_-xY9Ab3_-xY9Ab3_-xY9";

test("a support letter's link names its conversation", () => {
  assert.equal(supportToken(`?support=${token}`), token);
  assert.equal(supportToken(`?q=van&support=${token}`), token);
});

test("an address without a token, or with junk, opens nothing", () => {
  assert.equal(supportToken(""), null);
  assert.equal(supportToken("?support=short"), null);
  assert.equal(
    supportToken("?support=%3Cscript%3Ealert(1)%3C%2Fscript%3E"),
    null,
  );
});

test("the token leaves the address and the rest stays", () => {
  assert.equal(
    withoutSupportToken(`https://citobazar.com/ua?q=van&support=${token}`),
    "https://citobazar.com/ua?q=van",
  );
  assert.equal(
    withoutSupportToken(`https://citobazar.com/ua?support=${token}`),
    "https://citobazar.com/ua",
  );
});
