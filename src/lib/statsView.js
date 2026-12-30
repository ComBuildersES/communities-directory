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
import { COVERAGE_CHECKS } from "./dataCoverage.js";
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
      { id: "where", kind: "territory", charts: [{ field: "regions" }, { field: "provinces", limit: 10 }] },
      {
        id: "what",
        charts: [
          { field: "communityType" },
          { field: "eventFormat", kind: "segments" },
          { field: "tagFamilies", limit: 8 },
          // `secondary`: detrás de «Ver N gráficas más». La sección era el doble de larga que las
          // demás; las temáticas sueltas detallan las familias, y público e idioma tienen poca
          // muestra. Salen igual si tienen un filtro puesto (`visibleSectionCharts`).
          { field: "tags", limit: 12, secondary: true },
          { field: "targetAudience", limit: 10, secondary: true },
          { field: "langs", secondary: true },
        ],
      },
      { id: "how", charts: [{ field: "signupPlatforms" }, { field: "oteHosting" }, { field: "channels", limit: 10 }] },
      { id: "open", charts: [{ field: "openTo" }, { field: "directContact", kind: "segments" }] },
      {
        id: "state",
        charts: [
          { field: "status", kind: "segments" },
          { field: "geographicScope", kind: "segments" },
          { field: "humanValidated", kind: "segments" },
        ],
      },
      // `history`: altas y salidas desde el corte (#437), de `feeds/events.json`.
      { id: "changes", kind: "history", charts: [] },
      // `agenda`: eventos anunciados por mes, de `feeds/agenda.json` (src/lib/directoryHistory.js).
      { id: "agenda", kind: "agenda", charts: [] },
    ],
  },
  {
    // Quien organiza (o quiere montar) una comunidad: qué hay en su zona, qué falta y qué usan
    // las parecidas a la suya.
    id: "organize",
    sections: [
      { id: "myZone", kind: "territory", charts: [{ field: "regions" }, { field: "provinces", limit: 10 }] },
      // `gaps`: temáticas por debajo de lo esperable en la zona (`buildTopicGaps`).
      { id: "gaps", kind: "gaps", charts: [] },
      // `calendar`: cuándo hay más o menos conferencias, y una fecha contra lo anunciado y los
      // festivos (src/lib/conferenceCalendar.js, datos del build diario).
      { id: "when", kind: "calendar", charts: [] },
      {
        id: "peers",
        charts: [
          { field: "signupPlatforms" },
          { field: "oteHosting" },
          { field: "channels", limit: 10 },
          { field: "eventFormat", kind: "segments" },
        ],
      },
      { id: "openness", charts: [{ field: "openTo" }, { field: "directContact", kind: "segments" }] },
    ],
  },
  {
    // Quien patrocina, cede sede o apoya: dónde hay masa crítica de un tema y por dónde entrar.
    id: "support",
    sections: [
      { id: "mass", kind: "territory", charts: [{ field: "regions" }, { field: "provinces", limit: 10 }] },
      // Familia de temática × comunidad autónoma: en qué es fuerte cada zona (src/lib/topicMatrix.js).
      { id: "matrix", kind: "matrix", charts: [] },
      { id: "audience", charts: [{ field: "tags", limit: 12 }, { field: "targetAudience", limit: 10 }, { field: "communityType" }] },
      {
        id: "doors",
        charts: [
          { field: "openTo" },
          { field: "directContact", kind: "segments" },
          { field: "geographicScope", kind: "segments" },
          { field: "eventFormat", kind: "segments" },
        ],
      },
    ],
  },
  {
    // Quien mantiene los datos (responsables provinciales): qué falta y dónde.
    id: "maintain",
    sections: [
      // `coverage`: cuántas tienen cada campo (`buildCoverageRows`, mismos criterios que `llms.txt`).
      { id: "coverage", kind: "coverage", charts: [] },
      // `coverageByZone`: lo mismo por comunidad autónoma (`buildCoverageByZone`).
      { id: "byZone", kind: "coverageByZone", charts: [] },
      { id: "reach", charts: [{ field: "directContact", kind: "segments" }, { field: "channels", limit: 10 }] },
      {
        id: "review",
        charts: [
          { field: "humanValidated", kind: "segments" },
          { field: "status", kind: "segments" },
          { field: "geographicScope", kind: "segments" },
        ],
      },
      { id: "changes", kind: "history", charts: [] },
    ],
  },
];

