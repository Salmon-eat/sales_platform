"use client";

import { THEME_SCRIPT } from "@/lib/theme";

/**
 * Sets the light/dark theme before the first paint. Only the server's HTML needs the script to run:
 * when the browser draws the layout again (a change of language without a reload), React would warn
 * about a script it never runs, so there the tag is an inert data block and ThemeToggle restores the theme.
 */
export function ThemeScript() {
  const inBrowser = typeof window !== "undefined";
  return (
    <script
      type={inBrowser ? "application/json" : undefined}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }}
    />
  );
}
