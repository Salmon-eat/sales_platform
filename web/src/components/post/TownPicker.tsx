"use client";

import { MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { PlaceMenu } from "@/components/search/PlaceMenu";
import type { LocationRef } from "@/lib/types";

import { FieldLabel } from "./AttributeField";

type Props = {
  value: LocationRef | null;
  onChange: (town: LocationRef) => void;
  invalid: boolean;
};

/** Where the thing is: any of Spain's towns, found by postal code, or one of the big ones from the list.
 * The same menu as in the search boxes, without "All of Spain": an ad is always somewhere. */
export function TownPicker({ value, onChange, invalid }: Props) {
  const t = useTranslations("post");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (box.current && !event.composedPath().includes(box.current)) setOpen(false);
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);

  return (
    <div className="field town-picker" ref={box} data-field="town">
      <FieldLabel text={t("town")} required />
      <button
        type="button"
        className="town-picker__button"
        aria-expanded={open}
        aria-required
        aria-invalid={invalid || undefined}
        onClick={() => setOpen((v) => !v)}
      >
        <MapPin size={18} aria-hidden />
        <span>{value?.name ?? t("townPick")}</span>
      </button>
      <small className="muted">{t("townHint")}</small>
      {open && (
        <PlaceMenu
          anywhere={false}
          onClose={() => setOpen(false)}
          onPick={(town) => {
            if (town) onChange(town);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}
