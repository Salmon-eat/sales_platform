import assert from "node:assert/strict";
import { test } from "node:test";

import {
  accountButton,
  accountLabel,
  accountTitle,
  GUEST,
  knownHere,
  parseMe,
  parseMeResume,
  sameMe,
  toMeAccount,
  unreadBadge,
} from "@/lib/me";

const ana = { id: 7, name: "Ana María López", email: "ana@example.com" };

test("toMeAccount keeps only what pages show", () => {
  const full = { ...ana, phone: "+34 600 000 000", role: "user", lang: "es", avatar: null, created_at: "x" };
  assert.deepEqual(toMeAccount(full), ana);
  assert.deepEqual(toMeAccount({ id: 3, name: "", email: null }), { id: 3, name: null, email: null });
});

test("toMeAccount turns anything malformed into a guest", () => {
  for (const value of [null, undefined, "ana", 7, {}, { id: "7" }, { id: 1.5 }]) {
    assert.equal(toMeAccount(value), null);
  }
});

test("parseMe reads a signed-in answer", () => {
  assert.deepEqual(parseMe({ account: ana, unread: 4 }), { account: ana, unread: 4 });
});

test("parseMe: a guest never has unread messages, odd counts become zero", () => {
  assert.deepEqual(parseMe({ account: null, unread: 5 }), GUEST);
  assert.deepEqual(parseMe({ account: ana, unread: -2 }), { account: ana, unread: 0 });
  assert.deepEqual(parseMe({ account: ana, unread: "3" }), { account: ana, unread: 0 });
  assert.deepEqual(parseMe({ account: ana }), { account: ana, unread: 0 });
});

test("parseMe: broken or empty answers are a guest", () => {
  for (const value of [null, undefined, "x", [], {}, { account: { name: "no id" } }]) {
    assert.deepEqual(parseMe(value), GUEST);
  }
});

test("parseMeResume needs the owner and a headline", () => {
  assert.deepEqual(parseMeResume({ ownerId: 7, title: "Driver C+E", hasFile: true }), {
    ownerId: 7,
    title: "Driver C+E",
    hasFile: true,
  });
  assert.deepEqual(parseMeResume({ ownerId: 7, title: "Driver" }), { ownerId: 7, title: "Driver", hasFile: false });
  assert.equal(parseMeResume({ title: "Driver", hasFile: true }), null);
  assert.equal(parseMeResume({ ownerId: "7", title: "Driver" }), null);
  assert.equal(parseMeResume({ ownerId: 7, title: "" }), null);
  assert.equal(parseMeResume(null), null);
});

test("sameMe compares what is drawn", () => {
  assert.equal(sameMe(GUEST, { account: null, unread: 0 }), true);
  assert.equal(sameMe({ account: ana, unread: 1 }, { account: { ...ana }, unread: 1 }), true);
  assert.equal(sameMe({ account: ana, unread: 1 }, { account: ana, unread: 2 }), false);
  assert.equal(sameMe({ account: ana, unread: 0 }, { account: { ...ana, name: "Ana" }, unread: 0 }), false);
  assert.equal(sameMe({ account: ana, unread: 0 }, { account: { ...ana, id: 8 }, unread: 0 }), false);
  assert.equal(sameMe(GUEST, { account: ana, unread: 0 }), false);
});

test("accountLabel shows the first name, else the fallback", () => {
  assert.equal(accountLabel(ana, "Account"), "Ana");
  assert.equal(accountLabel({ ...ana, name: "  Olena  Petrenko " }, "Account"), "Olena");
  assert.equal(accountLabel({ ...ana, name: null }, "Account"), "Account");
  assert.equal(accountLabel({ ...ana, name: "   " }, "Account"), "Account");
});

test("accountTitle shows the full name, else the email, else the fallback", () => {
  assert.equal(accountTitle(ana, "Account"), "Ana María López");
  assert.equal(accountTitle({ ...ana, name: null }, "Account"), "ana@example.com");
  assert.equal(accountTitle({ ...ana, name: null, email: null }, "Account"), "Account");
});

test("accountButton: guest, returning visitor, signed in", () => {
  const words = { account: "Account", signIn: "Sign in" };
  assert.deepEqual(accountButton(null, false, words), { label: "Sign in", title: "Sign in", toAccount: false });
  assert.deepEqual(accountButton(null, true, words), { label: "Account", title: "Account", toAccount: true });
  assert.deepEqual(accountButton(ana, false, words), { label: "Ana", title: "Ana María López", toAccount: true });
  assert.deepEqual(accountButton(ana, true, words), { label: "Ana", title: "Ana María López", toAccount: true });
});

test("knownHere: only a guest never seen on this device is offered sign-in and register", () => {
  assert.equal(knownHere(null, false), false);
  assert.equal(knownHere(null, true), true);
  assert.equal(knownHere(ana, false), true);
});

test("unreadBadge hides zero and caps big counts", () => {
  assert.equal(unreadBadge(0), null);
  assert.equal(unreadBadge(-1), null);
  assert.equal(unreadBadge(3), "3");
  assert.equal(unreadBadge(99), "99");
  assert.equal(unreadBadge(100), "99+");
});
