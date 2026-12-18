"use client";

import { useOptimistic, useTransition } from "react";

import { setNotifyEmail } from "@/app/[locale]/account-actions";

/** The email notice about waiting messages as an on/off switch: it saves the moment it moves. */
export function NotifySwitch({ on, label }: { on: boolean; label: string }) {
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
            await setNotifyEmail(next);
          });
        }}
      />
      <span className="toggle-switch__track" aria-hidden />
    </label>
  );
}
