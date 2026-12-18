import assert from "node:assert/strict";
import test from "node:test";

import { isClosedConnection } from "@/lib/closed-connection";

const failed = (code: string) =>
  Object.assign(new TypeError("fetch failed"), { cause: { code } });

test("a connection the API closed is told apart from other failures", () => {
  assert.equal(isClosedConnection(failed("UND_ERR_SOCKET")), true);
  assert.equal(isClosedConnection(failed("ECONNRESET")), true);
  // the API is down or the name does not resolve: sending again would not help
  assert.equal(isClosedConnection(failed("ECONNREFUSED")), false);
  assert.equal(isClosedConnection(new Error("other")), false);
  assert.equal(isClosedConnection(null), false);
});
