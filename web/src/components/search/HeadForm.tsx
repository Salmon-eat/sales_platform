"use client";

import { ChevronDown } from "lucide-react";
import { CrawlLink as Link } from "@/components/CrawlLink";
import { type FormEvent, useState } from "react";

import type { LocationRef } from "@/lib/types";
import { usePendingRouter } from "@/lib/use-pending-router";

import { ChoiceMenu } from "./ChoiceMenu";
import { PlacePicker } from "./PlaceFilter";
import type { PlaceScope } from "./PlaceMenu";

/** A field of the head form as the page shows it (built on the server by headFormFields). */
export type FormFieldView =
  | { param: string; look: "select"; label: string; options: { value: string; label: string }[]; value: string }
  | { param: "q"; look: "text"; label: string; hint: string; value: string }
  | { param: "location"; look: "place"; label: string; hint: string; place: LocationRef | null }
  /** `other` is the range's far end set on the left ("from 5 000" when the form asks "up to"): kept */
  | { param: string; look: "from" | "upTo"; label: string; hint: string; value: string; other: string };

type Props = {
  fields: FormFieldView[];
  /** the category's list the form searches */
  action: string;
  /** the filters chosen on the left that the form has no field for: a search here keeps them */
  keep: [string, string][];
  /** "clear": the same page with nothing chosen */
  clearHref: string;
  /** the "where" menu lists the places with ads of this section and category */
  placeScope?: PlaceScope;
  anyLabel: string;
  submit: string;
  clear: string;
};

/**
 * A search of separate fields, the way car sites ask ("Make, Model, Fuel, Price up to…"). Submitting
 * opens the category's list with the same filters the left panel sets, so both stay in step.
 */
export function HeadForm({ fields, action, keep, clearHref, placeScope, anyLabel, submit, clear }: Props) {
  const router = usePendingRouter();
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.flatMap((f) => (f.look === "place" ? [] : [[f.param, f.value]]))),
  );
  const initialPlace = fields.find((f) => f.look === "place")?.place ?? null;
  const [place, setPlace] = useState<LocationRef | null>(initialPlace);
  const set = (param: string, value: string) => setValues((v) => ({ ...v, [param]: value }));

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams(keep);
    for (const field of fields) {
      if (field.look === "place") {
        if (place) params.set("location", place.slug); // the list page moves it into the path
        continue;
      }
      const value = values[field.param]?.trim() ?? "";
      if (field.look === "from" || field.look === "upTo") {
        // the list's range form: "2018-" from 2018, "-25000" up to 25 000, "5000-25000" both
        // the end typed here wins: "up to 4 000" with "from 5 000" on the left drops the "from"
        const other = value && field.other && (field.look === "from" ? +field.other < +value : +field.other > +value) ? "" : field.other;
        const [lo, hi] = field.look === "from" ? [value, other] : [other, value];
        if (lo || hi) params.set(field.param, `${lo}-${hi}`);
        continue;
      }
      if (value) params.set(field.param, value);
    }
    const query = params.toString().replace(/%2C/g, ",");
    router.push(query ? `${action}?${query}` : action, { list: true });
  }

  return (
    <form className="head-form" onSubmit={onSubmit}>
      <div className="head-form__fields">
        {fields.map((field) => {
          // the town picker and the drop-downs hold a button and a box of their own: no label around them
          const Wrap = field.look === "place" || field.look === "select" ? "div" : "label";
          return (
            <Wrap key={field.param} className="head-form__field">
              <span>{field.label}</span>
              {field.look === "select" ? (
                <FormChoice field={field} anyLabel={anyLabel} value={values[field.param]} onChange={(v) => set(field.param, v)} />
              ) : field.look === "place" ? (
                <PlacePicker hint={field.hint} current={place?.name ?? null} onPick={setPlace} scope={placeScope} />
              ) : (
                <input
                  type={field.look === "text" ? "search" : "number"}
                  inputMode={field.look === "text" ? undefined : "numeric"}
                  min={field.look === "text" ? undefined : 0}
                  placeholder={field.hint}
                  value={values[field.param]}
                  onChange={(e) => set(field.param, e.target.value)}
                />
              )}
            </Wrap>
          );
        })}
      </div>
      <div className="head-form__actions">
        <button type="submit" className="btn btn--primary">
          {submit}
        </button>
        <Link
          href={clearHref}
          className="btn head-form__clear"
          // also when the page is already bare (the URL does not change): what was typed but not sent goes;
          // only on a navigation in this tab, so opening it in a new one keeps the draft here
          onNavigate={() => {
            setValues(Object.fromEntries(fields.flatMap((f) => (f.look === "place" ? [] : [[f.param, ""]]))));
            setPlace(null);
          }}
        >
          {clear}
        </Link>
      </div>
    </form>
  );
}

type SelectField = Extract<FormFieldView, { look: "select" }>;

/** A drop-down of the form: "any" first, then the field's values. */
function FormChoice({ field, anyLabel, value, onChange }: { field: SelectField; anyLabel: string; value: string; onChange: (value: string) => void }) {
  const options = [{ value: "", label: anyLabel }, ...field.options];
  return (
    <ChoiceMenu
      className="head-form__select"
      label={field.label}
      value={value}
      options={options}
      onChange={onChange}
      trigger={
        <>
          <span>{options.find((o) => o.value === value)?.label ?? anyLabel}</span>
          <ChevronDown size={16} aria-hidden />
        </>
      }
    />
  );
}
