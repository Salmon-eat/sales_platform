"use client";

import { useTranslations } from "next-intl";

import { sellerKind } from "@/lib/sections";
import type { ListingCard } from "@/lib/types";

/** "Business" or "Private" in front of where and when on a card; nothing on a job. */
export function SellerWord({ listing }: { listing: ListingCard }) {
  const t = useTranslations("search");
  const seller = sellerKind(listing);
  if (!seller) return null;
  return <span className={`ad-seller ad-seller--${seller}`}>{t(`seller_${seller}`)}</span>;
}
