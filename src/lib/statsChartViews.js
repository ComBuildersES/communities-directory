/**
 * «Ver como»: cada gráfica del panel ofrece **sólo las formas válidas para su tipo de dato**,
 * no un catálogo libre. Cambiar barras por tartas por variar empeora la lectura; lo que se
 * ofrece aquí añade algo que la forma por defecto no da:
 *
 * - **Cuadrícula de 100** (waffle) en las barras al 100 % de un valor por comunidad: «17 de
 *   cada 100» se cuenta sin saber leer porcentajes. No en el ámbito: es ordinal (local →
 *   internacional) y la barra ya lo enseña en orden.
 * - **Piruleta** en las barras: se lee igual, pesa menos en listas largas.
 *
 * Nunca tarta, treemap ni cuadrícula en campos **multivalor** (temáticas, público, canales…):
 * ahí las partes suman más del 100 % y esas formas afirman que son partes de un todo.
 *
 * Funciones puras con entrada y salida en JSON, como el resto del motor del panel.
 */

export const STATS_VIEW_PARAM = "as";

/** Dimensiones de barra al 100 % con orden natural: ni cuadrícula ni nada que lo desordene. */
export const ORDINAL_SEGMENT_FIELDS = new Set(["geographicScope"]);

export const CHART_VIEWS = {
  bars: ["bars", "lollipop"],
  segments: ["segments", "waffle"],
};

/** Formas posibles de una gráfica; la primera es la de siempre. `[]` = no hay qué elegir. */
export function chartViewsFor(field, kind = null) {
  if (kind === "segments") return ORDINAL_SEGMENT_FIELDS.has(field) ? [] : CHART_VIEWS.segments;
  return CHART_VIEWS.bars;
}

/** La forma con la que se pinta: la elegida si es válida para esa gráfica; si no, la de siempre. */
export function resolveChartView(views = {}, field, kind = null) {
  const options = chartViewsFor(field, kind);
  if (!options.length) return null;
  return options.includes(views[field]) ? views[field] : options[0];
}

/** Todas las formas que no son la de siempre: lo único que vale la pena guardar en la URL. */
const NON_DEFAULT_VIEWS = new Set(Object.values(CHART_VIEWS).flatMap((options) => options.slice(1)));

/**
 * `?as=status:waffle,tags:lollipop`. Se guarda **por campo**, no por gráfica: la misma
 * gráfica en otra pestaña se ve igual. Con las claves cortas de los filtros (`pr`, `tf`…), como
 * `?split=`. Lo desconocido se descarta: un enlace viejo no puede romper el panel.
 */
export function parseChartViews(search = "", { shortKeys = {} } = {}) {
  const raw = new URLSearchParams(search).get(STATS_VIEW_PARAM);
  if (!raw) return {};
  const byShort = Object.fromEntries(Object.entries(shortKeys).map(([field, short]) => [short, field]));
  const views = {};
  for (const entry of raw.split(",")) {
    const [key, view] = entry.split(":").map((part) => part?.trim());
    if (!key || !NON_DEFAULT_VIEWS.has(view)) continue;
    views[byShort[key] ?? key] = view;
  }
  return views;
}

export function formatChartViews(views = {}, { shortKeys = {} } = {}) {
  return Object.entries(views)
    .filter(([, view]) => NON_DEFAULT_VIEWS.has(view))
    .map(([field, view]) => `${shortKeys[field] ?? field}:${view}`)
    .sort()
    .join(",");
}

/** Cambia la forma de una gráfica; volver a la de siempre la quita de la URL. */
export function setChartView(views = {}, field, view, kind = null) {
  const options = chartViewsFor(field, kind);
  const next = { ...views };
  if (!options.includes(view) || view === options[0]) delete next[field];
  else next[field] = view;
  return next;
}

/**
 * Celdas de una cuadrícula de 100 por segmento, por **mayor resto**: la suma es siempre 100.
 * Un segmento con alguna comunidad tiene al menos una celda, aunque no llegue al 1 %: si no,
 * desaparecería de la figura y la leyenda diría «<1 %» de algo que no se ve. Esa celda se le
 * quita al segmento más grande, que es el que menos lo nota.
 */
export function buildWaffleCells(segments = [], { cells = 100 } = {}) {
  const present = segments.filter((segment) => segment.count > 0);
  const total = present.reduce((sum, segment) => sum + segment.count, 0);
  if (!total) return [];
  const exact = present.map((segment) => (segment.count / total) * cells);
  const counts = exact.map(Math.floor);
  let left = cells - counts.reduce((sum, n) => sum + n, 0);
  const byRemainder = exact.map((value, index) => ({ index, rest: value - Math.floor(value) }))
    .sort((a, b) => b.rest - a.rest || a.index - b.index);
  for (const { index } of byRemainder) {
    if (left <= 0) break;
    counts[index] += 1;
    left -= 1;
  }
  for (let index = 0; index < counts.length; index += 1) {
    if (counts[index] > 0) continue;
    const largest = counts.indexOf(Math.max(...counts));
    counts[largest] -= 1;
    counts[index] = 1;
  }
  return present.map((segment, index) => ({ ...segment, cells: counts[index] }));
}
