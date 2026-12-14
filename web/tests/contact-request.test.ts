import assert from "node:assert/strict";
import { test } from "node:test";

import { lastViewingDay, madridIso, madridToday, orderedSteps, requestErrorOf } from "@/lib/contact-request";

test("a time picked on the form is Spain's clock, with the offset of that very day", () => {
  assert.equal(madridIso("2026-12-20", "18:30"), "2026-12-20T18:30:00+01:00"); // winter
  assert.equal(madridIso("2027-07-01", "09:15"), "2027-07-01T09:15:00+02:00"); // summer
  // the morning clocks go forward (last Sunday of March 2027): 03:00 is already summer time
  assert.equal(madridIso("2027-03-28", "03:00"), "2027-03-28T03:00:00+02:00");
  assert.equal(madridIso("2027-03-27", "23:00"), "2027-03-27T23:00:00+01:00");
  // the moment it names is the same instant everywhere
  assert.equal(new Date(madridIso("2026-12-20", "18:30")!).toISOString(), "2026-12-20T17:30:00.000Z");
});

test("the hour the clocks skip in spring does not exist and is refused", () => {
  assert.equal(madridIso("2027-03-28", "02:30"), null);
  assert.equal(madridIso("2027-03-28", "01:59"), "2027-03-28T01:59:00+01:00");
  // in autumn 02:30 happens twice; either is that time on Spain's clock, the winter one is taken
  assert.equal(madridIso("2027-10-31", "02:30"), "2027-10-31T02:30:00+01:00");
});

test("a half-filled date or time gives nothing to send", () => {
  assert.equal(madridIso("", "18:30"), null);
  assert.equal(madridIso("2026-12-20", ""), null);
  assert.equal(madridIso("20/12/2026", "18:30"), null);
});

test("the date field runs from today in Spain to 90 days ahead", () => {
  // 23:30 UTC on 31 December is already 1 January in Madrid
  const lateNight = new Date("2026-12-31T23:30:00Z");
  assert.equal(madridToday(lateNight), "2027-01-01");
  assert.equal(lastViewingDay(new Date("2026-12-14T12:00:00Z")), "2027-03-14");
});

test("the API's refusals become the form's words, anything unknown the generic one", () => {
  assert.equal(requestErrorOf(409, "request_open"), "request_open");
  assert.equal(requestErrorOf(429, null), "limit");
  assert.equal(requestErrorOf(415, "not_an_image"), "photo");
  assert.equal(requestErrorOf(422, [{ loc: ["body", "kind"] }]), "generic");
  assert.equal(requestErrorOf(0, "something_new"), "generic");
});

test("the step forward comes first and withdrawing last", () => {
  assert.deepEqual(orderedSteps(["decline", "counter", "confirm"]), ["confirm", "counter", "decline"]);
  assert.deepEqual(orderedSteps(["withdraw"]), ["withdraw"]);
  assert.deepEqual(orderedSteps([]), []);
});
