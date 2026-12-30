import {
  buildChoroplethBreaks,
  classIndexFor,
  formatBreakLabel,
  provincePopulation,
  ratePer100k,
  referenceRate,
  relativeClassFor,
} from "../../lib/population.js";
import { buildMapLocations } from "../../lib/communityLocations.js";
/**
 * Colores de la coropleta, aparte de `StatsMap.jsx` para que la leyenda no arrastre ArcGIS.
 * Rampa secuencial azul (claro → oscuro); el cero va en gris, porque "nada" no es "poco".
 */
export const CHOROPLETH_COLORS = ["#cce3fd", "#84b9f3", "#338ced", "#1b64be", "#0e3d7e"];
export const CHOROPLETH_ZERO = "#eef1f5";

/**
 * Barras al 100 %: paleta categórica en orden fijo (azul, naranja, turquesa), validada con el
 * validador de la skill de dataviz. Ninguna barra segmentada tiene más de tres valores con
 * color: con un cuarto, naranja y amarillo dejan de distinguirse. Contraste < 3:1 en naranja
 * y turquesa: por eso la leyenda lleva siempre etiqueta y número.
 */
export const SEGMENT_COLORS = ["#257de0", "#f47230", "#00b894"];
/** "No sabemos": gris, nunca un color de categoría. */
export const SEGMENT_NEUTRAL = "#b5c0d0";
/** Dimensiones ordinales (de local a internacional): rampa secuencial, no categórica. */
export { ORDINAL_SEGMENT_FIELDS as SEGMENT_ORDINAL_FIELDS } from "../../lib/statsChartViews.js";
import { ORDINAL_SEGMENT_FIELDS } from "../../lib/statsChartViews.js";

export function segmentColor(field, segment) {
  if (segment.neutral) return SEGMENT_NEUTRAL;
  const palette = ORDINAL_SEGMENT_FIELDS.has(field) ? CHOROPLETH_COLORS : SEGMENT_COLORS;
  return palette[Math.min(segment.colorIndex, palette.length - 1)];
}

/**
 * "Frente a la media": divergente de dos brazos con el centro en gris. Naranja por debajo, azul
 * por encima (el azul de siempre es "más"); el gris del centro dice "nada que ver aquí". Validada
 * con el validador de la skill de dataviz: ΔE ≥ 15 entre vecinos con daltonismo. Contraste < 3:1
 * en los claros: la leyenda lleva siempre texto, y el tooltip la proporción.
 */
export const RELATIVE_COLORS = ["#c0501a", "#f3a977", "#e3e6eb", "#84b9f3", "#1b64be"];

/**
 * Clases de color del mapa, `[{ value, label, color }]`, para la lectura por habitante
 * (`breaks` de `buildChoroplethBreaks`) o frente a la media (`relativeLabel(index)`).
 */
export function mapColorClasses({ mode, breaks = [], locale = "es", relativeLabel = (index) => String(index) }) {
  if (mode === "relative") {
    return RELATIVE_COLORS.map((color, index) => ({ value: index, label: relativeLabel(index), color }));
  }
  return [
    { value: -1, label: new Intl.NumberFormat(locale, { minimumFractionDigits: 1 }).format(0), color: CHOROPLETH_ZERO },
    ...breaks.map((entry, index) => ({ value: index, label: formatBreakLabel(entry, index, { byRate: true, locale }), color: CHOROPLETH_COLORS[index] })),
  ];
}

/**
 * Especialización sin muestra (menos de 10 comunidades con temática): **rayado**, no un gris más.
 * Junto al gris de «en la media», otro gris se leería como «también en la media».
 */
export const SMALL_SAMPLE_CLASS = -3;
export const SMALL_SAMPLE_COLOR = "#9aa5b4";

/** Fuera de la zona filtrada: blanco, para que no se lea como "cero" ni como "en la media". */
export const OUTSIDE_ZONE_CLASS = -2;
export const OUTSIDE_ZONE_COLOR = "#ffffff";

