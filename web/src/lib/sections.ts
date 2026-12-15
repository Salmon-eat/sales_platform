import type { BlockTitleKey, DirectionKey, FamilyKey, QuickKey } from "./message-keys";

/** The jobs section is the one that differs from the rest of the board: a salary instead of a price, job
 * cards with "apply", professions instead of categories, filters for housing, experience and contract.
 * Everything that has to know asks here (the API has the same rule in SectionRules). */
export const JOBS_SECTION = "empleo";

/** The jobs category (Spanish slug) the drivers' page searches: the home card, the header tab and the old
 * drivers' address lead to it. */
export const DRIVERS_CATEGORY = "transporte";

export const isJobsSection = (key: string | null | undefined): boolean => key === JOBS_SECTION;

/** "Business" or "private person" for a thing on sale (the search filter of the same name); a job always
 * has an employer behind it, so it shows neither. */
export function sellerKind(listing: { section_key: string; professional: boolean }): "pro" | "private" | null {
  if (isJobsSection(listing.section_key)) return null;
  return listing.professional ? "pro" : "private";
}

/** A filter as it sits in the address: its key and one value ("housing", "1"; "schedule", "part"). */
export type FilterChoice = [key: string, value: string];

export type SectionUi = {
  /** one-click buttons above the list, the way Jobtoday does it */
  quick?: FilterChoice[];
  /** a quick button's own words ("key:value" -> banners.<section>.quick.<word>) in place of the filter
   * value's name: the client's "Comprar" for the operation "Venta" */
  quickWords?: Record<string, QuickKey>;
  /** one more button that follows the language the site is read in: the team speaks it too */
  quickInOwnLanguage?: (locale: string) => FilterChoice | null;
  /** a row of icon tiles under the section's head: "all", every category, then these filters.
   * Icons are lucide names (lib/category-icons.ts); categories bring theirs from the taxonomy. */
  kindTiles?: { choice: FilterChoice; icon: string }[];
  /** the categories that lead that row, by their Spanish slug, in this order; the rest follow */
  tileKinds?: string[];
  /** kinds left out of the row: they have a header tab of their own (the lawyers' Legalización) */
  notInRow?: string[];
  /** the row's tiles stand in two rows that scroll sideways together (one unless said): a long list */
  tileRows?: 1 | 2;
  /** photos in place of the tiles' icons: public/kinds/<dir>/<Spanish slug>.webp (480×320) for the kinds
   * listed, and todos.webp for "all" when `all` is set; a kind without a photo keeps its icon */
  tilePhotos?: { dir: string; all?: boolean; kinds: string[] };
  /** the client's short cards over the section (real estate, 2026-12-10): each opens a kind (its Spanish
   * slug, also a kind inside one) or a filter, words in banners.<key>.quick.<card key>. With them the row
   * shows only these, and every kind opens below under its family (menuGroups) */
  quickTiles?: QuickTile[];
  /** the phone side menu groups the section's categories into these families (Spanish slugs; names in
   * messages menu.groups.<key>); categories no family names follow at the end */
  menuGroups?: Families;
  /** the search panel under the section's banner: its drop-downs after "what" and "where"; `advanced`
   * adds an "advanced filters" link that opens the full filters */
  headSearch?: { selects: HeadSelect[]; advanced?: boolean };
  /** or, in its place, a form of separate fields that searches one category ("Make, Model, Fuel…"); with
   * `kinds` it stands in for the head search only while one of those kinds is shown (Motor: a car's form
   * once Coches is chosen, the plain "what, kind, where" on the section's page) */
  headForm?: { category: string; fields: FormField[]; kinds?: string[] };
  /** big photo cards over the kinds, each a direction of the catalogue holding some of them (Motor,
   * 2026-12-13): one is open at a time, its kinds below it as a row of photo cards */
  directions?: Directions;
  /** the filters as folding blocks with icons, in this order: "place" (the town), "category", filter
   * groups (a.<key>, price) and "more" (every group not listed). titleKey names the block when its
   * own name would not fit (a message key); "pills" shows short values side by side */
  filterBlocks?: FilterBlock[];
  /** the phone filters close with the banner's search words and the count ("Buscar ofertas (12)", the
   * client's spec for the drivers) instead of "Show 12" */
  submitShowsCount?: boolean;
  /** the sort options offered, in this order ("relevance" is added while there is a word searched for) */
  sorts?: string[];
  /** facts a card shows with an icon ("2 hab.", "75 m²") instead of as tags; the words are in messages
   * listing.facts.<key>, or the tag's own words when there is no such message ("Diésel", "2019") */
  cardFacts?: { key: string; icon: string }[];
  /** how many other features a card with facts shows as chips under the price (3 unless said) */
  cardChips?: number;
  /** "tile": the ads stand in a grid of upright cards (photo on top), the way car sites show them */
  cardLook?: "tile";
  /** "list / grid" buttons over the results; the choice is kept in the browser (lib/list-view) */
  viewSwitch?: boolean;
  /** the cards can be picked and compared side by side in a table (cars) */
  compare?: boolean;
  /** each category is a page of its own (Coches, Motos…): "clear all filters" stays inside the chosen one
   * (the client's Motor spec), where elsewhere the category is one more filter that goes too */
  keepsCategory?: boolean;
  /** the count of results as an orange badge next to the page's heading instead of inside it */
  countBadge?: boolean;
  /** tags a card leaves out: the title and the price already say them ("for rent" -> "/month") */
  cardHides?: string[];
  /** the column on the right of the list, words in messages rail.<section key>: a pitch to businesses
   * with the agency's services, or an invitation to post an ad with a few promises */
  rail?: SectionRail;
};

