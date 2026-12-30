/**
 * Comparar grupos («partir por»): una dimensión y de 2 a 4 valores; cada grupo son los filtros
 * actuales más uno de esos valores. Málaga frente a Sevilla, meetups frente a conferencias,
 * ciberseguridad frente a maker frente a cloud.
 *
 * Lógica pura, con entrada y salida en JSON (filtros, ids, recuentos): la usan el panel y los
 * tests, y es lo que algún día se registraría como herramientas para agentes (issue #462).
 *
 * - **Partir por una dimensión**, no grupos libres: «Málaga-meetups frente a
 *   Sevilla-conferencias» complica el selector y casi nadie lo necesita.
 * - **Siempre en porcentaje**: 70 frente a 2 no se compara.
 * - **Las generalistas no entran** al partir por temática, familia o público: el filtro las
 *   incluye en cualquier valor, así que las mismas estarían en todos los grupos y los harían
 *   parecerse. Se dice cuántas se han dejado fuera.
 * - **Los grupos se pueden solapar** (una comunidad de seguridad y de startups): se dice cuántas
 *   están en más de uno.
 */

import { searchFaceted } from "../data/searchFaceted.js";
import { countDimension, STATS_DIMENSIONS, STATS_NONE } from "./directoryStats.js";
import { assessSample, referenceFilters, SAMPLE_UNKNOWN_VALUES, withoutFilter } from "./statsView.js";

export const STATS_SPLIT_PARAM = "split";
export const MAX_SPLIT_GROUPS = 4;
export const MIN_SPLIT_GROUPS = 2;

/** Por qué se puede partir, en el orden del selector. */
export const SPLIT_FIELDS = [
  "provinces", "regions", "communityType", "tagFamilies", "tags", "eventFormat",
  "targetAudience", "geographicScope", "langs",
];

/** Al partir por estos, las generalistas se quedan fuera (estarían en todos los grupos). */
const GENERALIST_KEY = { tags: "matchesAllTags", tagFamilies: "matchesAllTags", targetAudience: "matchesAllAudience" };

/** Dimensiones que dicen lo mismo que otra: partir por provincia vacía de sentido las comunidades autónomas. */
const LINKED_FIELDS = { provinces: ["regions"], regions: ["provinces"], tags: ["tagFamilies"], tagFamilies: ["tags"] };

/**
 * Colores y formas de los grupos: azul, naranja, turquesa y violeta (validados con el script de
 * paleta, todos contra todos). El cuarto sólo es legal con codificación secundaria, por eso cada
 * grupo lleva además su forma: en una fila de puntos todos se ven a la vez.
 */
export const GROUP_STYLES = [
  { color: "#257de0", shape: "circle" },
  { color: "#f47230", shape: "square" },
  { color: "#00b894", shape: "triangle" },
  { color: "#7d3ac1", shape: "diamond" },
];

/** `?split=pr:malaga,sevilla` → `{ field, values }`; `null` si no hay o no vale. */
export function parseStatsSplit(search = "", { shortKeys = {} } = {}) {
  const raw = new URLSearchParams(search).get(STATS_SPLIT_PARAM);
  if (!raw) return null;
  const [key, list = ""] = raw.split(":");
  const field = Object.entries(shortKeys).find(([, short]) => short === key)?.[0] ?? key;
  if (!SPLIT_FIELDS.includes(field)) return null;
  const values = [...new Set(list.split(",").map((value) => value.trim()).filter(Boolean))].slice(0, MAX_SPLIT_GROUPS);
  return values.length ? { field, values } : null;
}

export function formatStatsSplit(split, { shortKeys = {} } = {}) {
  if (!split?.values?.length) return null;
  return `${shortKeys[split.field] ?? split.field}:${split.values.join(",")}`;
}

/** Añade o quita un valor del grupo; nunca más de `MAX_SPLIT_GROUPS`. */
export function toggleSplitValue(split, field, value) {
  const current = split?.field === field ? split.values : [];
  const values = current.includes(value)
    ? current.filter((entry) => entry !== value)
    : [...current, value].slice(0, MAX_SPLIT_GROUPS);
  return values.length ? { field, values } : null;
}

/** ¿Hay comparación de verdad? Con un solo valor no hay con qué comparar. */
export function isComparing(split) {
  return Boolean(split && split.values.length >= MIN_SPLIT_GROUPS);
}

