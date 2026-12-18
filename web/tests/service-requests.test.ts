import assert from "node:assert/strict";
import { test } from "node:test";

import { answerRows, needOf, summaryLine } from "@/lib/service-requests";
import type { AdminServiceRequest } from "@/lib/types";

const request = (fields: Partial<AdminServiceRequest>): AdminServiceRequest =>
  ({ profession: null, headcount: null, province: null, answers: {}, ...fields }) as AdminServiceRequest;

const label = (need: string) => need.toUpperCase();

test("a company's request for staff says the profession, how many and where", () => {
  assert.equal(summaryLine(request({ profession: "Driver C+E", headcount: 3, province: "Valencia" }), label), "Driver C+E × 3 · Valencia");
  // the profession's category was deleted: the rest still says something
  assert.equal(summaryLine(request({ headcount: 2 }), label), "— × 2");
});

test("a direction's request says its kind in words, and where", () => {
  const valuation = request({ answers: { need: "valuation" }, province: "Málaga" });
  assert.equal(needOf(valuation), "valuation");
  assert.equal(summaryLine(valuation, label), "VALUATION · Málaga");
  assert.equal(summaryLine(request({ answers: { budget: 9 } }), label), null);
  assert.equal(summaryLine(request({ province: "Madrid" }), label), "Madrid");
});

test("answers read in the form's words, unknown codes stay visible", () => {
  const words = {
    fields: { property: "Property", budget: "Budget" },
    options: { property: { flat: "Flat" } },
    need: "What you need",
    needs: { valuation: "Valuation" },
  };
  assert.deepEqual(answerRows({ need: "valuation", property: "flat", budget: 900, extra: "x" }, words), [
    ["What you need", "Valuation"],
    ["Property", "Flat"],
    ["Budget", "900"],
    ["extra", "x"],
  ]);
  assert.deepEqual(answerRows({}, words), []);
});
