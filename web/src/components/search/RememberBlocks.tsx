"use client";

import { useEffect } from "react";

import { blockStates, rememberBlock } from "@/lib/filter-blocks-memory";

/**
 * The filter blocks a person opened or closed stay so after a reload or a move to another page of the
 * same list (owner, 2026-12-15: "after a refresh the filters fall back"). Kept for this tab only.
 */
export function RememberBlocks({ scope }: { scope: string }) {
  useEffect(() => {
    const blocks = [...document.querySelectorAll<HTMLDetailsElement>("details[data-block]")];
    const saved = blockStates(sessionStorage, scope);
    for (const block of blocks) {
      const open = saved[block.dataset.block ?? ""];
      // a block with a chosen filter is open whatever was saved: what narrows the list stays in sight
      if (open !== undefined && !(block.dataset.chosen === "1" && !open)) block.open = open;
    }
    const save = (event: Event) => {
      const block = event.currentTarget as HTMLDetailsElement;
      rememberBlock(sessionStorage, scope, block.dataset.block ?? "", block.open);
    };
    for (const block of blocks) block.addEventListener("toggle", save);
    return () => blocks.forEach((block) => block.removeEventListener("toggle", save));
  }, [scope]);
  return null;
}
