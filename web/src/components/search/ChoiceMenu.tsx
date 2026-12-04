"use client";

import { Check } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";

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

  // keep the highlighted choice in view while moving through a long list (car makes)
  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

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
