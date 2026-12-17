"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import {
  SIGN_IN_SLIDES,
  SLIDE_INTERVAL_MS,
  nextSlide,
  slidePhoto,
} from "@/lib/sign-in-slides";

/**
 * The photos beside the sign-in form, one direction of the site after another. They change on their
 * own unless the visitor asked the system for less motion, and stop while the pointer or focus is on
 * them; the dots switch by hand.
 */
export function SignInShowcase() {
  const t = useTranslations("signIn.showcase");
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [still, setStill] = useState(true);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setStill(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (still || paused) return;
    const timer = window.setInterval(
      () => setActive((index) => nextSlide(index, SIGN_IN_SLIDES.length)),
      SLIDE_INTERVAL_MS,
    );
    return () => window.clearInterval(timer);
  }, [still, paused]);

  return (
    <section
      className="sign-in-showcase"
      aria-roledescription="carousel"
      aria-label={t("label")}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      {SIGN_IN_SLIDES.map((slide, index) => {
        const photo = slidePhoto(slide.photo);
        const shown = index === active;
        return (
          <div
            key={slide.key}
            className={`sign-in-showcase__slide${shown ? " is-active" : ""}`}
            aria-hidden={!shown}
            role="group"
            aria-roledescription="slide"
          >
            <img
              src={photo.src}
              srcSet={photo.srcSet}
              sizes="(max-width: 900px) 100vw, 60vw"
              alt=""
              loading={index === 0 ? "eager" : "lazy"}
              fetchPriority={index === 0 ? "high" : "low"}
              decoding="async"
            />
            <div className="sign-in-showcase__text">
              <span className="sign-in-showcase__bar" aria-hidden />
              <h2>{t(`${slide.key}.title`)}</h2>
              <p>{t(`${slide.key}.lead`)}</p>
            </div>
          </div>
        );
      })}
      <div className="sign-in-showcase__dots">
        {SIGN_IN_SLIDES.map((slide, index) => (
          <button
            key={slide.key}
            type="button"
            className={index === active ? "is-active" : undefined}
            aria-label={t("show", { n: index + 1 })}
            aria-current={index === active}
            onClick={() => setActive(index)}
          />
        ))}
      </div>
    </section>
  );
}