/**
 * Gráficas de una sección que se pintan: las principales y, si la sección está abierta o tienen un
 * filtro puesto, también las secundarias (una gráfica escondida con su filtro activo dejaría el
 * chip sin la barra que lo explica). `hidden` son las que quedan detrás de «Ver más».
 */
export function visibleSectionCharts(section, filters = {}, expanded = false) {
  const charts = section.charts ?? [];
  const isActive = (field) => (filters[field] ?? []).length > 0;
  const shown = charts.filter((chart) => !chart.secondary || expanded || isActive(chart.field));
  return { shown, hidden: charts.filter((chart) => !shown.includes(chart)) };
}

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

  // Referencia (barra fantasma): la misma gráfica con sólo la base (estado, lista de favoritas).
  // Sólo existe si hay algo más filtrado: sin eso, fantasma y barra serían la misma.
  const hasReference = hasReferenceGap(filters, field);
  const reference = hasReference
    ? countDimension(searchFaceted(data, index, withoutFilter(referenceFilters(filters), field)), dimension)
    : stats;
  const referenceCounts = new Map(reference.buckets.map((bucket) => [normalize(bucket.value), bucket.count]));

  const rows = stats.buckets.map((bucket) => ({ ...bucket }));
  const seen = new Set(rows.map((row) => normalize(row.value)));
  const addZero = (value) => {
    if (seen.has(normalize(value))) return;
    seen.add(normalize(value));
    rows.push({ value, count: 0 });
  };
  domainFor(field, filters).forEach(addZero);
  (filters[field] ?? []).forEach(addZero);
  // Con referencia, una barra que se queda a cero **no desaparece**: se queda en su sitio con su
  // fantasma. Si desapareciera, las de debajo subirían y no se vería qué ha cambiado.
  if (hasReference) reference.buckets.forEach((bucket) => addZero(bucket.value));

  for (const row of rows) {
    row.selected = isValueSelected(filters, field, row.value);
    row.referenceCount = referenceCounts.get(normalize(row.value)) ?? 0;
  }
  sortStatRows(rows, hasReference ? "referenceCount" : "count");

  return {
    ...stats,
    leading: leadingUnion(base, dimension, rows),
    rows,
    max: Math.max(0, ...rows.map((row) => row.count)),
    hasReference,
    referenceTotal: reference.total,
    referenceMax: Math.max(0, ...rows.map((row) => row.referenceCount)),
  };
}

/** Cuántos valores de cabeza mide `leadingUnion`. */
export const LEADING_UNION_SIZE = 3;

/**
 * Las barras de cabeza (por recuento, sin "sin dato") y cuántas comunidades distintas suman
 * juntas: `union[k]` = comunidades con alguno de los `k + 1` primeros valores. En un campo
 * multivalor (provincias, idiomas) sumar barras contaría dos veces a quien tiene dos sedes, así
 * que "Madrid y Barcelona reúnen el 30 %" sólo se puede decir contando comunidades, no barras.
 * Las generalistas entran en todas (el filtro también las incluye).
 */
export function leadingUnion(communities = [], dimension = {}, rows = []) {
  const values = rows
    .filter((row) => row.count > 0 && row.value !== STATS_NONE)
    .sort((a, b) => b.count - a.count || String(a.value).localeCompare(String(b.value)))
    .slice(0, LEADING_UNION_SIZE)
    .map((row) => row.value);
  const position = new Map(values.map((value, rank) => [normalize(value), rank]));
  const union = values.map(() => 0);
  for (const community of communities) {
    let first = Infinity;
    if (dimension.matchesAllKey && community[dimension.matchesAllKey]) first = 0;
    else {
      const raw = community[dimension.field];
      for (const value of Array.isArray(raw) ? raw : [raw]) {
        const rank = position.get(normalize(value));
        if (rank !== undefined && rank < first) first = rank;
      }
    }
    for (let rank = first; rank < union.length; rank += 1) union[rank] += 1;
  }
  return { values, union };
}

