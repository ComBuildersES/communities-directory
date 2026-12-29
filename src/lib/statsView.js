/**
 * Vista de estadísticas (`?view=stats`). Lógica pura; el recuento está en `directoryStats.js`.
 *
 * Los filtros **son los del directorio**: pulsar una barra añade ese valor al filtro, el chip
 * aparece en la barra de resultados y "Ver N comunidades" lleva al listado con exactamente
 * esas comunidades. No hay estado propio de la vista salvo qué panel se mira.
 *
 * Cruce: cada gráfica se cuenta con **todos los filtros menos el suyo**. Si no, al pulsar
 * "Conferencia" la gráfica de tipos se quedaría con una sola barra y no habría forma de ver,
 * ni de sumar, las demás. Es el mismo criterio que el recuento del switch de revisión.
 */

import { searchFaceted } from "../data/searchFaceted.js";
import { countDimension, STATS_DIMENSIONS, STATS_NONE } from "./directoryStats.js";
import { PROVINCE_LABEL_IDS, SPAIN_REGIONS } from "./spainRegions.js";

export const STATS_VIEW = "stats";
export const STATS_PANEL_PARAM = "panel";

/**
 * Cómo se leen las barras: número de comunidades (`count`, por defecto) o porcentaje
 * (`share`). Va en la URL (`?metric=share`) para que un enlace compartido diga lo mismo que vio
 * quien lo compartió.
 */
export const STATS_METRIC_PARAM = "metric";
export const STATS_METRICS = ["count", "share"];
export const DEFAULT_STATS_METRIC = "count";

export function parseStatsMetric(search = "") {
  const metric = new URLSearchParams(search).get(STATS_METRIC_PARAM);
  return STATS_METRICS.includes(metric) ? metric : DEFAULT_STATS_METRIC;
}

/**
 * Texto del valor de una barra. El porcentaje es sobre la **base de la gráfica**: las
 * comunidades que cumplen los demás filtros, que es lo que esa gráfica reparte. Por debajo del
 * 1 % se dice "<1 %": un "0 %" junto a una barra que existe se lee como un error.
 */
export function formatStatValue(count, total, { metric = DEFAULT_STATS_METRIC, locale = "es" } = {}) {
  if (metric !== "share") return new Intl.NumberFormat(locale).format(count);
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 });
  if (!total || count === 0) return percent.format(0);
  const share = count / total;
  return share < 0.01 ? `<${percent.format(0.01)}` : percent.format(share);
}

/**
 * Valores que se enseñan **aunque cuenten cero**. Sólo en territorio: una provincia sin
 * comunidades es un dato ("desiertos"), mientras que un tipo de comunidad a cero sólo es ruido.
 */
export const STATS_DOMAINS = {
  regions: SPAIN_REGIONS.map((region) => region.id),
  provinces: PROVINCE_LABEL_IDS,
};

/**
 * Paneles por persona. Cada uno es una lista de secciones y, en cada sección, de gráficas
 * (`field` de `STATS_DIMENSIONS` + cuántas barras se ven antes de "ver todas"). Añadir un
 * panel es añadir una entrada aquí, no un componente.
 */
export const STATS_PANELS = [
  {
    id: "explore",
    sections: [
      // `territory`: lleva el mapa y la lectura por habitante (src/lib/population.js).
      { id: "where", territory: true, charts: [{ field: "regions" }, { field: "provinces", limit: 10 }] },
      {
        id: "what",
        charts: [
          { field: "communityType" },
          { field: "eventFormat" },
          { field: "tags", limit: 12 },
          { field: "targetAudience", limit: 10 },
          { field: "langs" },
        ],
      },
      { id: "how", charts: [{ field: "eventPlatforms" }, { field: "oteHosting" }, { field: "channels", limit: 10 }] },
      { id: "open", charts: [{ field: "openTo" }, { field: "directContact" }] },
      { id: "state", charts: [{ field: "status" }, { field: "geographicScope" }, { field: "humanValidated" }] },
    ],
  },
];

export const DEFAULT_STATS_PANEL = STATS_PANELS[0].id;

/** Panel de la URL (`?panel=`), o el de defecto si no existe. */
export function parseStatsPanel(search = "") {
  const panel = new URLSearchParams(search).get(STATS_PANEL_PARAM);
  return STATS_PANELS.some((entry) => entry.id === panel) ? panel : DEFAULT_STATS_PANEL;
}

