/** Each section's own colour, used by its floating 3D object on the home page. */
const SECTION_HUES: Record<string, string> = {
  empleo: "#ff6a1a",
  inmobiliaria: "#3f7fcf",
  motor: "#7057d8",
  "servicios-sec": "#1e9c86",
  servicios: "#3b9e35",
};

/** An unknown section takes the site's orange. */
export function sectionHue(key: string): string {
  return SECTION_HUES[key] ?? SECTION_HUES.empleo;
}
