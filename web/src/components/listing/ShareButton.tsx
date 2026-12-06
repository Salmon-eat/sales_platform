"use client";

import { Check, Share2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

/** "Share": the phone's own share sheet where there is one; elsewhere the address goes to the
 * clipboard and the button says so for a moment. */
export function ShareButton({ title }: { title: string }) {
  const t = useTranslations("listingPage");
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = window.location.href;
    if (navigator.share) {
      // closing the sheet without choosing counts as an error; nothing to do then
      await navigator.share({ title, url }).catch(() => undefined);
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt(t("shareCopy"), url);
    }
  }

  return (
    <button type="button" className="favorite favorite--label" onClick={share}>
      {copied ? <Check size={19} aria-hidden /> : <Share2 size={19} aria-hidden />}
      <span role="status">{copied ? t("shareCopied") : t("share")}</span>
    </button>
  );
}
