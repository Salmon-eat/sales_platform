import assert from "node:assert/strict";
import { test } from "node:test";

import {
  campaignInput,
  letterTextsInput,
  problemsOf,
  readProblem,
} from "@/lib/letter-editor";

test("the editor sends every field trimmed, empty meaning our default", () => {
  const form = new FormData();
  form.set("subject", "  Hola {title} ");
  form.set("note", "");
  assert.deepEqual(letterTextsInput(form), {
    subject: "Hola {title}",
    title: "",
    intro: "",
    button: "",
    note: "",
  });
});

test("each refusal of the API reads as its own kind of problem", () => {
  assert.deepEqual(readProblem("subject: unknown {titel}"), {
    type: "unknown",
    field: "subject",
    name: "titel",
  });
  assert.deepEqual(readProblem("title: braces"), {
    type: "braces",
    field: "title",
  });
  assert.deepEqual(readProblem("note: too_long"), {
    type: "tooLong",
    field: "note",
  });
  assert.equal(readProblem("whatever"), null);
  assert.deepEqual(problemsOf({ problems: ["title: braces", 3] }), [
    "title: braces",
  ]);
  assert.deepEqual(problemsOf("mail_failed"), []);
});

test("a campaign is sent trimmed, an empty button field as null", () => {
  const form = new FormData();
  form.set("subject", " Hola ");
  form.set("button_label", " ");
  form.set("button_url", "/es");
  assert.deepEqual(campaignInput(form), {
    lang: "es",
    subject: "Hola",
    title: "",
    body: "",
    button_label: null,
    button_url: "/es",
  });
});
