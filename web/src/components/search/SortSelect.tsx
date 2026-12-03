"use client";

import { useRouter } from "next/navigation";

type Props = { label: string; value: string; options: { value: string; label: string; href: string }[] };

/** "Sort by: [newest ▾]": the same links as the sort bar, as one drop-down. */
export function SortSelect({ label, value, options }: Props) {
  const router = useRouter();
  return (
    <label className="sort-select">
      <span>{label}</span>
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
