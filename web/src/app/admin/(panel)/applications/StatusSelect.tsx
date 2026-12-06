"use client";

import { useTransition } from "react";

import type { ApplicationStatus } from "@/lib/types";

type Props = {
  id: number;
  value: ApplicationStatus;
  options: readonly (readonly [string, string])[];
  label: string;
  /** the server action that saves it: a candidate's request or an employer's go through the same steps */
  action: (form: FormData) => Promise<void>;
};

/** Saves as soon as another status is picked. */
export function StatusSelect({ id, value, options, label, action }: Props) {
  const [pending, startTransition] = useTransition();

  return (
    <select
      aria-label={label}
      defaultValue={value}
      disabled={pending}
      className={`status-select status-select--${value}`}
      onChange={(e) => {
        const form = new FormData();
        form.set("id", String(id));
        form.set("status", e.currentTarget.value);
        startTransition(() => action(form));
      }}
    >
      {options.map(([v, text]) => (
        <option key={v} value={v}>
          {text}
        </option>
      ))}
    </select>
  );
}
