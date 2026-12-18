import { ArrowRight, BriefcaseBusiness } from "lucide-react";
import { getTranslations } from "next-intl/server";

import Link from "@/components/SiteLink";
import type { Locale } from "@/i18n/routing";
import { localizedPath, type SignInMode } from "@/lib/routes";
import { SIGN_IN_PRO_PHOTO } from "@/lib/sign-in-slides";

import { SignInForm } from "./SignInForm";
import { SignInShowcase } from "./SignInShowcase";

/** The sign-in page: the photo slides and the form side by side, the business strip under them. */
export async function SignInPage({
  locale,
  next,
  mode,
}: {
  locale: Locale;
  next?: string;
  mode: SignInMode;
}) {
  const t = await getTranslations("signIn.pro");
  const { widths, name } = SIGN_IN_PRO_PHOTO;

  return (
    <div className="container sign-in-page">
      <div className="sign-in-page__main">
        <SignInShowcase />
        <SignInForm next={next} mode={mode} />
      </div>
      <section className="sign-in-pro" aria-labelledby="sign-in-pro-title">
        <img
          className="sign-in-pro__photo"
          src={`/signin/${name}-${widths[0]}.webp`}
          srcSet={widths
            .map((w) => `/signin/${name}-${w}.webp ${w}w`)
            .join(", ")}
          sizes="(max-width: 700px) 100vw, 360px"
          alt=""
          loading="lazy"
          decoding="async"
        />
        <span className="sign-in-pro__icon" aria-hidden>
          <BriefcaseBusiness size={22} />
        </span>
        <div className="sign-in-pro__text">
          <h2 id="sign-in-pro-title">{t("title")}</h2>
          <p>{t("lead")}</p>
        </div>
        <Link
          href={localizedPath(locale, { type: "agency", key: "pro" })}
          className="sign-in-pro__more"
        >
          {t("more")}
          <ArrowRight size={16} aria-hidden />
        </Link>
      </section>
    </div>
  );
}
