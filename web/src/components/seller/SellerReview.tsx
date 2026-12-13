"use client";

import { useTranslations } from "next-intl";

import { useMe } from "@/components/MeProvider";

import { ReviewForm } from "./ReviewForm";

/** The review box under a seller: a guest is asked to sign in, the seller does not review themselves.
 * The server draws the guest text; the browser swaps in the form once it knows who is looking. */
export function SellerReview({ sellerId }: { sellerId: number }) {
  const t = useTranslations("seller");
  const { account } = useMe();
  if (!account) return <p className="muted small">{t("signInToReview")}</p>;
  if (account.id === sellerId) return null;
  return <ReviewForm sellerId={sellerId} />;
}