/**
 * Orden de las barras. Con más filtros que la base se ordena por la **referencia**, no por lo
 * filtrado: al pulsar una barra de otra gráfica las filas no se reordenan, sólo cambian de
 * largo, y eso es lo que deja ver qué ha cambiado. "Sin dato" (`none`) va siempre al final.
 */
export function sortStatRows(rows, key = "count") {
  return rows.sort((a, b) => {
    const aNone = a.value === STATS_NONE;
    const bNone = b.value === STATS_NONE;
    if (aNone !== bNone) return aNone ? 1 : -1;
    // El desempate es por nombre, nunca por lo filtrado: si no, dos empatadas se cruzarían al filtrar.
    return (b[key] ?? 0) - (a[key] ?? 0) || String(a.value).localeCompare(String(b.value));
  });
}

/**
 * Filtros que forman la **base** con la que se compara: el estado (por defecto, activas) y una
 * lista de favoritas (`id`). Lo demás es "lo que se está mirando".
 */
export const STATS_REFERENCE_KEYS = ["status", "id"];

export function referenceFilters(filters = {}) {
  const next = {};
  for (const key of STATS_REFERENCE_KEYS) if (filters[key]?.length) next[key] = filters[key];
  return next;
}

/** ¿Hay, sin contar el filtro de la propia gráfica, algo filtrado más allá de la base? */
export function hasReferenceGap(filters = {}, field) {
  const ignored = new Set([...STATS_REFERENCE_KEYS, ...Object.values(MATCH_KEY_OF)]);
  return Object.entries(withoutFilter(filters, field)).some(([key, values]) => !ignored.has(key) && values?.length > 0);
}

/**
 * Geometría de una barra con su fantasma. En número, barra y fantasma comparten escala (la
 * barra cabe siempre dentro del fantasma: es un subconjunto). En porcentaje se comparan
 * repartos, no tamaños: la barra es la cuota de la gráfica y la marca, la cuota de referencia.
 * Devuelve anchos en % del carril.
 */
export function barGeometry(row, stats, { metric = DEFAULT_STATS_METRIC } = {}) {
  const minWidth = (value, width) => (value > 0 ? Math.max(width, 1.5) : 0);
  if (!stats.hasReference) {
    return { width: stats.max > 0 ? minWidth(row.count, (row.count / stats.max) * 100) : 0, reference: null, marker: null };
  }
  if (metric === "share") {
    const share = stats.total > 0 ? row.count / stats.total : 0;
    const referenceShare = stats.referenceTotal > 0 ? row.referenceCount / stats.referenceTotal : 0;
    const scale = Math.max(...stats.rows.map((entry) => Math.max(
      stats.total > 0 ? entry.count / stats.total : 0,
      stats.referenceTotal > 0 ? entry.referenceCount / stats.referenceTotal : 0,
    )), 0);
    return {
      width: scale > 0 ? minWidth(share, (share / scale) * 100) : 0,
      reference: null,
      marker: scale > 0 && referenceShare > 0 ? (referenceShare / scale) * 100 : null,
    };
  }
  const scale = stats.referenceMax;
  return {
    width: scale > 0 ? minWidth(row.count, (row.count / scale) * 100) : 0,
    reference: scale > 0 ? minWidth(row.referenceCount, (row.referenceCount / scale) * 100) : 0,
    marker: null,
  };
}

/**
 * Barras al 100 %: dimensiones de un solo valor por comunidad y pocas categorías, donde lo que
 * interesa es el reparto. El orden es **fijo** y el color sigue al valor, no a su puesto: con un
 * filtro que cambia los tamaños, "online" sigue siendo del mismo color.
 */
export const SEGMENT_ORDERS = {
  eventFormat: ["in-person", "hybrid", "online", "unknown"],
  directContact: ["true", "false", STATS_NONE],
  status: ["active", "inactive", "merged", "unknown"],
  humanValidated: ["true", "false"],
  geographicScope: ["local", "provincial", "regional", "national", "international", "unknown"],
};

/** Valores que son "no sabemos": se pintan en gris, nunca con un color de categoría. */
export const SEGMENT_NEUTRAL_VALUES = new Set(["unknown", STATS_NONE]);

/**
 * Segmentos de una barra al 100 % a partir de las filas de `buildChartStats`. `key` elige qué
 * recuento repartir: `count` (lo filtrado) o `referenceCount` (la base). `colorIndex` es la
 * posición del valor entre los que no son neutros, para que el color no dependa de qué
 * valores tengan comunidades en ese momento.
 */