/** Los filtros de un grupo: los actuales, con la dimensión de partir sustituida por su valor. */
export function groupFilters(filters = {}, field, value) {
  return { ...withoutFilter(filters, field), [field]: [value] };
}

function withoutGeneralists(communities, field) {
  const key = GENERALIST_KEY[field];
  return key ? communities.filter((community) => !community[key]) : communities;
}

/**
 * Los grupos: `{ value, filters, ids, total, sample }`, más cuántas comunidades están en más de
 * uno (`overlap`) y cuántas generalistas se han dejado fuera (`generalistsExcluded`).
 */
export function buildGroups({ data, index, filters = {}, split }) {
  if (!split) return { groups: [], overlap: 0, generalistsExcluded: 0, referenceTotal: 0 };
  const seen = new Map();
  let generalistsExcluded = 0;
  const groups = split.values.map((value) => {
    const group = groupFilters(filters, split.field, value);
    const all = searchFaceted(data, index, group);
    const list = withoutGeneralists(all, split.field);
    generalistsExcluded = Math.max(generalistsExcluded, all.length - list.length);
    for (const community of list) seen.set(community.id, (seen.get(community.id) ?? 0) + 1);
    return { value, filters: group, ids: list.map((community) => community.id), total: list.length, sample: assessSample({ known: list.length, total: list.length }) };
  });
  const overlap = [...seen.values()].filter((count) => count > 1).length;
  // Sobre qué se calcula la raya gris de cada fila: la base (estado, favoritas), sin el resto.
  const referenceTotal = searchFaceted(data, index, referenceFilters(filters)).length;
  return { groups, overlap, generalistsExcluded, referenceTotal };
}

/** ¿Tiene sentido esta gráfica partiendo por `split.field`? La de la propia dimensión, no. */
export function isCompareChartVisible(field, split) {
  if (!split) return true;
  return field !== split.field && !(LINKED_FIELDS[split.field] ?? []).includes(field);
}

const normalize = (value) => String(value).trim().toLowerCase();
const shareOf = (count, total) => (total > 0 ? count / total : 0);

/**
 * Una gráfica comparada. Cada grupo se cuenta con sus filtros **menos el de la propia gráfica**
 * (el mismo cruce que el resto del panel), y además el **total** (sólo la base) como referencia.
 *
 * Devuelve `{ field, groups: [{ value, total, missing }], rows, referenceTotal }`; cada fila
 * `{ value, counts, shares, referenceCount, referenceShare, spread, selected }`. Orden: por el
 * total (estable entre grupos), "sin dato" al final.
 */
export function buildCompareChart({ data, index, filters = {}, split, field, groups: groupList }) {
  const dimension = STATS_DIMENSIONS.find((entry) => entry.field === field) ?? { field };
  const groups = groupList ?? buildGroups({ data, index, filters, split }).groups;
  const perGroup = groups.map((group) => {
    const base = withoutGeneralists(searchFaceted(data, index, withoutFilter(group.filters, field)), split.field);
    return countDimension(base, dimension);
  });
  const reference = countDimension(searchFaceted(data, index, withoutFilter(referenceFilters(filters), field)), dimension);
  const referenceCounts = new Map(reference.buckets.map((bucket) => [normalize(bucket.value), bucket.count]));

  const values = new Map();
  for (const stats of [reference, ...perGroup]) {
    for (const bucket of stats.buckets) if (!values.has(normalize(bucket.value))) values.set(normalize(bucket.value), bucket.value);
  }
  const selected = new Set((filters[field] ?? []).map(normalize));
  const rows = [...values.entries()].map(([key, value]) => {
    const counts = perGroup.map((stats) => stats.buckets.find((bucket) => normalize(bucket.value) === key)?.count ?? 0);
    const shares = counts.map((count, position) => shareOf(count, perGroup[position].total));
    const referenceCount = referenceCounts.get(key) ?? 0;
    return {
      value,
      counts,
      shares,
      referenceCount,
      referenceShare: shareOf(referenceCount, reference.total),
      spread: Math.max(...shares) - Math.min(...shares),
      selected: selected.has(key),
    };
  });
  rows.sort((a, b) => {
    const aNone = a.value === STATS_NONE;
    const bNone = b.value === STATS_NONE;
    if (aNone !== bNone) return aNone ? 1 : -1;
    return b.referenceCount - a.referenceCount || String(a.value).localeCompare(String(b.value));
  });

  return {
    field,
    groups: groups.map((group, position) => ({
      value: group.value,
      total: perGroup[position].total,
      missing: perGroup[position].missing,
      sample: assessSample({ known: perGroup[position].total - perGroup[position].missing, total: perGroup[position].total }),
    })),
    rows,
    referenceTotal: reference.total,
  };
}

