"use client";

import { MapPin, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";

import { LazyMap } from "@/components/map/LazyMap";
import { inSpain, type MapPoint, SPAIN_CENTRE } from "@/components/map/map-types";
import type { LocationRef } from "@/lib/types";

type Props = {
  town: LocationRef | null;
  pin: MapPoint | null;
  onChange: (pin: MapPoint | null) => void;
};

/**
 * The ad's exact place, on purpose only: the map opens on a tap (its tiles come from OpenStreetMap),
 * a tap on it puts the pin, and without a pin the ad shows only its town. The "near me" search finds
 * pinned ads alone.
 */
export function PinPicker({ town, pin, onChange }: Props) {
  const t = useTranslations("post");
  const [open, setOpen] = useState(Boolean(pin));
  const [townPoint, setTownPoint] = useState<MapPoint | null>(null);
  // the map starts on the saved pin or the town, and stays where the person moved it afterwards
  const [start] = useState(pin);
  const [outside, setOutside] = useState(false);

  // the API takes points in Spain only: say so by the map, not as a failed save later
  const pick = (point: MapPoint) => {
    setOutside(!inSpain(point));
    if (inSpain(point)) onChange(point);
  };

  useEffect(() => {
    if (!open || start || !town?.slug) return;
    const controller = new AbortController();
    fetch(`/v1/locations/${encodeURIComponent(town.slug)}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((place: { lat: number | null; lon: number | null } | null) => {
        if (place?.lat != null && place.lon != null) setTownPoint({ lat: place.lat, lon: place.lon });
      })
      .catch(() => {
        /* aborted, or no point: the map starts from Spain */
      });
    return () => controller.abort();
  }, [open, start, town?.slug]);

  const markers = useMemo(() => (pin ? [{ id: "pin", at: pin, active: true }] : []), [pin]);

  if (!town) return null;
  return (
    <div className="field pin-picker" data-field="pin">
      <span>{t("pinTitle")}</span>
      <small className="muted">{t("pinHint")}</small>
      {open ? (
        <>
          <LazyMap
            center={start ?? townPoint ?? SPAIN_CENTRE}
            zoom={start || townPoint ? 15 : 6}
            markers={markers}
            onPick={pick}
            pickHere={t("pinHere")}
            label={t("pinTitle")}
            className="pin-picker__map"
          />
          <div className="pin-picker__bar">
            <span role={outside ? "alert" : undefined}>{outside ? t("pinOutside") : pin ? t("pinSet") : t("pinTap")}</span>
            {pin && (
              <button type="button" className="btn btn--outline btn--sm" onClick={() => onChange(null)}>
                <X size={16} aria-hidden />
                {t("pinRemove")}
              </button>
            )}
          </div>
        </>
      ) : (
        <button type="button" className="btn btn--outline btn--sm pin-picker__open" onClick={() => setOpen(true)}>
          <MapPin size={16} aria-hidden />
          {t("pinOpen")}
        </button>
      )}
    </div>
  );
}
