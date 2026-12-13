"use client";

/** Ticks or unticks every row box of one form: a batch of slang is reviewed a page at a time. */
export function SelectAll({ form, label }: { form: string; label: string }) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      title={label}
      onChange={(e) => {
        const boxes = document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][name=ids][form="${CSS.escape(form)}"]`);
        boxes.forEach((box) => (box.checked = e.target.checked));
      }}
    />
  );
}
