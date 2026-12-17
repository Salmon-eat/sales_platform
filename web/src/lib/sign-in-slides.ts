/**
 * The photo slides beside the sign-in form: one per direction of the site, each with its own title and
 * line (messages signIn.showcase.<key>). Adding a slide = a row here, its photos in public/signin and
 * its texts in every language; the showcase only draws what is listed.
 */

export const SIGN_IN_SLIDES = [
  { key: "spain", photo: "spain" },
  { key: "motor", photo: "motor" },
  { key: "realEstate", photo: "inmobiliaria" },
  { key: "jobs", photo: "empleo" },
  { key: "services", photo: "servicios" },
] as const;

export type SignInSlide = (typeof SIGN_IN_SLIDES)[number];
export type SignInSlideKey = SignInSlide["key"];

/** Each photo is kept in two widths; the browser picks by the box it fills. */
export const SLIDE_WIDTHS = [800, 1200] as const;
/** How long one slide stays before the next comes in. */
export const SLIDE_INTERVAL_MS = 5000;

export function slidePhoto(photo: string): { src: string; srcSet: string } {
  return {
    src: `/signin/${photo}-${SLIDE_WIDTHS[1]}.webp`,
    srcSet: SLIDE_WIDTHS.map((w) => `/signin/${photo}-${w}.webp ${w}w`).join(
      ", ",
    ),
  };
}

/** The slide after `index`, back to the first after the last. */
export function nextSlide(index: number, count: number): number {
  return count > 0 ? (index + 1) % count : 0;
}

/** The business strip under the form. */
export const SIGN_IN_PRO_PHOTO = { widths: [640, 1200] as const, name: "pro" };