/** Diferencia mínima entre grupos para decirla: 10 puntos y al menos 3 comunidades en el mayor. */
export const SPREAD_THRESHOLDS = { points: 0.1, minCount: 3 };

/**
 * La conclusión de una gráfica comparada: la fila donde más se separan los grupos («Online: 40 %
 * en cloud, 5 % en maker»). Sólo entre grupos con muestra suficiente; si ninguno la tiene, o no
 * hay diferencia que merezca decirse, `null`.
 */
export function describeCompareInsight(chart, { labelFor = (_, value) => value, groupLabel = (value) => value, locale = "es", thresholds = SPREAD_THRESHOLDS } = {}) {
  if (!chart?.rows?.length) return null;
  const usable = chart.groups.map((group) => group.sample.level !== "insufficient");
  if (usable.filter(Boolean).length < 2) return null;
  const pct = (value) => new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(value);
  // "Desconocido: 95 % en Sevilla" sería una conclusión sobre lo que no sabemos.
  const unknown = new Set((SAMPLE_UNKNOWN_VALUES[chart.field] ?? []).map(String));
  let best = null;
  for (const row of chart.rows) {
    if (row.value === STATS_NONE || unknown.has(String(row.value))) continue;
    const candidates = row.shares.map((share, position) => ({ share, position, count: row.counts[position] })).filter((entry) => usable[entry.position]);
    const high = candidates.reduce((a, b) => (b.share > a.share ? b : a));
    const low = candidates.reduce((a, b) => (b.share < a.share ? b : a));
    const spread = high.share - low.share;
    if (spread < thresholds.points || high.count < thresholds.minCount) continue;
    if (!best || spread > best.spread) best = { row, high, low, spread };
  }
  if (!best) return null;
  const group = (entry) => groupLabel(chart.groups[entry.position].value);
  return {
    key: "spread",
    values: {
      label: labelFor(chart.field, best.row.value),
      high: pct(best.high.share),
      highGroup: group(best.high),
      low: pct(best.low.share),
      lowGroup: group(best.low),
    },
    highlight: [best.row.value],
  };
}

/**
 * Mapas pequeños al comparar (`StatsCompareMaps`): por grupo, el porcentaje del grupo en cada
 * provincia en **tantos por mil** enteros (el campo del mapa es entero), y el máximo **común** a
 * todos los grupos, para que el mismo círculo signifique lo mismo en todos los mapas. Sin "sin
 * dato": no tiene sitio en el mapa.
 */
export function compareMapCounts(chart) {
  const perGroup = (chart?.groups ?? []).map(() => new Map());
  let sizeMax = 0;
  for (const row of chart?.rows ?? []) {
    if (row.value === STATS_NONE) continue;
    row.shares.forEach((share, position) => {
      const permille = Math.round(share * 1000);
      if (permille <= 0) return;
      perGroup[position].set(row.value, permille);
      sizeMax = Math.max(sizeMax, permille);
    });
  }
  return { perGroup, sizeMax };
}

const AXIS_STEPS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5];

/**
 * Eje de una gráfica comparada: sin números, la posición de un punto sólo se podía comparar a
 * ojo, y el borde derecho (el mayor porcentaje de la gráfica) cambiaba de una a otra sin
 * decirlo. El paso es el menor «redondo» que deja como mucho `maxTicks` tramos, y la escala
 * acaba en una marca: lo que se ve en el borde está escrito.
 */
export function compareAxis(maxShare, { maxTicks = 5, minScale = 0.05 } = {}) {
  const top = Math.min(1, Math.max(minScale, maxShare || 0));
  const step = AXIS_STEPS.find((candidate) => Math.ceil(top / candidate - 1e-9) <= maxTicks) ?? 0.5;
  const count = Math.ceil(top / step - 1e-9);
  const ticks = Array.from({ length: count + 1 }, (_, n) => Math.round(n * step * 1000) / 1000).filter((tick) => tick <= 1);
  return { scale: ticks.at(-1), ticks };
}
