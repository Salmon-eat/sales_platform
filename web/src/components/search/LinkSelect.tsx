"use client";

import { useRouter } from "next/navigation";

type Props = {
  /** words before the drop-down ("Sort by:"); a filter block names it with its own heading */
  label?: string;
  value: string;
  options: { value: string; label: string; href: string }[];
  className: string;
};

/** A drop-down whose every option is a link: picking one opens its page ("Sort by: [newest ▾]", a car
 * make). The links are the same ones a list of buttons would have. */
export function LinkSelect({ label, value, options, className }: Props) {
  const router = useRouter();
  return (
    <label className={className}>
      {label && <span>{label}</span>}
      <select
        value={value}
        onChange={(e) => {
          const chosen = options.find((o) => o.value === e.target.value);
          if (chosen) router.push(chosen.href, { scroll: false });
        }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