/**
 * Todo lo que el mapa necesita para colorear, compartido por el panel y la infografía:
 * `{ rates, reference, classes, classOf }`.
 *
 * - `domain`: provincias de la zona (`domainFor("provinces", filters)`). Las de fuera no entran
 *   en los cortes ni en la media, y se pintan aparte (`OUTSIDE_ZONE_CLASS`, con su entrada en la
 *   leyenda sólo si hay zona: `outsideLabel`).
 * - `mode`: `count` (sin clases), `rate`, `relative` o `specialization` (con `specialization`,
 *   de `buildTopicSpecialization`: mismas cinco clases que `relative`, sobre el peso de la familia).
 */
export function buildTerritoryMapClasses({ mode, stats, population, domain, locale = "es", relativeLabel, outsideLabel = null, specialization = null, smallSampleLabel = "" }) {
  const inZone = new Set(domain);
  const rates = new Map();
  for (const row of stats?.rows ?? []) {
    if (!inZone.has(row.value)) continue;
    rates.set(row.value, ratePer100k(row.count, provincePopulation(population, row.value)) ?? 0);
  }
  for (const provinceId of domain) if (!rates.has(provinceId)) rates.set(provinceId, 0);
  const reference = referenceRate(stats, population, domain);
  if (mode === "specialization" && specialization) {
    const classes = mapColorClasses({ mode: "relative", locale, relativeLabel });
    classes.push({ value: SMALL_SAMPLE_CLASS, label: smallSampleLabel, color: SMALL_SAMPLE_COLOR, pattern: "hatch" });
    if (outsideLabel) classes.push({ value: OUTSIDE_ZONE_CLASS, label: outsideLabel, color: OUTSIDE_ZONE_COLOR });
    const classOf = (provinceId) => {
      const entry = specialization.byProvince.get(provinceId);
      if (!entry) return OUTSIDE_ZONE_CLASS;
      if (!entry.sample) return SMALL_SAMPLE_CLASS;
      return relativeClassFor(entry.share, specialization.national.share) ?? 2;
    };
    return { rates, reference, classes, classOf };
  }
  if (mode === "count" || mode === "venues" || mode === "specialization" || !population) return { rates, reference, classes: null, classOf: () => -1 };

  const breaks = buildChoroplethBreaks([...rates.values()]);
  const classes = mapColorClasses({ mode, breaks, locale, relativeLabel });
  if (outsideLabel) classes.push({ value: OUTSIDE_ZONE_CLASS, label: outsideLabel, color: OUTSIDE_ZONE_COLOR });
  const classOf = (provinceId) => {
    if (!rates.has(provinceId)) return OUTSIDE_ZONE_CLASS;
    const rate = rates.get(provinceId);
    return mode === "relative" ? relativeClassFor(rate, reference?.rate) ?? 2 : classIndexFor(rate, breaks);
  };
  return { rates, reference, classes, classOf };
}

/**
 * Sedes por tipo (mapa de sedes agrupadas en donuts): cuatro grupos en orden fijo. Los tres con
 * color son la paleta categórica de las barras al 100 %; lo que se pliega en «otros» (grupos
 * colaborativos, meta-comunidades, apoyo mutuo: 25 sedes entre las tres) va en gris. Conferencias
 * y hackathones van juntos, como en «Grandes eventos» de Novedades. Los paraguas no tienen sede.
 */
export const VENUE_GROUPS = [
  { id: "meetup", types: ["tech-meetup"], color: SEGMENT_COLORS[0] },
  { id: "bigEvents", types: ["conference", "hackathon"], color: SEGMENT_COLORS[1] },
  { id: "hacklab", types: ["hacklab"], color: SEGMENT_COLORS[2] },
  { id: "other", types: [], color: SEGMENT_NEUTRAL },
];

