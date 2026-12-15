"use client";

import { useEffect, useId, useRef } from "react";

/**
 * One drop-down open at a time across the page: a place menu, a category list, the suggestions. When
 * one opens, the others close, so two never lie on top of each other (the owner tapped "Place", then
 * "Category", and saw both).
 */
const openers = new Map<string, () => void>();

function opened(id: string): void {
  for (const [other, close] of openers) if (other !== id) close();
}

/** Call in every drop-down with whether it is open and how it closes. */
export function useOnlyOneOpen(open: boolean, close: () => void): void {
  const id = useId();
  // the latest way to close, without opening the list anew each time the caller renders
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    if (!open) return;
    opened(id);
    openers.set(id, () => closeRef.current());
    return () => {
      openers.delete(id);
    };
  }, [open, id]);
}
