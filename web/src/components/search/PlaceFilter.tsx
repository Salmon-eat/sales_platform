"use client";

import { MapPin } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { PlaceMenu } from "./PlaceMenu";

type Props = {
  /** the list without a town; the chosen one is added to it */
  base: string;
  hint: string;
  /** the town the page shows now, if any */
  current: string | null;
};

/** "Province, town or postcode" in the filters: opens the same town picker as the search box. */
export function PlaceFilter({ base, hint, current }: Props) {
  const router = useRouter();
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
          onPick={(place) => {
            setOpen(false);
            // the list page moves ?location= into the path with one redirect
            const [path, query = ""] = base.split("?");
            const params = new URLSearchParams(query);
            if (place) params.set("location", place.slug);
            const rest = params.toString().replace(/%2C/g, ",");
            router.push(rest ? `${path}?${rest}` : path, { scroll: false });
          }}
        />
      )}
    </div>
  );
}
