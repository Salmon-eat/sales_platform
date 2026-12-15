"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";

import { POPUP_TOP_PX as HEAD_PX } from "@/lib/popup-scroll";

/** the scroll bar never gets shorter than this; it runs below the top row (HEAD_PX) */
const MIN_BAR_PX = 24;

/**
 * The top of a drop-down (a place menu, suggestions, a list to choose from): a × that closes it, and a
 * thin bar along the right edge showing how far a long list is scrolled, which phones do not show on
 * their own. Placed as the drop-down's first child, it stays on top while the list scrolls under it.
 * On a phone the keyboard covers the lower part of the list: once the visitor starts moving the list
 * with a finger, the field loses focus and the keyboard goes away, so the whole list is in sight.
 * In a list (<ul>) it is an <li> with no role of its own.
 */
export function PopupTop({ onClose, as: Tag = "div" }: { onClose?: () => void; as?: "div" | "li" }) {
  const t = useTranslations("search");
  const top = useRef<HTMLElement | null>(null);
  const bar = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const scroller = top.current?.parentElement;
    const thumb = bar.current;
    if (!scroller || !thumb) return;
    const update = () => {
      const { scrollTop, scrollHeight, clientHeight } = scroller;
      // rows slide under the top row: a shadow under it shows where they go
      top.current?.toggleAttribute("data-scrolled", scrollTop > 0);
      const room = scrollHeight - clientHeight;
      thumb.hidden = room < 2;
      if (room < 2) return;
      const track = clientHeight - HEAD_PX - 8;
      const height = Math.max(MIN_BAR_PX, (track * clientHeight) / scrollHeight);
      thumb.style.height = `${height}px`;
      thumb.style.transform = `translateY(${((track - height) * scrollTop) / room}px)`;
    };
    const hideKeyboard = () => {
      const field = document.activeElement;
      if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) field.blur();
    };
    update();
    scroller.addEventListener("scroll", update, { passive: true });
    scroller.addEventListener("touchmove", hideKeyboard, { passive: true });
    // the list grows and shrinks as the letters change: the bar follows
    const changes = new MutationObserver(update);
    changes.observe(scroller, { childList: true, subtree: true });
    const sizes = new ResizeObserver(update);
    sizes.observe(scroller);
    return () => {
      scroller.removeEventListener("scroll", update);
      scroller.removeEventListener("touchmove", hideKeyboard);
      changes.disconnect();
      sizes.disconnect();
    };
  }, []);

  return (
    <Tag ref={(node: HTMLElement | null) => void (top.current = node)} className="popup-top" role={Tag === "li" ? "presentation" : undefined}>
      {onClose && (
        <button
          type="button"
          className="popup-top__close"
          aria-label={t("close")}
          // mousedown, not click: a field that closes its list on blur must not lose the click first
          onMouseDown={(e) => e.preventDefault()}
          onClick={onClose}
        >
          <X size={18} aria-hidden />
        </button>
      )}
      <span ref={bar} className="popup-top__bar" style={{ top: HEAD_PX }} hidden aria-hidden />
    </Tag>
  );
}