/** A direction of a section's catalogue (Motor's Vehículos, Maquinaria, Recambios): its kinds by Spanish
 * slug; a direction of one kind lists that kind's values of `filter` instead (the kinds of part). Its
 * words are in messages banners.<page>.directions.<key>, its photo public/kinds/<dir>/directions/<key>.webp.
 * `blocks` are the filter blocks shown while the direction is chosen but none of its kinds alone. */
export type Direction = { key: DirectionKey; icon: string; kinds: string[]; filter?: `a.${string}`; blocks?: string[] };

/** The directions and the filter blocks of the section's page while none is chosen: only what every ad
 * of the section shares (the client's spec: no car fields for parts or machines). */
export type Directions = { dir: string; list: Direction[]; blocks: string[] };

/** Families of kinds by Spanish slug, in their order; the names in messages menu.groups.<key>. */
/** Families of kinds; the phone menu shows each under its icon (without one: the icon of its first kind). */
export type Families = { key: FamilyKey; kinds: string[]; icon?: string }[];

/** A short card: it opens a kind (its Spanish slug) or switches a filter on; a filter card may name a photo
 * of the section's tilePhotos folder: a kind's (transfers: the businesses for transfer) or its own. */
export type QuickTile = { key: QuickKey; icon: string } & ({ type: "kind"; kind: string } | { type: "filter"; choice: FilterChoice; photo?: string });

export type SectionRail =
  | { pitch: "agency"; services: { key: string; icon: string }[] }
  | { pitch: "publish"; points: string[] };

/** "pills" shows short values side by side (with an icon each when valueIcons names one); "select" is a
 * drop-down, for long lists such as car makes */
export type FilterBlock = {
  key: string;
  icon: string;
  /** more filter groups under the same heading (the drivers' "Pay and allowances": salary, pay scheme,
   * allowances, extras); a block of only these names itself with titleKey */
  keys?: string[];
  open?: boolean;
  titleKey?: BlockTitleKey;
  /** "photos": each value a card with its photo (`photos`), the words under it */
  look?: "pills" | "select" | "photos";
  valueIcons?: Record<string, string>;
  /** the values' photos: public/kinds/<dir>/<attribute>/<value>.webp (lib/filter-photos) */
  photos?: { dir: string };
};

/** A field of the head form: a drop-down of a filter's values, words looked for in the title (a car's
 * model), the town, or one end of a number range ("price up to", "year from"). */
export type FormField =
  | { param: `a.${string}`; look: "select" }
  | { param: "q"; look: "text"; labelKey: string; hintKey: string }
  | { param: "location"; look: "place" }
  | { param: "price" | `a.${string}`; look: "from" | "upTo" };

/** A drop-down of the head search: the categories, a one-choice filter (a.<key>) or a price cap. */
export type HeadSelect =
  | { param: "category"; icon: string }
  | { param: `a.${string}`; icon: string }
  /** the price as "from – to", two boxes under the field */
  | { param: "price"; icon: string; look: "range" };

/**
 * What each section offers on top of its plain filters. Data, not code: another section gets its own
 * panel or buttons by adding a line here; the components read whatever is listed.
 *
 * Nothing here infers who the visitor is. Visitors vary: a Spaniard, a Ukrainian with Spanish citizenship
 * reading in Ukrainian, a newcomer reading in Spanish. The interface language says how somebody prefers
 * to read, not what papers they have, so everybody gets the same filters; the language and papers ones
 * are folded at the end.
 */
/** The jobs' filters, folded into blocks like the drivers' (owner, 2026-12-15: one look for every list). */
const JOB_BLOCKS: FilterBlock[] = [
  { key: "place", icon: "map-pin", open: true, keys: ["radius"] },
  { key: "category", icon: "briefcase", open: true, titleKey: "search.listBlocks.professions" },
  { key: "salary_min", icon: "euro", open: true, titleKey: "search.listBlocks.pay" },
  { key: "conditions", icon: "list-checks", open: true, titleKey: "search.listBlocks.conditions", keys: ["no_experience", "no_cv", "a.no_education", "a.official"] },
  { key: "schedule", icon: "calendar-range", titleKey: "search.listBlocks.schedule", keys: ["a.work_mode"] },
  { key: "contract", icon: "file-text" },
  { key: "a.documents", icon: "file-check" },
  { key: "a.suitable_for", icon: "users" },
  { key: "housing", icon: "house", titleKey: "search.listBlocks.housing", keys: ["housing", "a.housing_cost", "a.benefits"] },
  { key: "languages", icon: "languages", titleKey: "search.listBlocks.languages", keys: ["a.team_language", "no_language"] },
  { key: "posted", icon: "calendar", titleKey: "search.listBlocks.posted" },
  { key: "more", icon: "layout-grid" },
];

/** The services' filters (all services and the advisers' page alike). */
const SERVICE_BLOCKS: FilterBlock[] = [
  { key: "place", icon: "map-pin", open: true },
  { key: "category", icon: "layout-grid", open: true, titleKey: "search.listBlocks.kinds" },
  { key: "price", icon: "euro", open: true },
  { key: "conditions", icon: "list-checks", open: true, titleKey: "search.listBlocks.conditions", keys: ["urgent", "rated", "a.invoice", "a.free_consultation", "a.free_estimate", "a.open_24h", "a.weekends"] },
  { key: "a.service_format", icon: "map-pin", titleKey: "search.listBlocks.format" },
  { key: "a.service_language", icon: "languages", titleKey: "search.listBlocks.languages" },
  { key: "seller", icon: "building-2", titleKey: "search.listBlocks.seller" },
  { key: "posted", icon: "calendar", titleKey: "search.listBlocks.posted" },
  { key: "more", icon: "layout-grid" },
];