export function getStatsPanel(id = DEFAULT_STATS_PANEL) {
  return STATS_PANELS.find((panel) => panel.id === id) ?? STATS_PANELS[0];
}

/**
 * Dominio de una gráfica con los filtros puestos. Con una comunidad autónoma filtrada, las
 * provincias a cero son sólo las suyas: las 52 enteras llenarían la gráfica de ceros que nadie
 * ha preguntado.
 */
export function domainFor(field, filters = {}) {
  const domain = STATS_DOMAINS[field] ?? [];
  if (field !== "provinces" || !filters.regions?.length) return domain;
  const selected = new Set(filters.regions.map(normalize));
  return SPAIN_REGIONS.filter((region) => selected.has(region.id)).flatMap((region) => region.provinces);
}

const MATCH_KEY_OF = { tags: "tagMatch", targetAudience: "audienceMatch" };

/** Los filtros sin los de una dimensión (y su modo "todas", si lo tiene). */
export function withoutFilter(filters = {}, field) {
  const next = { ...filters };
  delete next[field];
  if (MATCH_KEY_OF[field]) delete next[MATCH_KEY_OF[field]];
  return next;
}

function normalize(value) {
  return value?.toString().trim().toLowerCase();
}

export function isValueSelected(filters = {}, field, value) {
  return (filters[field] ?? []).some((selected) => normalize(selected) === normalize(value));
}

/**
 * Recuento de una gráfica con el cruce aplicado.
 *
 * Devuelve lo de `countDimension` más `rows`: las barras a pintar, con `selected` y con los
 * valores del dominio a cero. Un valor **seleccionado** sale siempre, aunque cuente cero con
 * los demás filtros: es la única forma de poder quitarlo desde la gráfica.
 */
export function buildChartStats({ data, index, filters, field }) {
  const dimension = STATS_DIMENSIONS.find((entry) => entry.field === field) ?? { field };
  const base = searchFaceted(data, index, withoutFilter(filters, field));
  const stats = countDimension(base, dimension);

  const rows = stats.buckets.map((bucket) => ({ ...bucket }));
  const seen = new Set(rows.map((row) => normalize(row.value)));
  const addZero = (value) => {
    if (seen.has(normalize(value))) return;
    seen.add(normalize(value));
    rows.push({ value, count: 0 });
  };
  domainFor(field, filters).forEach(addZero);
  (filters[field] ?? []).forEach(addZero);

  // "Sin dato" (`none`) va siempre al final: no compite con los valores por el primer puesto.
  rows.sort((a, b) => {
    const aNone = a.value === STATS_NONE;
    const bNone = b.value === STATS_NONE;
    if (aNone !== bNone) return aNone ? 1 : -1;
    return b.count - a.count || String(a.value).localeCompare(String(b.value));
  });
  for (const row of rows) row.selected = isValueSelected(filters, field, row.value);

  return { ...stats, rows, max: Math.max(0, ...rows.map((row) => row.count)) };
}

/**
 * Qué barras se ven plegada la gráfica: las `limit` primeras, más las seleccionadas y la de
 * "sin dato" aunque queden más abajo. Esconder lo seleccionado dejaría un filtro activo sin
 * barra que lo explique, y esconder el `none` es esconder el hueco.
 */
export function visibleRows(rows = [], { limit, expanded = false } = {}) {
  if (expanded || !limit || rows.length <= limit) return rows;
  return rows.filter((row, position) => position < limit || row.selected || row.value === STATS_NONE);
}

/**
 * Cifras clave sobre lo que se está mirando. Los porcentajes se dan con su numerador: "25 %"
 * a secas no deja ver si son 100 comunidades o 4.
 */
export function buildStatsSummary(communities = [], { provincesTotal = PROVINCE_LABEL_IDS.length } = {}) {
  const total = communities.length;
  const provinces = new Set();
  let withAgenda = 0;
  let withContact = 0;
  for (const community of communities) {
    for (const province of community.provinces ?? []) if (province !== STATS_NONE) provinces.add(province);
    if ((community.eventPlatforms ?? []).includes("ote")) withAgenda += 1;
    if (community.directContact === true) withContact += 1;
  }
  return {
    total,
    provinces: provinces.size,
    // "8 de 52" con Andalucía filtrada no dice nada: el total es el de lo que se está mirando.
    provincesTotal,
    withAgenda,
    withContact,
  };
}

/** Porcentaje entero, sin dividir por cero. */
export function percentOf(part, total) {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}
