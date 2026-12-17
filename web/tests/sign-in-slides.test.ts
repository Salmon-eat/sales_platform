import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import {
  SIGN_IN_PRO_PHOTO,
  SIGN_IN_SLIDES,
  SLIDE_WIDTHS,
  nextSlide,
  slidePhoto,
} from "@/lib/sign-in-slides";

const LOCALES = ["es", "en", "pt", "fr", "de", "uk", "ru"];
const publicFile = (path: string) => join(process.cwd(), "public", path);

test("every slide has its title and line in every language", () => {
  for (const locale of LOCALES) {
    const messages = JSON.parse(
      readFileSync(join(process.cwd(), "messages", `${locale}.json`), "utf8"),
    );
    const showcase = messages.signIn.showcase;
    for (const slide of SIGN_IN_SLIDES) {
      assert.ok(showcase[slide.key]?.title, `${locale}: ${slide.key}.title`);
      assert.ok(showcase[slide.key]?.lead, `${locale}: ${slide.key}.lead`);
    }
    assert.match(
      messages.signIn.legal,
      /<link>.+<\/link>/,
      `${locale}: the privacy link`,
    );
  }
});

test("every slide and the business strip have their photo in each width", () => {
  for (const slide of SIGN_IN_SLIDES) {
    for (const width of SLIDE_WIDTHS)
      assert.ok(existsSync(publicFile(`signin/${slide.photo}-${width}.webp`)));
    assert.ok(
      slidePhoto(slide.photo).srcSet.includes(
        `${slide.photo}-${SLIDE_WIDTHS[0]}.webp`,
      ),
    );
  }
  for (const width of SIGN_IN_PRO_PHOTO.widths) {
    assert.ok(
      existsSync(publicFile(`signin/${SIGN_IN_PRO_PHOTO.name}-${width}.webp`)),
    );
  }
});

test("the slides go round: after the last comes the first", () => {
  assert.equal(nextSlide(0, 5), 1);
  assert.equal(nextSlide(4, 5), 0);
  assert.equal(nextSlide(0, 0), 0);
});