export const SECTION_UI: Record<string, SectionUi> = {
  // a category page of its own look (CATEGORY_PAGES): the advisers' catalogue of the client's mock-up
  // (2026-12-08); the kinds of paperwork are the tiles, so the search has no drop-down
  asesoria: {
    headSearch: { selects: [] },
    kindTiles: [],
    filterBlocks: SERVICE_BLOCKS,
    // the client's photos of the nine kinds and "all" (2026-12-11)
    tilePhotos: {
      dir: "asesoria",
      all: true,
      kinds: ["abogados", "extranjeria", "impuestos", "dgt-transporte", "legalizacion-apostillas", "asesoria-laboral", "gestoria", "autonomos-empresas"],
    },
  },
  // the drivers' job search (CATEGORY_PAGES, client's spec 2026-12-08): the search asks the speciality
  // and the licence; the most asked-for specialities are tiles, all of them open in the client's six groups;
  // the filters fold into the spec's blocks
  conductores: {
    submitShowsCount: true,
    headSearch: {
      selects: [
        { param: "category", icon: "truck" },
        { param: "a.licence_class", icon: "id-card" },
      ],
    },
    kindTiles: [],
    tilePhotos: {
      dir: "conductores",
      all: true,
      kinds: [
        "conductor-adr-mercancias-peligrosas",
        "conductor-animales-vivos",
        "conductor-autobus",
        "conductor-autobus-larga-distancia",
        "conductor-banera-basculante",
        "conductor-camion-grua",
        "conductor-camion-rigido",
        "conductor-cisterna-alimentaria",
        "conductor-cisterna-pulverulenta",
        "conductor-cisterna-quimica",
        "conductor-combustibles",
        "conductor-de-ambulancia",
        "conductor-de-autocar",
        "conductor-de-camion-lona",
        "conductor-de-frigorifico",
        "conductor-de-grua",
        "conductor-de-mudanzas",
        "conductor-de-portacoches",
        "conductor-de-portacontenedores",
        "conductor-de-transporte-especial",
        "conductor-de-ultima-milla",
        "conductor-distribucion-urbana",
        "conductor-hormigonera",
        "conductor-megacamion",
        "conductor-multilift",
        "conductor-paqueteria",
        "conductor-piso-movil",
        "conductor-plataforma",
        "conductor-recogida-residuos",
        "conductor-reparto-refrigerado",
        "conductor-transporte-escolar",
        "conductor-transporte-forestal",
        "conductor-transporte-gases",
        "conductor-transporte-granel",
        "conductor-transporte-urgente",
        "conductor-vtc",
      ],
    },
    tileKinds: [
      "conductor-de-portacoches",
      "conductor-de-frigorifico",
      "conductor-de-camion-lona",
      "conductor-de-portacontenedores",
      "conductor-combustibles",
      "conductor-adr-mercancias-peligrosas",
      "conductor-camion-rigido",
      "conductor-megacamion",
      "conductor-banera-basculante",
      "conductor-paqueteria",
      "conductor-autobus",
    ],
    menuGroups: [
      {
        key: "driversGeneral",
        kinds: [
          "conductor-de-portacoches",
          "conductor-de-frigorifico",
          "conductor-de-camion-lona",
          "conductor-de-portacontenedores",
          "conductor-camion-rigido",
          "conductor-megacamion",
        ],
      },
      {
        key: "driversTanks",
        kinds: [
          "conductor-cisterna-alimentaria",
          "conductor-cisterna-quimica",
          "conductor-combustibles",
          "conductor-transporte-gases",
          "conductor-cisterna-pulverulenta",
          "conductor-transporte-granel",
        ],
      },
      {
        key: "driversSpecial",
        kinds: [
          "conductor-adr-mercancias-peligrosas",
          "conductor-de-transporte-especial",
          "conductor-animales-vivos",
          "conductor-transporte-forestal",
          "conductor-piso-movil",
          "conductor-plataforma",
        ],
      },
      {
        key: "driversIndustrial",
        kinds: [
          "conductor-banera-basculante",
          "conductor-hormigonera",
          "conductor-camion-grua",
          "conductor-de-grua",
          "conductor-recogida-residuos",
          "conductor-multilift",
        ],
      },
      {
        key: "driversDelivery",
        kinds: [
          "conductor-paqueteria",
          "conductor-distribucion-urbana",
          "conductor-reparto-refrigerado",
          "conductor-de-mudanzas",
          "conductor-transporte-urgente",
          "conductor-de-ultima-milla",
        ],
      },
      {
        key: "driversPassengers",
        kinds: [
          "conductor-autobus",
          "conductor-de-autocar",
          "conductor-transporte-escolar",
          "conductor-autobus-larga-distancia",
          "conductor-vtc",
          "conductor-de-ambulancia",
        ],
      },
    ],
    filterBlocks: [
      { key: "place", icon: "map-pin", open: true, keys: ["radius"] },
      { key: "category", icon: "truck", titleKey: "banners.conductores.kind" },
      { key: "a.licence_class", icon: "id-card", open: true, look: "pills" },
      { key: "documents", icon: "file-check", titleKey: "search.driverBlocks.documents", keys: ["a.cap_95", "a.adr", "a.adr_class", "a.tacho_card", "a.driver_help", "a.documents"] },
      { key: "routes", icon: "route", titleKey: "search.driverBlocks.routes", keys: ["a.route_scope", "a.route_type", "a.route_countries"] },
      { key: "rest", icon: "calendar-range", titleKey: "search.driverBlocks.rest", keys: ["a.weeks_on_off", "a.home_time", "a.shift", "schedule"] },
      { key: "pay", icon: "euro", titleKey: "search.driverBlocks.pay", keys: ["salary_min", "a.pay_scheme", "a.allowances", "a.pay_extras"] },
      { key: "contract", icon: "file-text", titleKey: "search.driverBlocks.contract", keys: ["contract", "a.hiring"] },
      { key: "experience", icon: "graduation-cap", titleKey: "search.driverBlocks.experience", keys: ["no_experience", "a.experience_years", "a.experience_intl"] },
      { key: "a.crew", icon: "users", titleKey: "search.driverBlocks.crew" },
      {
        key: "vehicle",
        icon: "truck",
        titleKey: "search.driverBlocks.vehicle",
        keys: ["a.truck_brand", "a.cabin", "a.truck_use", "a.truck_gearbox", "a.truck_age", "a.truck_equipment", "a.pallets", "a.loading", "a.trailer_type"],
      },
      { key: "housing", icon: "house", titleKey: "search.driverBlocks.housing", keys: ["a.housing_cost", "a.benefits"] },
      { key: "languages", icon: "languages", titleKey: "search.driverBlocks.languages", keys: ["a.team_language", "no_language", "a.spanish_level", "a.english_level"] },
      { key: "a.employer_kind", icon: "building-2", titleKey: "search.driverBlocks.employer" },
      { key: "posted", icon: "calendar", titleKey: "search.driverBlocks.posted" },
      { key: "more", icon: "layout-grid" },
    ],
  },
  // the client's services page (2026-12-08): the search under the photo, then every kind of service
  "servicios-sec": {
    headSearch: { selects: [{ param: "category", icon: "layout-grid" }] },
    kindTiles: [],
    filterBlocks: SERVICE_BLOCKS,
    // the client's 21 categories in their order (2026-12-12); the lawyers have their own tab
    tileKinds: [
      "reformas", "mudanzas", "limpieza", "electricidad", "fontaneria-climatizacion", "carpinteria-cerrajeria",
      "automocion-talleres", "traducciones", "salud", "belleza", "informatica-tecnologia", "marketing-publicidad",
      "formacion-educacion", "jardineria-piscinas", "seguridad", "seguros-finanzas", "eventos-celebraciones",
      "servicios-empresas", "reparaciones", "servicios-animales", "otros-servicios",
    ],
    notInRow: ["juridico"],
    // the client's photos for all 21 (2026-12-12), placed by the number in their README
    tilePhotos: {
      dir: "servicios",
      all: true,
      kinds: [
        "reformas", "mudanzas", "limpieza", "electricidad", "fontaneria-climatizacion", "carpinteria-cerrajeria",
        "automocion-talleres", "traducciones", "salud", "belleza", "informatica-tecnologia", "marketing-publicidad",
        "formacion-educacion", "jardineria-piscinas", "seguridad", "seguros-finanzas", "eventos-celebraciones",
        "servicios-empresas", "reparaciones", "servicios-animales", "otros-servicios",
      ],
    },
  },
  [JOBS_SECTION]: {
    filterBlocks: JOB_BLOCKS,
    // the client's twelve "modalidades de empleo", in their order (2026-12-05)
    quick: [
      ["contract", "indefinido"],
      ["contract", "temporal"],
      ["schedule", "part"],
      ["a.work_mode", "seasonal"],
      ["a.work_mode", "freelance"],
      ["no_experience", "1"],
      ["housing", "1"],
      ["a.work_mode", "remote"],
      ["a.work_mode", "internship"],
      ["a.work_mode", "first_job"],
      ["a.work_mode", "public_sector"],
      ["a.suitable_for", "disability"],
    ],
    // the interface language says nothing about papers, but a team that speaks it is worth a quick
    // filter; Spanish is assumed on a Spanish site
    quickInOwnLanguage: (locale) => (locale === "es" ? null : ["a.team_language", locale]),
    // the client's jobs page (2026-12-08): the search under the photo, then the main fields of work
    headSearch: { selects: [{ param: "category", icon: "layout-grid" }] },
    kindTiles: [],
    // all 150 categories of the jobs checklist (2026-12-11) in two rows; the client's accents lead
    tileRows: 2,
    // the client's photos for all 150 categories (2026-12-12), by the checklist's numbers
    tilePhotos: { dir: "empleo", all: true, kinds: ["hosteleria", "turismo-alojamiento", "comercio", "ventas", "oficina", "direccion", "recursos-humanos", "contabilidad", "atencion-cliente", "construccion", "inmobiliaria", "oficios-instalaciones", "industria", "ingenieria", "calidad-investigacion", "compras-almacenes", "transporte", "agricultura", "limpieza", "automocion", "sanidad", "farmacia", "cuidados", "servicio-domestico", "educacion", "informatica", "marketing-publicidad", "diseno-grafico", "periodismo", "belleza", "moda", "deporte", "seguridad", "derecho", "eventos", "arte-cultura", "veterinaria", "traduccion", "administracion-publica", "energias-renovables", "otros", "fabricas-produccion", "cadenas-montaje", "envasado-empaquetado", "industria-alimentaria", "industria-carnica", "industria-pescado", "fabricas-frutas-verduras", "panaderia-industrial", "industria-bebidas", "industria-plastico", "metalurgia-soldadura", "industria-automovil", "industria-calzado", "industria-textil", "muebles-madera", "industria-papel-carton", "industria-quimica", "industria-farmaceutica-cosmetica", "industria-ceramica-vidrio", "almacenes-frigorificos", "preparacion-pedidos", "carga-descarga", "centros-logisticos", "mensajeria-reparto", "invernaderos-viveros", "recoleccion-agricola", "ganaderia", "jardineria", "lavanderias-industriales", "reciclaje-residuos", "limpieza-industrial", "mantenimiento-industrial", "mineria-canteras", "puertos-maritimo", "aviacion", "ferrocarril", "servicios-funerarios", "gasolineras", "mudanzas-montaje", "fabricacion-electrodomesticos", "industria-electronica", "fabricacion-maquinaria", "industria-aeroespacial", "industria-naval", "fabricacion-neumaticos", "fabricacion-colchones", "fabricacion-pinturas", "industria-cemento-hormigon", "prefabricados-construccion", "fabricacion-juguetes", "fabricacion-productos-limpieza", "industria-cuero", "matriceria-mecanizado", "tratamientos-acabados", "centrales-hortofruticolas", "fabricas-conservas", "industria-lactea", "fabricas-congelados", "fabricas-dulces-chocolate", "bodegas-vino", "almazaras-aceite", "fabricas-piensos", "explotaciones-avicolas", "apicultura", "acuicultura", "servicios-agricolas", "maquinaria-agricola", "cooperativas-agricolas", "produccion-ecologica", "demoliciones", "excavaciones", "carreteras-asfaltado", "andamios", "pladur-falsos-techos", "alicatados-pavimentos", "carpinteria-metalica-aluminio", "cristaleria", "impermeabilizacion-aislamiento", "fontaneria-climatizacion", "instalaciones-solares", "ascensores", "piscinas", "telecomunicaciones", "trabajos-verticales", "supermercados", "carnicerias", "pescaderias", "fruterias", "panaderias-pastelerias", "floristerias", "lavado-vehiculos", "aparcamientos", "conserjeria", "tintorerias", "reparacion-electrodomesticos", "control-plagas", "asistencia-carretera", "alquiler-vehiculos", "comercio-electronico", "residencias-centros-dia", "odontologia", "opticas-audiologia", "centros-infantiles", "parques-tematicos", "campings-turismo-rural", "servicios-nauticos", "correos", "servicios-emergencia", "organizaciones-sociales"] },
    tileKinds: ["fabricas-produccion", "compras-almacenes", "envasado-empaquetado", "agricultura", "industria-alimentaria", "cadenas-montaje", "construccion", "limpieza", "hosteleria", "metalurgia-soldadura", "oficina", "industria-textil", "comercio", "sanidad", "automocion"],
    // the 150 categories grouped into families for browsing
    menuGroups: [
      { key: "transport", kinds: ["compras-almacenes", "transporte", "almacenes-frigorificos", "preparacion-pedidos", "carga-descarga", "centros-logisticos", "mensajeria-reparto", "puertos-maritimo", "aviacion", "ferrocarril", "mudanzas-montaje", "asistencia-carretera", "correos"] },
      { key: "trades", kinds: ["construccion", "oficios-instalaciones", "muebles-madera", "demoliciones", "excavaciones", "carreteras-asfaltado", "andamios", "pladur-falsos-techos", "alicatados-pavimentos", "carpinteria-metalica-aluminio", "cristaleria", "impermeabilizacion-aislamiento", "fontaneria-climatizacion", "instalaciones-solares", "ascensores", "piscinas", "telecomunicaciones", "trabajos-verticales"] },
      { key: "industry", kinds: ["industria", "ingenieria", "calidad-investigacion", "automocion", "energias-renovables", "fabricas-produccion", "cadenas-montaje", "envasado-empaquetado", "industria-plastico", "metalurgia-soldadura", "industria-automovil", "industria-calzado", "industria-textil", "industria-papel-carton", "industria-quimica", "industria-farmaceutica-cosmetica", "industria-ceramica-vidrio", "reciclaje-residuos", "mantenimiento-industrial", "mineria-canteras", "fabricacion-electrodomesticos", "industria-electronica", "fabricacion-maquinaria", "industria-aeroespacial", "industria-naval", "fabricacion-neumaticos", "fabricacion-colchones", "fabricacion-pinturas", "industria-cemento-hormigon", "prefabricados-construccion", "fabricacion-juguetes", "fabricacion-productos-limpieza", "industria-cuero", "matriceria-mecanizado", "tratamientos-acabados"] },
      { key: "food", kinds: ["industria-alimentaria", "industria-carnica", "industria-pescado", "fabricas-frutas-verduras", "panaderia-industrial", "industria-bebidas", "centrales-hortofruticolas", "fabricas-conservas", "industria-lactea", "fabricas-congelados", "fabricas-dulces-chocolate", "bodegas-vino", "almazaras-aceite", "fabricas-piensos"] },
      { key: "nature", kinds: ["agricultura", "invernaderos-viveros", "recoleccion-agricola", "ganaderia", "jardineria", "explotaciones-avicolas", "apicultura", "acuicultura", "servicios-agricolas", "maquinaria-agricola", "cooperativas-agricolas", "produccion-ecologica"] },
      { key: "hospitality", kinds: ["hosteleria", "turismo-alojamiento", "campings-turismo-rural"] },
      { key: "sales", kinds: ["comercio", "ventas", "atencion-cliente", "supermercados", "carnicerias", "pescaderias", "fruterias", "panaderias-pastelerias", "floristerias"] },
      { key: "office", kinds: ["oficina", "direccion", "recursos-humanos", "contabilidad", "inmobiliaria", "administracion-publica"] },
      { key: "legal", kinds: ["derecho", "traduccion"] },
      { key: "digital", kinds: ["informatica", "marketing-publicidad", "diseno-grafico", "periodismo", "comercio-electronico"] },
      { key: "health", kinds: ["sanidad", "farmacia", "veterinaria", "odontologia", "opticas-audiologia", "servicios-emergencia"] },
      { key: "care", kinds: ["cuidados", "educacion", "residencias-centros-dia", "centros-infantiles", "organizaciones-sociales"] },
      { key: "home", kinds: ["limpieza", "servicio-domestico", "seguridad", "lavanderias-industriales", "limpieza-industrial"] },
      { key: "services", kinds: ["servicios-funerarios", "gasolineras", "lavado-vehiculos", "aparcamientos", "conserjeria", "tintorerias", "reparacion-electrodomesticos", "control-plagas", "alquiler-vehiculos"] },
      { key: "leisure", kinds: ["belleza", "moda", "deporte", "eventos", "arte-cultura", "parques-tematicos", "servicios-nauticos"] },
    ],
  },
  // the client's spec of 2026-12-10: the quick operations, twelve short cards, then all 36 kinds in five
  // families; the cards are shortcuts, the families hold every kind
  inmobiliaria: {
    quick: [
      ["a.operation", "sale"],
      ["a.operation", "rent"],
      ["a.operation", "share"],
      ["a.new_build", "1"],
      ["a.operation", "transfer"],
    ],
    // the client's words for these buttons (spec 2026-12-10); the filters and the ads keep the names
    quickWords: {
      "a.operation:sale": "comprar",
      "a.operation:rent": "alquilar",
      "a.operation:share": "habitaciones",
      "a.new_build:1": "obraNueva",
      "a.operation:transfer": "traspasos",
    },
    kindTiles: [],
    // the client's photos of every kind and of "all" (2026-12-11); rooms and land, split further, show
    // one of their kinds' photos
    tilePhotos: {
      dir: "inmobiliaria",
      all: true,
      kinds: ["pisos", "apartamentos", "estudios", "aticos", "duplex", "casas", "chalets", "chalets-adosados", "villas-de-lujo", "casas-rurales", "fincas-rusticas", "casas-prefabricadas", "habitaciones", "habitaciones-individuales", "habitaciones-compartidas", "alojamiento-estudiantes", "alojamiento-trabajadores", "alojamiento-conductores", "alojamiento-turistico", "locales", "oficinas", "despachos-profesionales", "negocios-traspaso", "restaurantes-cafeterias", "hoteles-hostales", "naves-industriales", "naves-logisticas", "almacenes", "centros-distribucion", "aparcamientos-camiones", "campas-vehiculos", "terrenos", "terrenos-urbanos", "terrenos-urbanizables", "terrenos-rusticos", "garajes", "trasteros", "edificios-completos"],
    },
    quickTiles: [
      { type: "kind", key: "pisos", kind: "pisos", icon: "building-2" },
      { type: "kind", key: "casas", kind: "casas", icon: "house" },
      { type: "kind", key: "chalets", kind: "chalets", icon: "tree-palm" },
      { type: "kind", key: "aticos", kind: "aticos", icon: "sun" },
      { type: "kind", key: "habitaciones", kind: "habitaciones", icon: "bed-double" },
      { type: "filter", key: "obraNueva", choice: ["a.new_build", "1"], icon: "hard-hat", photo: "obra-nueva" },
      { type: "kind", key: "locales", kind: "locales", icon: "store" },
      { type: "kind", key: "oficinas", kind: "oficinas", icon: "briefcase" },
      { type: "kind", key: "navesLogisticas", kind: "naves-logisticas", icon: "container" },
      { type: "kind", key: "parkingCamiones", kind: "aparcamientos-camiones", icon: "truck" },
      { type: "kind", key: "terrenos", kind: "terrenos", icon: "land-plot" },
      { type: "filter", key: "traspasos", choice: ["a.operation", "transfer"], icon: "handshake", photo: "negocios-traspaso" },
    ],
    menuGroups: [
      {
        key: "estateHomes",
        icon: "house",
        kinds: ["pisos", "apartamentos", "estudios", "aticos", "duplex", "casas", "chalets", "chalets-adosados", "villas-de-lujo", "casas-rurales", "fincas-rusticas", "casas-prefabricadas"],
      },
      { key: "estateRooms", icon: "bed-double", kinds: ["habitaciones", "alojamiento-estudiantes", "alojamiento-trabajadores", "alojamiento-conductores", "alojamiento-turistico"] },
      { key: "estateCommercial", icon: "store", kinds: ["locales", "oficinas", "despachos-profesionales", "negocios-traspaso", "restaurantes-cafeterias", "hoteles-hostales"] },
      { key: "estateLogistics", icon: "factory", kinds: ["naves-industriales", "naves-logisticas", "almacenes", "centros-distribucion", "aparcamientos-camiones", "campas-vehiculos"] },
      { key: "estateLand", icon: "land-plot", kinds: ["terrenos", "garajes", "trasteros", "edificios-completos"] },
    ],
    headSearch: {
      selects: [
        { param: "category", icon: "house" },
        { param: "a.operation", icon: "key-round" },
        // the client's spec (2026-12-10): a lowest and a highest price
        { param: "price", icon: "euro", look: "range" },
      ],
      advanced: true,
    },
    filterBlocks: [
      { key: "place", icon: "map-pin", open: true },
      { key: "a.operation", icon: "key-round", open: true },
      { key: "category", icon: "house", titleKey: "banners.inmobiliaria.kind" },
      { key: "price", icon: "euro" },
      { key: "a.area", icon: "ruler" },
      { key: "a.rooms", icon: "bed-double", look: "pills" },
      { key: "a.bathrooms", icon: "bath", look: "pills" },
      { key: "a.features", icon: "sparkles" },
      { key: "more", icon: "layout-grid" },
    ],
    sorts: ["new", "old", "price_asc", "price_desc", "area_desc", "area_asc"],
    viewSwitch: true,
    // the client's spec (2026-12-10): a home's card names its main features, its price per m², where and
    // when; the other features wait on the ad's page
    cardFacts: [
      { key: "area", icon: "ruler" },
      { key: "rooms", icon: "bed-double" },
      { key: "bathrooms", icon: "bath" },
      { key: "floor", icon: "layers" },
    ],
    cardChips: 0,
    cardHides: ["operation"],
    rail: {
      pitch: "agency",
      services: [
        { key: "valuation", icon: "calculator" },
        { key: "management", icon: "key-round" },
        { key: "newBuild", icon: "hard-hat" },
        { key: "mortgage", icon: "landmark" },
        { key: "assets", icon: "briefcase" },
      ],
    },
  },
  motor: {
    compare: true,
    keepsCategory: true,
    // the owner's chosen mock-up (master spec 1.2, 2026-12-13): three big cards over the nine kinds; the
    // section's page filters by what every ad shares, a direction adds what its kinds share
    directions: {
      dir: "motor",
      blocks: ["place", "seller", "posted"],
      list: [
        {
          key: "vehiculos",
          icon: "car",
          kinds: ["coches", "furgonetas", "camiones", "motos", "remolques", "caravanas-y-autocaravanas"],
          blocks: ["a.brand", "price", "place", "a.year", "a.km", "a.fuel", "a.gearbox", "a.power_cv", "seller", "a.condition", "a.dgt_label", "a.colour", "posted"],
        },
        {
          key: "maquinaria",
          icon: "tractor",
          kinds: ["maquinaria-agricola", "maquinaria-industrial"],
          blocks: ["a.brand", "price", "place", "a.year", "seller", "a.condition", "posted"],
        },
        { key: "recambios", icon: "cog", kinds: ["recambios"], filter: "a.part_kind" },
      ],
    },
    // the client's photos of the nine kinds (2026-12-11)
    tilePhotos: {
      dir: "motor",
      all: true,
      kinds: ["coches", "furgonetas", "camiones", "motos", "remolques", "caravanas-y-autocaravanas", "maquinaria-agricola", "maquinaria-industrial", "recambios"],
    },
    // the section's page asks what, which kind and where (master spec 1.2); a vehicle's page keeps the
    // client's car search (2026-12-03): one field per thing a buyer asks; the model is looked for in
    // the titles ("BMW Serie 3 320d"), as the board has no list of models
    headSearch: { selects: [{ param: "category", icon: "car" }] },
    headForm: {
      category: "coches",
      kinds: ["coches", "furgonetas", "camiones", "motos", "remolques", "caravanas-y-autocaravanas"],
      fields: [
        { param: "a.brand", look: "select" },
        { param: "q", look: "text", labelKey: "banners.motor.model", hintKey: "banners.motor.modelHint" },
        { param: "a.condition", look: "select" },
        { param: "a.fuel", look: "select" },
        { param: "a.gearbox", look: "select" },
        { param: "location", look: "place" },
        { param: "price", look: "upTo" },
        { param: "a.year", look: "from" },
        { param: "a.km", look: "upTo" },
      ],
    },
    // the client's Motor spec (2026-12-10): main filters §3 in its order, then the advanced ones §4, then
    // what only the chosen kind of vehicle has; a block shows only once a group in it has ads
    filterBlocks: [
      { key: "a.brand", icon: "car", open: true, look: "select" },
      { key: "price", icon: "euro", open: true },
      { key: "place", icon: "map-pin", open: true },
      { key: "a.year", icon: "calendar", titleKey: "search.motorBlocks.registration", keys: ["a.first_registration"] },
      { key: "a.km", icon: "gauge" },
      {
        key: "a.body",
        icon: "car-front",
        open: true,
        titleKey: "search.motorBlocks.type",
        // the client's photos of every type (2026-12-11)
        look: "photos",
        photos: { dir: "motor" },
        keys: ["a.van_body", "a.truck_type", "a.moto_type", "a.trailer_type", "a.caravan_type", "a.agri_type", "a.machine_type", "a.part_kind"],
      },
      {
        key: "a.fuel",
        icon: "fuel",
        open: true,
        look: "pills",
        valueIcons: {
          diesel: "fuel",
          gasolina: "fuel",
          hibrido: "leaf",
          hibrido_enchufable: "leaf",
          microhibrido: "leaf",
          electrico: "zap",
          gas: "flame",
          gnc: "flame",
          gnl: "flame",
          hidrogeno: "droplets",
        },
      },
      { key: "a.gearbox", icon: "cog", open: true, look: "select" },
      { key: "a.power_cv", icon: "zap", titleKey: "search.motorBlocks.power", keys: ["a.engine_cc"] },
      { key: "seller", icon: "store" },
      { key: "a.condition", icon: "sparkles" },
      // a part's own condition (new OEM, compatible, used, rebuilt, from a breaker's yard): the spec asks it
      // of every part, so it stands out instead of waiting among the technical details
      { key: "a.part_condition", icon: "sparkles" },
      // which make a part fits: the spec's compatibility, the make first (model stays free text for now)
      { key: "a.compat_brand", icon: "car", look: "select" },
      {
        key: "warranty",
        icon: "shield-check",
        titleKey: "search.motorBlocks.warranty",
        keys: ["a.warranty", "a.warranty_months", "a.itv", "a.single_owner", "a.service_book", "a.service_history", "a.verified_mileage", "a.no_declared_accidents", "a.manufacturer_cert", "a.vehicle_report"],
      },
      { key: "documents", icon: "file-check", titleKey: "search.motorBlocks.documents", keys: ["a.plates", "a.imported", "a.papers", "a.can_register", "a.transfer_included"] },
      {
        key: "financing",
        icon: "landmark",
        titleKey: "search.motorBlocks.financing",
        keys: ["a.vat", "a.financing", "a.monthly_fee", "a.down_payment", "a.trade_in", "a.renting", "a.leasing"],
      },
      { key: "a.dgt_label", icon: "leaf" },
      { key: "environment", icon: "wind", titleKey: "search.motorBlocks.environment", keys: ["a.euro_norm", "a.co2", "a.consumption"] },
      { key: "a.colour", icon: "palette", titleKey: "search.motorBlocks.colour", keys: ["a.metallic"] },
      { key: "a.upholstery", icon: "sofa" },
      { key: "posted", icon: "calendar", titleKey: "search.driverBlocks.posted" },
      {
        key: "electric",
        icon: "battery-charging",
        titleKey: "search.motorBlocks.electric",
        keys: ["a.ev_range_km", "a.battery_kwh", "a.charge_kw", "a.battery_health", "a.battery_cert", "a.battery_owned"],
      },
      // the rest of the chosen kind's own fields (axles, payload, hours, berths…)
      { key: "more", icon: "ruler", titleKey: "search.motorBlocks.tech" },
      {
        key: "equipment",
        icon: "list-checks",
        titleKey: "search.motorBlocks.equipment",
        keys: [
          "a.eq_confort",
          "a.eq_seguridad",
          "a.eq_multimedia",
          "a.eq_asistencia",
          "a.eq_iluminacion",
          "a.eq_interior",
          "a.eq_exterior",
          "a.eq_electricos",
          "a.eq_furgoneta",
          "a.eq_motor",
          "a.eq_confort_camion",
          "a.eq_seguridad_camion",
          "a.eq_profesional",
          "a.eq_moto",
          "a.eq_caravana",
        ],
      },
    ],
    sorts: ["new", "old", "price_asc", "price_desc", "year_desc", "km_asc"],
    cardFacts: [
      { key: "year", icon: "calendar" },
      { key: "fuel", icon: "fuel" },
      { key: "gearbox", icon: "cog" },
      { key: "km", icon: "gauge" },
    ],
    cardLook: "tile",
    countBadge: true,
    rail: { pitch: "publish", points: ["fast", "kinds", "spain"] },
  },
};

