/** Which filter blocks a person opened or closed, per list (section or category page), for this tab. */

type Store = Pick<Storage, "getItem" | "setItem">;

const key = (scope: string) => `filter-blocks:${scope}`;

export function blockStates(store: Store, scope: string): Record<string, boolean> {
  try {
    const value: unknown = JSON.parse(store.getItem(key(scope)) ?? "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([, open]) => typeof open === "boolean"));
  } catch {
    return {};
  }
}

export function rememberBlock(store: Store, scope: string, block: string, open: boolean): void {
  if (!block) return;
  try {
    store.setItem(key(scope), JSON.stringify({ ...blockStates(store, scope), [block]: open }));
  } catch {
    // private mode or a full storage: the panel simply starts as drawn
  }
}
