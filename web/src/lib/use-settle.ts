"use client";

import { useCallback, useEffect, useRef } from "react";

/** How long the hand rests on a slider before the list follows: a drag is not a request per step. */
export const SETTLE_MS = 500;

/**
 * Runs the last step given once nothing new came for a while; an earlier one waiting is dropped.
 * `cancel` drops the waiting one (the slider came back to where it was).
 */
export function useSettle(ms: number = SETTLE_MS) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => cancel, [cancel]);
  const settle = useCallback(
    (step: () => void) => {
      cancel();
      timer.current = setTimeout(step, ms);
    },
    [cancel, ms],
  );
  return { settle, cancel };
}
