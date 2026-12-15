"use client";

import { Search } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";

import { matchesQuery } from "@/lib/facet-search";

type Props = {
  placeholder: string;
  /** shown when no value matches */
  nothing: string;
  /** the server-drawn list of links (each value a <li> with a .facet-label) */
  children: ReactNode;
};

/**
 * A field over a long list of filter values: typing hides the values that do not match. The list itself
 * stays plain links drawn on the server, so it works and is crawled without this script.
 */
export function FacetSearch({ placeholder, nothing, children }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState(true);

  function narrow(next: string) {
    setQuery(next);
    const box = list.current;
    if (!box) return;
    let any = false;
    for (const item of box.querySelectorAll<HTMLLIElement>("li")) {
      const label = item.querySelector(".facet-label")?.textContent ?? "";
      const shown = matchesQuery(label, next);
      item.hidden = !shown;
      any ||= shown;
    }
    // the values without ads wait folded; a search looks in them too
    for (const more of box.querySelectorAll<HTMLDetailsElement>("details.facet-zero")) {
      if (next.trim()) more.open = true;
    }
    setFound(any);
  }

  return (
    <div className="facet-search">
      <label className="facet-search__field">
        <Search size={15} aria-hidden />
        <input
          type="search"
          value={query}
          placeholder={placeholder}
          aria-label={placeholder}
          onChange={(event) => narrow(event.target.value)}
        />
      </label>
      <div ref={list}>{children}</div>
      {!found && <p className="facet-note">{nothing}</p>}
    </div>
  );
}
