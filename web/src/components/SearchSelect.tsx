"use client";

import { PopupTop } from "@/components/PopupTop";
import { ChevronDown } from "lucide-react";
import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "react";

import { exactOption, matchOptions } from "@/lib/option-search";
import { revealInList } from "@/lib/popup-scroll";

type Option = { id: number | string; name: string };

type Props = {
  /** the form field the chosen option's id goes in */
  name: string;
  options: Option[];
  placeholder: string;
  /** said when the field is sent with words that are no option of the list */
  pickFromList: string;
  /** shown in the list when the letters match nothing */
  noMatches: string;
  required?: boolean;
};

/**
 * A long list to choose from by a few letters ("ali" -> Alicante) instead of scrolling a drop-down: a text
 * field with the matching options under it, the arrows and Enter to pick one. What the form sends is the
 * chosen option's id, in a hidden field of the given name.
 */
export function SearchSelect({ name, options, placeholder, pickFromList, noMatches, required }: Props) {
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<Option | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const found = useMemo(() => matchOptions(options, chosen && query === chosen.name ? "" : query), [options, query, chosen]);

  const pick = (option: Option) => {
    setChosen(option);
    setQuery(option.name);
    setOpen(false);
  };

  // Words that are no option make the field invalid at once, not only on blur: Enter sends the form
  // without leaving the field, and the hidden id would go out empty.
  useEffect(() => {
    input.current?.setCustomValidity(query.trim() && !chosen ? pickFromList : "");
  }, [query, chosen, pickFromList]);

  // the arrows walk a long list: keep the highlighted option in sight (the list scrolls, never the page)
  useEffect(() => {
    revealInList(document.getElementById(listId), document.getElementById(`${listId}-${active}`));
  }, [active, listId]);

  // the name typed in full counts as picked; true when that changed the choice
  const pickTyped = () => {
    const typed = chosen ? undefined : exactOption(options, query);
    if (typed) pick(typed);
    return typed !== undefined;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (found.length ? (i + step + found.length) % found.length : 0));
    } else if (e.key === "Enter" && open && found[active]) {
      // Enter picks the option, it does not send the form yet
      e.preventDefault();
      pick(found[active]);
    } else if (e.key === "Enter" && pickTyped()) {
      // picked just now: the next Enter sends the form, with the id in it
      e.preventDefault();
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div className="search-select">
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && found[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        value={query}
        placeholder={placeholder}
        required={required}
        onChange={(e) => {
          setQuery(e.target.value);
          setChosen(null);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          pickTyped();
        }}
        onKeyDown={onKeyDown}
      />
      <ChevronDown size={18} className="search-select__arrow" aria-hidden />
      <input type="hidden" name={name} value={chosen?.id ?? ""} />
      {open && (
        <ul id={listId} role="listbox" className="search-select__list">
          <PopupTop as="li" onClose={() => setOpen(false)} />
          {found.length === 0 && <li className="search-select__none">{noMatches}</li>}
          {found.map((option, i) => (
            <li
              key={option.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={chosen?.id === option.id}
              className={i === active ? "search-select__option search-select__option--active" : "search-select__option"}
              // mousedown, not click: the field keeps its focus, so its blur does not close the list first
              onMouseDown={(e) => {
                e.preventDefault();
                pick(option);
              }}
              onMouseEnter={() => setActive(i)}
            >
              {option.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
