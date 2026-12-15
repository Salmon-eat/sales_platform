"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

import { useOnlyOneOpen } from "@/lib/one-popup";

import { joinRange, splitRange } from "@/lib/range-value";

type Props = {
  /** "500-1500", "500-", "-1500" or "" */
  value: string;
  onChange: (value: string) => void;
  /** what the closed field shows: its icon, caption and the range in words, built by the caller; its
   * words are also the field's name for screen readers ("Precio, hasta 1 500 €") */
  trigger: ReactNode;
  label: string;
  words: { from: string; upTo: string };
  className: string;
};

/**
 * A "from – to" field in the look of the search panel's drop-downs: a button that opens two number boxes
 * under it. The range goes with the panel's own search button; Enter in a box sends it too.
 */
export function RangeMenu({ value, onChange, trigger, label, words, className }: Props) {
  const [open, setOpen] = useState(false);
  useOnlyOneOpen(open, () => setOpen(false));
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLButtonElement>(null);
  const [lo, hi] = splitRange(value);

  useEffect(() => {
    if (!open) return;
    function close(e: MouseEvent) {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  return (
    <div ref={box} className={open ? "choice choice--open" : "choice"} onKeyDown={(e) => {
        // Escape closes the boxes and gives the focus back to the field, as a drop-down does
        if (e.key !== "Escape" || !open) return;
        setOpen(false);
        field.current?.focus();
      }}
    >
      <button ref={field} type="button" className={className} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {trigger}
      </button>
      {open && (
        // along the field's right edge: the price is the last field of the row, on a phone its right half
        <div className="choice-menu choice-menu--end range-menu">
          <input
            inputMode="numeric"
            aria-label={`${label}: ${words.from}`}
            placeholder={words.from}
            value={lo}
            autoFocus
            onChange={(e) => onChange(joinRange(e.target.value, hi))}
          />
          <span aria-hidden>–</span>
          <input
            inputMode="numeric"
            aria-label={`${label}: ${words.upTo}`}
            placeholder={words.upTo}
            value={hi}
            onChange={(e) => onChange(joinRange(lo, e.target.value))}
          />
        </div>
      )}
    </div>
  );
}
