"use client";

import { MAX_TEXT_VALUE } from "@/lib/taxonomy";
import type { AttributeDef } from "@/lib/types";

type Props = {
  field: AttributeDef;
  value: unknown;
  onChange: (value: unknown) => void;
  /** the category asks for it: marked with * and checked before the next step */
  required: boolean;
  /** it was required and left empty when the person tried to go on */
  invalid: boolean;
};

/** "Make *": the mark is for the eye, the field itself says it is required to a screen reader. */
export function FieldLabel({ text, required }: { text: string; required: boolean }) {
  return (
    <span>
      {text}
      {required && (
        <span className="field-required" aria-hidden>
          {" *"}
        </span>
      )}
    </span>
  );
}

/** One characteristic of an ad, drawn by its type from the taxonomy: a tick, a number, chips or a list. */
export function AttributeField({ field, value, onChange, required, invalid }: Props) {
  const label = field.unit ? `${field.label}, ${field.unit}` : field.label;
  const state = { "aria-required": required || undefined, "aria-invalid": invalid || undefined };

  if (field.type === "bool") {
    return (
      <label className="check">
        <input type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
        <span>{field.label}</span>
      </label>
    );
  }
  if (field.type === "int") {
    // a year, kilometres: digits only, kept as a number
    return (
      <label className="field" data-field={field.key}>
        <FieldLabel text={label} required={required} />
        <input
          inputMode="numeric"
          value={typeof value === "number" ? String(value) : ""}
          {...state}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, "");
            onChange(digits ? Number(digits) : null);
          }}
        />
      </label>
    );
  }
  if (field.type === "text") {
    // a code or a name typed by hand: kept as written, the API trims the spaces
    return (
      <label className="field" data-field={field.key}>
        <FieldLabel text={label} required={required} />
        <input
          maxLength={MAX_TEXT_VALUE}
          value={typeof value === "string" ? value : ""}
          {...state}
          onChange={(e) => onChange(e.target.value || null)}
        />
      </label>
    );
  }
  if (field.type === "multi_enum") {
    const chosen = Array.isArray(value) ? (value as string[]) : [];
    return (
      <div className="field" role="group" aria-label={field.label} data-field={field.key} {...state}>
        <FieldLabel text={label} required={required} />
        <div className="chips-row">
          {field.options.map((option) => {
            const on = chosen.includes(option.value);
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={on}
                className={on ? "chip chip--on" : "chip"}
                onClick={() => onChange(on ? chosen.filter((v) => v !== option.value) : [...chosen, option.value])}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>
    );
  }
  return (
    <label className="field" data-field={field.key}>
      <FieldLabel text={label} required={required} />
      <select value={typeof value === "string" ? value : ""} {...state} onChange={(e) => onChange(e.target.value)}>
        <option value="">—</option>
        {field.options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
