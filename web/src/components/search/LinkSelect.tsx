"use client";

import { ChevronDown } from "lucide-react";

import { ChoiceMenu } from "./ChoiceMenu";
import { usePendingRouter } from "@/lib/use-pending-router";

type Props = {
  /** words before the drop-down ("Sort by:"); a filter block names it with its own heading */
  label?: string;
  /** the field's name for screen readers when there are no words before it */
  name?: string;
  value: string;
  options: { value: string; label: string; href: string }[];
  className: string;
  align?: "start" | "end";
};

/** A drop-down whose every option is a link: picking one opens its page ("Sort by: [newest ▾]", a car
 * make). The links are the same ones a list of buttons would have. */
export function LinkSelect({ label, name, value, options, className, align }: Props) {
  const router = usePendingRouter();
  const current = options.find((o) => o.value === value) ?? options[0];
  return (
    <div className={className}>
      {label && <span>{label}</span>}
      <ChoiceMenu
        className={`${className}__field`}
        label={label ?? name ?? ""}
        value={current?.value ?? ""}
        options={options}
        align={align}
        onChange={(next) => {
          const chosen = options.find((o) => o.value === next);
          if (chosen) router.push(chosen.href, { scroll: false, list: true });
        }}
        trigger={
          <>
            <span>{current?.label}</span>
            <ChevronDown size={16} aria-hidden />
          </>
        }
      />
    </div>
  );
}
