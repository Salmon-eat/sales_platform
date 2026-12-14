import assert from "node:assert/strict";
import { test } from "node:test";

import { checkCvFile, cvProblemOf, CV_MAX_BYTES, toBase64 } from "@/lib/cv-file";

test("a CV is a PDF, Word or picture up to 5 MB", () => {
  assert.equal(checkCvFile({ name: "Ana.PDF", size: 1000 }), null);
  assert.equal(checkCvFile({ name: "cv.docx", size: CV_MAX_BYTES }), null);
  assert.equal(checkCvFile({ name: "cv.exe", size: 10 }), "type");
  assert.equal(checkCvFile({ name: "cv.pdf", size: CV_MAX_BYTES + 1 }), "size");
});

test("the file goes as base64, a big one too", () => {
  assert.equal(toBase64(new TextEncoder().encode("%PDF-1.4")), "JVBERi0xLjQ=");
  const big = new Uint8Array(200_000).map((_, i) => i % 256);
  assert.equal(toBase64(big), Buffer.from(big).toString("base64"));
});

test("a refusal names the CV problem, other refusals do not", () => {
  assert.equal(cvProblemOf(409, "cv_file_required"), "missing");
  assert.equal(cvProblemOf(415, "unsupported_file"), "type");
  assert.equal(cvProblemOf(413, "file_too_large"), "size");
  assert.equal(cvProblemOf(422, [{ loc: ["body", "cv", "data"] }]), "type");
  assert.equal(cvProblemOf(422, [{ loc: ["body", "phone"] }]), null);
  assert.equal(cvProblemOf(409, "phone_required"), null);
});
