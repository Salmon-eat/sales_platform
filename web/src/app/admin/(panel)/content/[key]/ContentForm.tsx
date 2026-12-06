"use client";

import { type FormEvent, type ReactNode, useState } from "react";

/** The editing form: the JSON part is checked here, so a typo never costs the rest of what was typed. */
export function ContentForm({
  action,
  badJson,
  children,
}: {
  action: (form: FormData) => Promise<void>;
  badJson: string;
  children: ReactNode;
}) {
  const [error, setError] = useState(false);

  function check(event: FormEvent<HTMLFormElement>) {
    const raw = String(new FormData(event.currentTarget).get("data") || "{}");
    try {
      const value: unknown = JSON.parse(raw);
      if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("not an object");
      setError(false);
    } catch {
      event.preventDefault();
      setError(true);
    }
  }

  return (
    <form action={action} onSubmit={check} className="panel">
      {error && (
        <p className="notice notice--error" role="alert">
          {badJson}
        </p>
      )}
      {children}
    </form>
  );
}
