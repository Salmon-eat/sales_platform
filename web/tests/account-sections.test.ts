import assert from "node:assert/strict";
import { test } from "node:test";

import { accountSection, accountSectionHref, recentActivity } from "@/lib/account-sections";
import type { Candidate, Chat } from "@/lib/types";

test("the address picks a section; old tab names still land in the right one", () => {
  assert.equal(accountSection(undefined, true), "overview");
  assert.equal(accountSection("ads", true), "ads");
  assert.equal(accountSection("chats", true), "messages");
  assert.equal(accountSection("applied", true), "requests");
  assert.equal(accountSection("nonsense", true), "overview");
});

test("a guest opens only the lists this browser keeps", () => {
  assert.equal(accountSection("saved", false), "saved");
  assert.equal(accountSection("applied", false), "requests");
  assert.equal(accountSection("chats", false), "overview");
  assert.equal(accountSection("settings", false), "overview");
});

test("the overview is the account page itself, the others carry their tab", () => {
  assert.equal(accountSectionHref("/ua/kabinet", "overview"), "/ua/kabinet");
  assert.equal(accountSectionHref("/ua/kabinet", "ads"), "/ua/kabinet?tab=ads");
});

const chat = (fields: Partial<Chat>) => ({ other_name: "Ana", listing_title: "Flat", unread: 0, ...fields }) as Chat;
const candidate = (fields: Partial<Candidate>) => ({ name: "Ivan", listing_title: "Driver", ...fields }) as Candidate;

test("recent activity mixes chats and candidates, newest first, each with its own data", () => {
  const lines = recentActivity(
    [chat({ last_at: "2026-12-10T10:00:00Z", unread: 2 }), chat({ last_at: "2026-12-12T10:00:00Z", other_name: "Luis" })],
    [candidate({ created_at: "2026-12-11T10:00:00Z" })],
  );
  assert.deepEqual(
    lines.map((l) => [l.type, l.who, l.unread]),
    [
      ["message", "Luis", 0],
      ["candidate", "Ivan", 0],
      ["message", "Ana", 2],
    ],
  );
  assert.deepEqual(recentActivity([], []), []);
  assert.equal(recentActivity([chat({ last_at: "2026-12-10T10:00:00Z" })], [], 0).length, 0);
});
