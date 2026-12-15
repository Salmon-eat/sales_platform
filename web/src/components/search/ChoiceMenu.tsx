"use client";

import { PopupTop } from "@/components/PopupTop";
import { Check } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import { useOnlyOneOpen } from "@/lib/one-popup";
import { revealInList } from "@/lib/popup-scroll";

export type Choice = { value: string; label: string };

type Props = {
  value: string;
  options: Choice[];
  onChange: (value: string) => void;
  /** what the closed field shows: built by the caller, which knows its icon and caption */
  trigger: ReactNode;
  /** the field's name for screen readers */
  label: string;
  /** the class of the field (the button); the list is styled by .choice-menu */
  className: string;
  /** "end" opens the list along the field's right edge (a sort on the right of a row) */
  align?: "start" | "end";
};

/**
 * A drop-down in the site's own look instead of the system one: the field is a button, the choices open
 * in a card under it with a tick on the chosen one. Arrows, Home/End, Enter and Escape work as in a
 * native select; a click outside closes it.
 */
export function ChoiceMenu({ value, options, onChange, trigger, label, className, align = "start" }: Props) {
  const [open, setOpen] = useState(false);
  useOnlyOneOpen(open, () => setOpen(false));
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    function close(e: MouseEvent) {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  // a list wider than the room right of its field (a phone, the right half of a row) moves left to stay on
  // the screen, instead of pushing the page sideways
  useLayoutEffect(() => {
    const el = list.current;
    if (!open || !el) return;
    el.style.translate = "";
    const margin = 8;
    const { left, right } = el.getBoundingClientRect();
    const past = right - (document.documentElement.clientWidth - margin);
    // past the right edge: move left as far as the left edge allows; past the left edge (a list opening
    // along its field's right side): move right
    if (past > 0) el.style.translate = `${-Math.min(past, left - margin)}px 0`;
    else if (left < margin) el.style.translate = `${margin - left}px 0`;
  }, [open]);

  // keep the highlighted choice in view while moving through a long list (car makes)
  useEffect(() => {
    revealInList(list.current, list.current?.querySelectorAll('[role="option"]')[active]);
  }, [active]);

  function openList() {
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  }

  function pick(choice: Choice) {
    setOpen(false);
    if (choice.value !== value) onChange(choice.value);
  }

  function onKeyDown(e: KeyboardEvent) {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        openList();
      }
      return;
    }
    const last = options.length - 1;
    const moves: Record<string, number> = { ArrowDown: Math.min(active + 1, last), ArrowUp: Math.max(active - 1, 0), Home: 0, End: last };
    if (e.key in moves) {
      e.preventDefault();
      setActive(moves[e.key]);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(options[active]);
    } else if (e.key === "Escape" || e.key === "Tab") {
      setOpen(false);
    }
  }

  return (
    <div ref={box} className={open ? "choice choice--open" : "choice"}>
      <button
        type="button"
        className={className}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
      >
        {trigger}
      </button>
      {open && (
        <ul ref={list} id={id} role="listbox" aria-label={label} className={`choice-menu choice-menu--${align}`}>
          <PopupTop as="li" onClose={() => setOpen(false)} />
          {options.map((option, i) => {
            const chosen = option.value === value;
            return (
              <li
                key={option.value}
                id={`${id}-${i}`}
                role="option"
                aria-selected={chosen}
                className={["choice-menu__item", i === active ? "choice-menu__item--active" : "", chosen ? "choice-menu__item--chosen" : ""]
                  .filter(Boolean)
                  .join(" ")}
                onMouseEnter={() => setActive(i)}
                // mousedown, not click: the button would lose focus first and the list close under the pointer
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(option);
                }}
              >
                <span>{option.label}</span>
                {chosen && <Check size={16} strokeWidth={2.6} aria-hidden />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
