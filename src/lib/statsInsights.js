/**
 * La conclusión de cada gráfica, dicha en una frase: "Madrid, Barcelona y Málaga reúnen el
 * 36 %" en vez de un título que sólo nombra el campo. Es lo único que mucha gente lee de una
 * imagen que circula sola, y en el panel dice dónde mirar.
 *
 * Lógica pura: devuelve una clave de `stats.insight.*`, sus valores y qué filas resaltar
 * (`highlight`), para que la frase y el color de las barras digan lo mismo. Si no hay nada que
 * se pueda afirmar con honestidad (muestra insuficiente, nada que contar), devuelve `null`: una
 * frase forzada es peor que ninguna.
 */

import { STATS_NONE } from "./directoryStats.js";
import { assessChartSample, formatStatValue, SAMPLE_UNKNOWN_VALUES } from "./statsView.js";

/**
 * Campos donde tiene sentido hablar de **concentración** ("reúnen la mitad"): el territorio y
 * los de un solo valor por comunidad. En temáticas o público, con las generalistas sumando en
 * todas las barras, "estas tres reúnen el 40 %" sería verdad y no diría nada.
 */
export const CONCENTRATION_FIELDS = new Set([
  "provinces", "regions", "communityType", "status", "eventFormat", "geographicScope",
  "humanValidated", "directContact", "oteHosting",
]);

/** Diferencia mínima con la base para decir que una barra destaca: 5 puntos y un 25 % relativo. */
export const COMPARE_THRESHOLDS = { points: 0.05, ratio: 1.25, minCount: 3 };

const share = (count, total) => (total > 0 ? count / total : 0);

function byCount(rows) {
  return rows
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count || String(a.value).localeCompare(String(b.value)));
}

/** La barra que más se aparta de la base (sólo con filtros además de la base). */
function strongestDifference(stats, thresholds) {
  let best = null;
  for (const row of stats.rows) {
    if (row.value === STATS_NONE || row.count < thresholds.minCount || !row.referenceCount) continue;
    const current = share(row.count, stats.total);
    const reference = share(row.referenceCount, stats.referenceTotal);
    const ratio = current / reference;
    const points = Math.abs(current - reference);
    if (points < thresholds.points || (ratio < thresholds.ratio && ratio > 1 / thresholds.ratio)) continue;
    if (!best || points > best.points) best = { row, current, reference, points };
  }
  return best;
}

/**
 * Orden de las reglas, de más a menos concreta:
 * 1. Un valor seleccionado: cuánto es eso de lo que se mira.
 * 2. Con filtros, la barra que más se aparta de la base ("el doble que sin los filtros").
 * 3. Concentración, en los campos donde significa algo (`CONCENTRATION_FIELDS`).
 * 4. Lo más frecuente (o el empate en cabeza).
 *
 * `labelFor(field, value)` y `locale` son los del panel; `thresholds` existe para los tests.
 */
export function describeChartInsight(stats, field, { labelFor = (_, value) => value, locale = "es", thresholds = COMPARE_THRESHOLDS } = {}) {
  if (!stats || !(stats.total > 0) || !stats.rows?.length) return null;
  // Con poco dato, el aviso de muestra es lo que hay que leer; una frase encima lo taparía (en
  // la imagen, el titular viaja y el aviso es letra pequeña).
  if (assessChartSample(stats, field).level !== "ok") return null;
  // Una sola barra no tiene conclusión: con Málaga filtrada, "Andalucía: 100 %" no dice nada.
  if (stats.rows.filter((row) => row.count > 0 && row.value !== STATS_NONE).length < 2) return null;
  // "Desconocido: más de la mitad" sería un titular sobre lo que no sabemos.
  const unknown = new Set((SAMPLE_UNKNOWN_VALUES[field] ?? []).map(String));
  const pct = (value) => formatStatValue(Math.round(value * 1000), 1000, { metric: "share", locale });
  const list = (values) => new Intl.ListFormat(locale, { type: "conjunction" }).format(values.map((value) => labelFor(field, value)));

  const selected = stats.rows.filter((row) => row.selected);
  if (selected.length === 1) {
    const [row] = selected;
    return {
      key: "selected",
      values: { label: labelFor(field, row.value), count: row.count, share: pct(share(row.count, stats.total)) },
      highlight: [row.value],
    };
  }
  if (selected.length > 1) return null;

  if (stats.hasReference) {
    const difference = strongestDifference(stats, thresholds);
    if (difference) {
      return {
        key: difference.current > difference.reference ? "above" : "below",
        values: { label: labelFor(field, difference.row.value), share: pct(difference.current), reference: pct(difference.reference), referenceTotal: stats.referenceTotal },
        highlight: [difference.row.value],
      };
    }
  }

  const ranked = byCount(stats.rows);
  // Se corta en el primer "desconocido": lo de antes sigue valiendo (`union` es acumulado).
  const cut = (stats.leading?.values ?? []).findIndex((value) => unknown.has(String(value)));
  const leadingValues = cut < 0 ? stats.leading?.values ?? [] : stats.leading.values.slice(0, cut);
  if (CONCENTRATION_FIELDS.has(field) && leadingValues.length) {
    const values = leadingValues;
    const union = stats.leading.union.slice(0, values.length);
    const shares = union.map((count) => share(count, stats.total));
    if (shares[0] > 0.5) {
      return { key: "majority", values: { label: list(values.slice(0, 1)), share: pct(shares[0]) }, highlight: values.slice(0, 1) };
    }
    const half = shares.findIndex((value, rank) => rank > 0 && value > 0.5);
    if (half > 0) {
      const named = values.slice(0, half + 1);
      return { key: "half", values: { labels: list(named), share: pct(shares[half]) }, highlight: named };
    }
    const last = shares.length - 1;
    if (last > 0 && shares[last] >= 0.25) {
      return { key: "top", values: { labels: list(values), share: pct(shares[last]) }, highlight: values };
    }
  }

  // "Lo más frecuente" nombra un valor, no una ausencia: "sin provincia" no es un sitio y "sin
  // plataforma de inscripción" no es una plataforma (encabezaba esa gráfica con un 54 %). La barra
  // sigue ahí y se puede filtrar; sólo no se titula con ella.
  const candidates = ranked.filter((row) => row.value !== STATS_NONE && !unknown.has(String(row.value)));
  if (!candidates.length) return null;
  const [first, second] = candidates;
  if (second && second.count === first.count) {
    return {
      key: "tie",
      values: { labels: list([first.value, second.value]), share: pct(share(first.count, stats.total)) },
      highlight: [first.value, second.value],
    };
  }
  return {
    key: "leader",
    values: { label: labelFor(field, first.value), share: pct(share(first.count, stats.total)) },
    highlight: [first.value],
  };
}

/**
 * El pico de una serie en el tiempo (meses del calendario, de la agenda): el mes con más, o los
 * dos empatados. Sin nada que contar, `null`.
 */
export function describePeak(rows = [], { countOf = (row) => row.count, labelOf = (row) => row.label, locale = "es" } = {}) {
  const max = Math.max(0, ...rows.map((entry) => countOf(entry)));
  if (max <= 0) return null;
  const top = rows.filter((row) => countOf(row) === max);
  if (top.length > 2) return null;
  const label = new Intl.ListFormat(locale, { type: "conjunction" }).format(top.map(labelOf));
  return { key: top.length === 2 ? "peakTie" : "peak", values: { label, count: max }, highlight: top };
}
