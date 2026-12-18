"use client";

import { useOptimistic, useTransition } from "react";

type Props = {
  on: boolean;
  label: string;
  /** the server action that saves the new position */
  action: (on: boolean) => Promise<void>;
};

/** An account setting as an on/off switch: it saves the moment it moves. */
export function ToggleSwitch({ on, label, action }: Props) {
  const [pending, startTransition] = useTransition();
  const [shown, show] = useOptimistic(on);

  return (
    <label className="toggle-switch">
      <span>{label}</span>
      <input
        type="checkbox"
        role="switch"
        checked={shown}
        aria-busy={pending}
        onChange={(e) => {
          const next = e.currentTarget.checked;
          startTransition(async () => {
            show(next);
            await action(next);
          });
        }}
      />
      <span className="toggle-switch__track" aria-hidden />
    </label>
  );
}