export const sectionUi = (key: string | null | undefined): SectionUi => (key && SECTION_UI[key]) || {};

/** The one-click buttons for this section, in the visitor's language. */
/** A quick button's own words, when the section gives them (SECTION_UI.quickWords). */
export function quickWord(sectionKey: string | null | undefined, [key, value]: FilterChoice): QuickKey | undefined {
  return sectionUi(sectionKey).quickWords?.[`${key}:${value}`];
}

export function quickFilters(sectionKey: string | null | undefined, locale: string): FilterChoice[] {
  const ui = sectionUi(sectionKey);
  const own = ui.quickInOwnLanguage?.(locale);
  return [...(ui.quick ?? []), ...(own ? [own] : [])];
}

/**
 * Category pages with a look of their own, "<section key>/<Spanish slug>" -> the key they go by in
 * SECTION_UI (banner search, tiles), SECTION_BANNERS and messages banners.<key>. Their tiles are the kinds
 * inside the category; everything else on the page (filters, cards, sorting) stays the section's.
 */
const CATEGORY_PAGES: Record<string, string> = {
  "servicios-sec/juridico": "asesoria",
  // the drivers' job search of the client's spec (2026-12-08): every transport job, filters on the left
  [`${JOBS_SECTION}/${DRIVERS_CATEGORY}`]: "conductores",
};

export const categoryPageKey = (sectionKey: string, sectorKey: string | null | undefined): string | null =>
  (sectorKey && CATEGORY_PAGES[`${sectionKey}/${sectorKey}`]) || null;

/**
 * The kinds a visitor picks from: a retired kind (open_for_posts false: the drivers' old categories left
 * over from the client's 36 specialities) keeps its old ads and its page, but menus, tiles, the search's
 * drop-down and the posting form no longer offer it. `keep` is a kind already chosen (an ad being edited).
 */
export function offeredKinds<T extends { id: number; open_for_posts?: boolean }>(kinds: T[], keep?: number | null): T[] {
  return kinds.filter((c) => c.open_for_posts !== false || c.id === keep);
}

/** Whether "clear all filters" keeps the category the page shows: a category page of its own look (the
 * drivers) is its category, and so is every category of a section whose categories are pages (Motor). */
export function clearKeepsCategory(sectionKey: string, uiKey: string | null | undefined): boolean {
  return Boolean(uiKey && uiKey !== sectionKey) || Boolean(sectionUi(sectionKey).keepsCategory);
}