export function venueGroupOf(communityType) {
  return VENUE_GROUPS.find((group) => group.types.includes(communityType))?.id ?? "other";
}

/**
 * Sedes del mapa por tipo, `[{ lon, lat, grp, name }]`: las mismas que pinta el visor del mapa
 * (`displayOnMap`, con coordenadas, una por sede), sin los paraguas. Panel e imagen las sacan de
 * aquí, para que la imagen no pinte otras.
 */
export function buildVenuePoints(communities) {
  return buildMapLocations(communities.filter((community) => community.displayOnMap && community.communityType !== "umbrella-org"))
    .map(({ community, location }) => ({
      lon: location.latLon.lon,
      lat: location.latLon.lat,
      grp: venueGroupOf(community.communityType),
      name: community.name,
    }));
}

/**
 * Mapa de lo que falta (Mantengo): color = qué parte de las comunidades de la provincia tiene el
 * dato, en cinco tramos **fijos** de 20 % (la rampa azul: más hecho, más oscuro). Fijos y no
 * calculados sobre los datos, para que el mapa de hoy se compare con el del mes que viene. Sin
 * comunidades, gris: no hay nada que completar, que no es lo mismo que un 0 %.
 */
export const COVERAGE_BREAKS = [0.2, 0.4, 0.6, 0.8];
export const EMPTY_PROVINCE_CLASS = -4;

export function coverageClassFor(share) {
  if (share == null) return EMPTY_PROVINCE_CLASS;
  const index = COVERAGE_BREAKS.findIndex((limit) => share < limit);
  return index === -1 ? COVERAGE_BREAKS.length : index;
}

export function buildCoverageMapClasses({ rows, locale = "es", emptyLabel = "", outsideLabel = null }) {
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 });
  const edges = [0, ...COVERAGE_BREAKS, 1];
  const classes = CHOROPLETH_COLORS.map((color, index) => ({
    value: index,
    label: `${percent.format(edges[index])}–${percent.format(edges[index + 1])}`,
    color,
  }));
  classes.push({ value: EMPTY_PROVINCE_CLASS, label: emptyLabel, color: CHOROPLETH_ZERO });
  if (outsideLabel) classes.push({ value: OUTSIDE_ZONE_CLASS, label: outsideLabel, color: OUTSIDE_ZONE_COLOR });
  const byProvince = new Map(rows.map((row) => [row.value, row]));
  const classOf = (provinceId) => {
    const row = byProvince.get(provinceId);
    return row ? coverageClassFor(row.share) : OUTSIDE_ZONE_CLASS;
  };
  return { classes, classOf };
}

/**
 * Mapa de «comprobar una fecha» (Organizo): la provincia en naranja si hay algo **anunciado** en
 * esas fechas (competencia segura) y en naranja claro si sólo se celebró algo **hace un año**
 * (probable que se repita). Son los dos naranjas de la divergente, ya validados como pareja; el
 * naranja es «ojo», no «más». Sin nada, el gris de siempre.
 */
export const CLASH_ANNOUNCED_CLASS = 0;
export const CLASH_LAST_YEAR_CLASS = 1;

export function buildClashMapClasses({ byProvince, labels }) {
  const classes = [
    { value: CLASH_ANNOUNCED_CLASS, label: labels.announced, color: RELATIVE_COLORS[0] },
    { value: CLASH_LAST_YEAR_CLASS, label: labels.lastYear, color: RELATIVE_COLORS[1] },
    { value: EMPTY_PROVINCE_CLASS, label: labels.none, color: CHOROPLETH_ZERO },
  ];
  const classOf = (provinceId) => {
    const entry = byProvince.get(provinceId);
    if (entry?.announced.length) return CLASH_ANNOUNCED_CLASS;
    if (entry?.lastYear.length) return CLASH_LAST_YEAR_CLASS;
    return EMPTY_PROVINCE_CLASS;
  };
  return { classes, classOf };
}
