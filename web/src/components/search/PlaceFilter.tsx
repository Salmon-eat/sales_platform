"use client";

import { MapPin } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { LocationRef } from "@/lib/types";
import { usePendingRouter } from "@/lib/use-pending-router";

import { PlaceMenu, type PlaceScope } from "./PlaceMenu";

type PickerProps = {
  hint: string;
  /** the name of the town chosen now, if any */
  current: string | null;
  onPick: (place: LocationRef | null) => void;
  /** list the places with ads of this section and category */
  scope?: PlaceScope;
};

/** "Province, town or postcode" as a field: opens the same town picker as the search box. */
export function PlacePicker({ hint, current, onPick, scope }: PickerProps) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function close(e: MouseEvent) {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  return (
    <div ref={box} className="place-filter">
      <button type="button" className="place-filter__field" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <MapPin size={16} aria-hidden />
        <span className={current ? undefined : "place-filter__hint"}>{current ?? hint}</span>
      </button>
      {open && (
        <PlaceMenu
          scope={scope}
          onClose={() => setOpen(false)}
          onPick={(place) => {
            setOpen(false);
            onPick(place);
          }}
        />
      )}
    </div>
  );
}

type Props = {
  /** the list without a town; the chosen one is added to it */
  base: string;
  hint: string;
  current: string | null;
  scope?: PlaceScope;
};

/** The town in the filters: picking one opens the list there. */
export function PlaceFilter({ base, hint, current, scope }: Props) {
  const router = usePendingRouter();
  return (
    <PlacePicker
      hint={hint}
      current={current}
      scope={scope}
      onPick={(place) => {
        // the list page moves ?location= into the path with one redirect
        const [path, query = ""] = base.split("?");
        const params = new URLSearchParams(query);
        if (place) params.set("location", place.slug);
        const rest = params.toString().replace(/%2C/g, ",");
        router.push(rest ? `${path}?${rest}` : path, { scroll: false, list: true });
      }}
    />
  );
}