export function buildSegments(rows = [], field, { key = "count" } = {}) {
  const order = SEGMENT_ORDERS[field] ?? [];
  const position = (value) => {
    const found = order.indexOf(String(value));
    return found === -1 ? order.length : found;
  };
  const colored = order.filter((value) => !SEGMENT_NEUTRAL_VALUES.has(value));
  const total = rows.reduce((sum, row) => sum + (row[key] ?? 0), 0);
  return [...rows]
    .sort((a, b) => position(a.value) - position(b.value) || String(a.value).localeCompare(String(b.value)))
    .map((row) => {
      const neutral = SEGMENT_NEUTRAL_VALUES.has(String(row.value));
      const colorIndex = neutral ? null : colored.indexOf(String(row.value));
      return {
        value: row.value,
        count: row[key] ?? 0,
        share: total > 0 ? (row[key] ?? 0) / total : 0,
        selected: Boolean(row.selected),
        neutral,
        colorIndex: colorIndex === -1 ? colored.length : colorIndex,
      };
    });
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
export function buildStatsSummary(communities = [], { provinceDomain = PROVINCE_LABEL_IDS, provincesTotal = provinceDomain.length } = {}) {
  const total = communities.length;
  const provinces = new Set();
  // Sólo las del dominio: con Cataluña filtrada, una comunidad con otra sede en Madrid no puede
  // hacer que salgan "8 de 4".
  const domain = new Set(provinceDomain);
  let withAgenda = 0;
  let withContact = 0;
  for (const community of communities) {
    for (const province of community.provinces ?? []) if (domain.has(province)) provinces.add(province);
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

const TERRITORY_FIELDS = ["regions", "provinces"];

/** Los filtros sin los de territorio: "en toda España", con lo demás igual. */
function withoutTerritory(filters) {
  return TERRITORY_FIELDS.reduce((next, field) => withoutFilter(next, field), filters);
}

/**
 * Huecos de temática en una zona: temáticas que, por el tamaño de la zona y lo que pesan en
 * toda España (con los demás filtros), tocaría ver al menos una vez y se ven menos.
 *
 * - **Esperadas** = comunidades de esa temática en España × (comunidades de la zona / de España).
 *   Sólo entran las que esperarían **al menos una**: en una zona con tres comunidades, todo
 *   sería un hueco y la lista no diría nada.
 * - Se cuentan las comunidades **dedicadas**, no las generalistas: una generalista acepta
 *   cualquier tema, pero quien busca "Kubernetes en Soria" no la encuentra como tal. Las
 *   generalistas de la zona se dicen aparte, y el listado al pulsar sí las incluye (es lo que
 *   hace el filtro).
 * - Sin zona filtrada no hay huecos que calcular (`needsZone`).
 */
export function buildTopicGaps({ data, index, filters = {}, minExpected = 1, limit = 15 }) {
  if (!TERRITORY_FIELDS.some((field) => filters[field]?.length)) return { needsZone: true, rows: [] };
  const withoutTags = withoutFilter(filters, "tags");
  const zone = searchFaceted(data, index, withoutTags);
  const nation = searchFaceted(data, index, withoutTerritory(withoutTags));
  const countTags = (list) => {
    const counts = new Map();
    for (const community of list) {
      if (community.matchesAllTags) continue;
      for (const tag of new Set(community.tags ?? [])) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    return counts;
  };
  const zoneCounts = countTags(zone);
  const nationCounts = countTags(nation);
  const ratio = nation.length > 0 ? zone.length / nation.length : 0;

  const rows = [];
  for (const [tag, national] of nationCounts) {
    const expected = national * ratio;
    const count = zoneCounts.get(tag) ?? 0;
    const selected = isValueSelected(filters, "tags", tag);
    if ((expected >= minExpected && count < expected) || selected) {
      rows.push({ value: tag, count, expected, national, selected });
    }
  }
  rows.sort((a, b) => (b.expected - b.count) - (a.expected - a.count) || b.national - a.national || a.value.localeCompare(b.value));
  const visible = rows.filter((row, position) => position < limit || row.selected);
  return {
    needsZone: false,
    rows: visible,
    total: rows.length,
    zoneTotal: zone.length,
    nationalTotal: nation.length,
    generalists: zone.filter((community) => community.matchesAllTags).length,
    // Con temáticas declaradas (dedicadas): es la muestra sobre la que se buscan huecos.
    zoneTagged: zone.filter((community) => !community.matchesAllTags && community.tags?.length).length,
    max: Math.max(0, ...visible.map((row) => Math.max(row.expected, row.count))),
  };
}

/**
 * Campos que se miden en "Mantengo datos". `missing` es el filtro que lista lo que falta, si
 * existe: pulsar la fila deja exactamente esas comunidades, que es la lista de trabajo.
 * Las comprobaciones de descripción, temáticas, público, ámbito y feed son las de
 * `dataCoverage.js` (las mismas que publica `llms.txt`).
 */
export const STATS_COVERAGE_FIELDS = [
  { id: "reviewed", has: (c) => Boolean(c.humanValidated), missing: { field: "humanValidated", value: "false" } },
  { id: "description", has: COVERAGE_CHECKS.description },
  { id: "englishDescription", has: COVERAGE_CHECKS.englishDescription },
  { id: "tags", has: COVERAGE_CHECKS.tags },
  { id: "audience", has: COVERAGE_CHECKS.audience },
  { id: "scope", has: COVERAGE_CHECKS.scope, missing: { field: "geographicScope", value: "unknown" } },
  {
    id: "location",
    has: (c) => (c.provinces ?? []).some((province) => province !== STATS_NONE),
    missing: { field: "provinces", value: STATS_NONE },
  },
  { id: "contact", has: (c) => c.directContact === true, missing: { field: "directContact", value: "false" } },
  {
    id: "eventPlatforms",
    has: (c) => !(c.eventPlatforms ?? [STATS_NONE]).includes(STATS_NONE),
    missing: { field: "eventPlatforms", value: STATS_NONE },
  },
  { id: "ote", has: (c) => !(c.oteHosting ?? [STATS_NONE]).includes(STATS_NONE), missing: { field: "oteHosting", value: STATS_NONE } },
  { id: "logo", has: (c) => Boolean(c.thumbnailUrl) },
];

/**
 * Cobertura por campo sobre lo que se está mirando. Cada fila con filtro se cuenta sin su
 * propio filtro (mismo cruce que las gráficas): con "sin ámbito" pulsado, la fila de ámbito
 * no se queda en un 0 % que no dice nada.
 */
export function buildCoverageRows({ data, index, filters = {} }) {
  const current = searchFaceted(data, index, filters);
  // Con una zona filtrada, "sin provincia" no se puede cruzar: quitar el filtro de provincia
  // para contarla sacaría la cifra de toda España, y sumarle `none` ampliaría la zona.
  const zoneSelected = TERRITORY_FIELDS.some((field) => (filters[field] ?? []).some((value) => value !== STATS_NONE));
  return STATS_COVERAGE_FIELDS.map((entry) => {
    const crossable = entry.missing && !(zoneSelected && TERRITORY_FIELDS.includes(entry.missing.field));
    const base = crossable ? searchFaceted(data, index, withoutFilter(filters, entry.missing.field)) : current;
    const filled = base.filter(entry.has).length;
    return {
      id: entry.id,
      total: base.length,
      filled,
      missingCount: base.length - filled,
      missing: crossable ? entry.missing : null,
      selected: crossable ? isValueSelected(filters, entry.missing.field, entry.missing.value) : false,
    };
  });
}

/**
 * Un campo por comunidad autónoma: cuántas lo tienen de cuántas. Ordenado por lo que **falta**,
 * no por el porcentaje: a quien reparte el trabajo le importa dónde hay más por hacer. Las que
 * no tienen sede van en "sin comunidad autónoma", al final.
 */
export function buildCoverageByZone({ data, index, filters = {}, coverageId = "reviewed" }) {
  const entry = STATS_COVERAGE_FIELDS.find((field) => field.id === coverageId) ?? STATS_COVERAGE_FIELDS[0];
  const base = searchFaceted(data, index, withoutFilter(filters, "regions"));
  const rows = [...SPAIN_REGIONS.map((region) => region.id), STATS_NONE].map((value) => {
    const list = base.filter((community) => (community.regions ?? [STATS_NONE]).includes(value));
    const filled = list.filter(entry.has).length;
    return { value, total: list.length, filled, missingCount: list.length - filled, selected: isValueSelected(filters, "regions", value) };
  }).filter((row) => row.total > 0 || row.selected);
  sortStatRows(rows, "missingCount");
  return { coverageId: entry.id, rows };
}

/**
 * Lo mismo por provincia, para el mapa de Mantengo: cuántas hay, cuántas lo tienen y cuántas
 * faltan. Se cuenta sin el filtro de provincia (como el resto del territorio) y sobre las
 * provincias de la zona (`domainFor`). Una comunidad con sedes en dos provincias cuenta en las
 * dos: a cada responsable le toca. `none` dice cuántas no tienen provincia (no salen en el mapa).
 */
export function buildCoverageByProvince({ data, index, filters = {}, coverageId = "reviewed" }) {
  const entry = STATS_COVERAGE_FIELDS.find((field) => field.id === coverageId) ?? STATS_COVERAGE_FIELDS[0];
  const base = searchFaceted(data, index, withoutFilter(filters, "provinces"));
  const byProvince = new Map(domainFor("provinces", filters).map((value) => [value, { value, total: 0, filled: 0 }]));
  const none = { total: 0, filled: 0 };
  for (const community of base) {
    const has = entry.has(community);
    const provinces = (community.provinces ?? []).filter((value) => value !== STATS_NONE);
    if (provinces.length === 0) {
      none.total += 1;
      if (has) none.filled += 1;
    }
    for (const value of provinces) {
      const row = byProvince.get(value);
      if (!row) continue;
      row.total += 1;
      if (has) row.filled += 1;
    }
  }
  const rows = [...byProvince.values()].map((row) => ({
    ...row,
    missingCount: row.total - row.filled,
    share: row.total > 0 ? row.filled / row.total : null,
    selected: isValueSelected(filters, "provinces", row.value),
  }));
  return { coverageId: entry.id, rows, none: { ...none, missingCount: none.total - none.filled } };
}

/**
 * ¿Da la muestra para leer la gráfica? Dos problemas distintos, con el mismo aviso:
 *
 * - **Pocas**: con menos de 10 comunidades con dato, una sola mueve el reparto más de un 10 %:
 *   la gráfica se pliega y hay que pedirla (`insufficient`). Por debajo de 30, se avisa (`low`).
 * - **Poco declarado**: si menos de la mitad lo ha rellenado, el reparto es el de quien lo
 *   rellenó, no el del directorio (`low` con `reason: "coverage"`). Es justo lo que enseña el
 *   potencial del dato y a la vez crea una expectativa falsa, así que se dice las dos cosas.
 *
 * "Con dato" descuenta los vacíos (`missing`) y los valores que significan "no sabemos"
 * (`SAMPLE_UNKNOWN_VALUES`). `none` en los derivados **no** es desconocido: "sin plataforma de
 * eventos" es una respuesta.
 */
export const SAMPLE_THRESHOLDS = { insufficient: 10, low: 30, coverage: 0.5 };

export const SAMPLE_UNKNOWN_VALUES = {
  geographicScope: ["unknown"],
  eventFormat: ["unknown"],
  status: ["unknown"],
};

export function assessSample({ known, total }, thresholds = SAMPLE_THRESHOLDS) {
  const coverage = total > 0 ? known / total : 0;
  let level = "ok";
  let reason = null;
  if (known < thresholds.insufficient) [level, reason] = ["insufficient", "count"];
  else if (coverage < thresholds.coverage) [level, reason] = ["low", "coverage"];
  else if (known < thresholds.low) [level, reason] = ["low", "count"];
  return { level, reason, known, total, coverage };
}

/** `assessSample` para una gráfica de `buildChartStats`. */
export function assessChartSample(stats, field) {
  const unknownValues = new Set(SAMPLE_UNKNOWN_VALUES[field] ?? []);
  const unknown = (stats.rows ?? []).filter((row) => unknownValues.has(String(row.value))).reduce((sum, row) => sum + row.count, 0);
  const total = stats.total ?? 0;
  return assessSample({ known: Math.max(0, total - (stats.missing ?? 0) - unknown), total });
}
