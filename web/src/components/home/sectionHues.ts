/** Each section's own colour: its card on the home page and its floating 3D object share it. */
const SECTION_HUES: Record<string, string> = {
  empleo: "#ff6a1a",
  inmobiliaria: "#3f7fcf",
  motor: "#7057d8",
  "servicios-sec": "#1e9c86",
  servicios: "#3b9e35",
  articulos: "#d8912f",
  animales: "#e8577e",
  negocios: "#5f7394",
  "formacion-sec": "#4a52c4",
  comunidad: "#e5484d",
};

/** An unknown section takes the colour of "things", like its picture. */
export function sectionHue(key: string): string {
  return SECTION_HUES[key] ?? SECTION_HUES.articulos;
}
