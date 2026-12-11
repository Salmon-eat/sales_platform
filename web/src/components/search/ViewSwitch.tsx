"use client";

import { LayoutGrid, List } from "lucide-react";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";

import { browserStorage, type ListView, savedView, saveView } from "@/lib/list-view";

const ViewContext = createContext<{ view: ListView; choose: (view: ListView) => void } | null>(null);

/**
 * The results of a section that offers "list / grid": the chosen look is a class on this box, so the
 * server-drawn cards stay as they are and only the layout changes. The page is drawn as a list and moves
 * to the grid once the browser says this visitor chose it.
 */
export function ResultsView({ sectionKey, children }: { sectionKey: string; children: ReactNode }) {
  const [view, setView] = useState<ListView>("list");
  useEffect(() => setView(savedView(browserStorage(), sectionKey)), [sectionKey]);
  const choose = (next: ListView) => {
    setView(next);
    saveView(browserStorage(), sectionKey, next);
  };
  return (
    <ViewContext.Provider value={{ view, choose }}>
      <div className={view === "grid" ? "results-view results-view--grid" : "results-view"}>{children}</div>
    </ViewContext.Provider>
  );
}

/** The two buttons, next to the sorting; nothing outside a ResultsView. */
export function ViewSwitch({ labels }: { labels: { list: string; grid: string } }) {
  const context = useContext(ViewContext);
  if (!context) return null;
  const { view, choose } = context;
  return (
    <div className="view-switch" role="group">
      <button type="button" aria-pressed={view === "list"} aria-label={labels.list} title={labels.list} onClick={() => choose("list")}>
        <List size={17} aria-hidden />
      </button>
      <button type="button" aria-pressed={view === "grid"} aria-label={labels.grid} title={labels.grid} onClick={() => choose("grid")}>
        <LayoutGrid size={17} aria-hidden />
      </button>
    </div>
  );
}
