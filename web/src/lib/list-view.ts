/** How a list of ads is laid out: rows (photo on the left) or a grid of upright cards. */
export type ListView = "list" | "grid";

const STORAGE_KEY = "bazarcito:list-view";

/**
 * The look this visitor chose for a section's list, kept in the browser and not in the URL: it changes
 * nothing found, so links, canonical addresses and search engines see one page.
 */
export function savedView(storage: Pick<Storage, "getItem"> | null, sectionKey: string): ListView {
  try {
    const views = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "{}") as Record<string, unknown>;
    return views[sectionKey] === "grid" ? "grid" : "list";
  } catch {
    return "list";
  }
}

/** The browser's storage, or null where it is blocked (private modes, sandboxed frames): even reading
 * `localStorage` can throw there. */
export function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function saveView(storage: Pick<Storage, "getItem" | "setItem"> | null, sectionKey: string, view: ListView): void {
  try {
    const views = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "{}") as Record<string, unknown>;
    storage?.setItem(STORAGE_KEY, JSON.stringify({ ...views, [sectionKey]: view }));
  } catch {
    /* storage blocked or spoilt: the choice lasts this page only */
  }
}
