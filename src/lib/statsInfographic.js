/**
 * Infografía para redes del panel de estadísticas. Lógica pura: qué gráficas se pueden poner,
 * qué dice cada una y dónde va cada cosa. El componente pinta lo que sale de aquí en un `<svg>`
 * y lo pasa a PNG en el navegador; nada sale de él.
 *
 * Se dibuja aparte, no con una captura de la pantalla: tamaño fijo de publicación, sin depender
 * del CSS de la vista, y con los mismos números que las gráficas (`buildChartStats`), así que
 * cada cifra sigue cuadrando con el listado.
 *
 * La imagen circula sin la página al lado, así que lleva siempre: los filtros dichos en
 * palabras, "N de M en la base", la fecha, la fuente, la URL con esos filtros y las notas de
 * "sin dato" y de muestra pequeña de cada gráfica.
 */

import { STATS_NONE } from "./directoryStats.js";
import { FEEDS_SITE_URL } from "./spainRegions.js";
import {
  assessChartSample,
  buildSegments,
  DEFAULT_STATS_METRIC,
  DEFAULT_STATS_PANEL,
  formatStatValue,
  getStatsPanel,
  STATS_METRIC_PARAM,
  STATS_PANEL_PARAM,
  STATS_REFERENCE_KEYS,
} from "./statsView.js";
import { buildDirectoryStatePath, FILTER_KEY_SHORT } from "./communitySubmission.js";
import { compareAxis, formatStatsSplit, STATS_SPLIT_PARAM } from "./statsCompare.js";
import { describeChartInsight } from "./statsInsights.js";
import { layoutInfographicMap, qrPath } from "./infographicMap.js";
import { buildWaffleCells, resolveChartView } from "./statsChartViews.js";
import { mercatorAspect, STATS_MAP_EXTENT } from "./statsMapLayers.js";

/**
 * Tamaños de publicación. Se elige **dónde se comparte** (`INFOGRAPHIC_DESTINATIONS`) y eso
 * propone los tamaños: quien publica sabe a qué red va, no qué proporción usa cada una. Las
 * redes cambian sus recomendaciones a menudo: esto es un punto de partida, y "A medida" cubre
 * el resto. La letra y los márgenes salen de las medidas (`infographicScale`), no de una tabla
 * por formato, para que un tamaño a medida funcione igual que uno de la lista.
 */
export const INFOGRAPHIC_FORMATS = {
  portrait: { width: 1080, height: 1350 },
  square: { width: 1080, height: 1080 },
  landscape: { width: 1600, height: 900 },
  wide: { width: 1200, height: 628 },
  story: { width: 1080, height: 1920 },
  slide: { width: 1920, height: 1080 },
};
export const DEFAULT_INFOGRAPHIC_FORMAT = "square";

/** Destinos y sus tamaños; el primero es el recomendado. `custom`: ancho y alto a mano. */
export const INFOGRAPHIC_DESTINATIONS = [
  { id: "instagram", formats: ["portrait", "square", "story"] },
  { id: "linkedin", formats: ["portrait", "square", "wide"] },
  { id: "x", formats: ["landscape", "square"] },
  { id: "bluesky", formats: ["landscape", "square", "portrait"] },
  { id: "mastodon", formats: ["landscape", "square"] },
  { id: "facebook", formats: ["portrait", "square", "wide"] },
  { id: "messaging", formats: ["square", "portrait", "story"] },
  { id: "slides", formats: ["slide"] },
  { id: "custom", formats: [] },
];
export const DEFAULT_INFOGRAPHIC_DESTINATION = "instagram";
export const CUSTOM_SIZE_LIMITS = { min: 600, max: 4096 };

/** Medidas de un formato con nombre o de `{ width, height }` a mano, dentro de los límites. */
export function resolveInfographicSize(format) {
  const raw = typeof format === "string" || !format
    ? INFOGRAPHIC_FORMATS[format] ?? INFOGRAPHIC_FORMATS[DEFAULT_INFOGRAPHIC_FORMAT]
    : format;
  const clamp = (value) => Math.round(Math.min(CUSTOM_SIZE_LIMITS.max, Math.max(CUSTOM_SIZE_LIMITS.min, Number(value) || CUSTOM_SIZE_LIMITS.min)));
  return { width: clamp(raw.width), height: clamp(raw.height) };
}

/**
 * Escala de la letra respecto al vertical de 1080×1350: la raíz del área, para que un formato
 * con la mitad de alto no se quede con letra de la mitad. En los apaisados se reduce un poco más
 * (por la raíz cuarta de alto/ancho): el alto es lo que escasea, y con sólo el área un 1200×628
 * salía con letra de cartel y sin sitio para las gráficas. Dos columnas a partir de 1,2:1.
 */
export function infographicScale({ width, height }) {
  const area = Math.sqrt(width * height) / Math.sqrt(1080 * 1350);
  const flat = width > height ? (height / width) ** 0.25 : 1;
  return { scale: area * flat, columns: width / height >= 1.2 ? 2 : 1 };
}

/** Tamaño de cada bloque: un multiplicador de su letra y de su alto de fila. */
export const INFOGRAPHIC_BLOCK_SIZES = { small: 0.8, normal: 1, large: 1.3 };

/**
 * Reordena `order` para que los ids de `sequence` queden en ese orden, ocupando los mismos huecos
 * que ya ocupaban entre todos (los demás no se mueven). Arrastrar un bloque, o añadir uno al final
 * de los marcados (`[...marcados, nuevo]`), es eso.
 */
export function reorderAmong(order = [], sequence = []) {
  const members = new Set(sequence);
  const slots = order.map((id, position) => (members.has(id) ? position : -1)).filter((position) => position >= 0);
  if (slots.length !== sequence.length) return order;
  const next = [...order];
  slots.forEach((slot, rank) => { next[slot] = sequence[rank]; });
  return next;
}

export const INFOGRAPHIC_ROW_OPTIONS = [3, 5, 8];
export const DEFAULT_INFOGRAPHIC_ROWS = 5;
export const INFOGRAPHIC_FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

const COLORS = {
  text: "#1f2a37",
  muted: "#5b6a80",
  bar: "#3273dc",
  ghost: "#e3e9f2",
  none: "#7d8899",
  soft: "#a9c4f0",
  kicker: "#5b6a80",
  warning: "#7a4d00",
  rule: "#e3e9f2",
  accent: "#3273dc",
};

/** URL pública con los mismos filtros, panel y lectura. Va en la imagen para poder comprobarla. */
export function buildStatsShareUrl({ filters = {}, panel = DEFAULT_STATS_PANEL, metric = DEFAULT_STATS_METRIC, locale = "es", split = null } = {}) {
  const path = buildDirectoryStatePath({ filters, pathname: `/${locale}/`, sortOrder: null });
  const extra = ["view=stats"];
  if (panel !== DEFAULT_STATS_PANEL) extra.push(`${STATS_PANEL_PARAM}=${panel}`);
  if (metric !== DEFAULT_STATS_METRIC) extra.push(`${STATS_METRIC_PARAM}=${metric}`);
  // Una imagen de grupos comparados tiene que abrir esa comparación, no el panel sin partir.
  const splitValue = formatStatsSplit(split, { shortKeys: FILTER_KEY_SHORT });
  if (splitValue) extra.push(`${STATS_SPLIT_PARAM}=${splitValue}`);
  return `${FEEDS_SITE_URL}${path}${path.includes("?") ? "&" : "?"}${extra.join("&")}`;
}

const ZONE_KEYS = ["regions", "provinces"];
const IGNORED_KEYS = new Set(["tagMatch", "audienceMatch"]);

/**
 * Los filtros dichos en palabras, para la imagen: la zona va al título ("en Málaga"), lo demás
 * al subtítulo y la base (estado, favoritas) junto al total. Sin zona, título genérico.
 * `labelFor(key, value)` y `categoryOf(key)` los pone el componente (i18n).
 */
export function describeInfographicFilters(filters = {}, { labelFor, categoryOf, listJoin = (items) => items.join(", ") } = {}) {
  const words = (key) => listJoin((filters[key] ?? []).map((value) => labelFor(key, value)));
  const zoneKey = ZONE_KEYS.find((key) => filters[key]?.length);
  const zone = zoneKey ? words(zoneKey) : null;
  const others = Object.entries(filters)
    .filter(([key, values]) => values?.length && !IGNORED_KEYS.has(key) && key !== zoneKey && !STATS_REFERENCE_KEYS.includes(key))
    .map(([key]) => `${categoryOf(key)}: ${words(key)}`);
  const base = STATS_REFERENCE_KEYS
    .filter((key) => filters[key]?.length)
    .map((key) => (key === "id" ? categoryOf("id") : `${categoryOf(key)}: ${words(key)}`));
  return { zone, others: others.join(" · "), base: base.join(" · ") };
}

/** Gráficas del panel que se pueden poner en la imagen: barras y barras al 100 %. */
export function infographicChartOptions(panelId) {
  const seen = new Set();
  const options = [];
  for (const section of getStatsPanel(panelId).sections) {
    for (const chart of section.charts) {
      if (seen.has(chart.field)) continue;
      seen.add(chart.field);
      options.push({ field: chart.field, kind: chart.kind ?? "bars", section: section.id });
    }
  }
  return options;
}

/**
 * Las que van marcadas de entrada: las primeras con muestra suficiente. Una gráfica plegada por
 * muestra pequeña no se propone: en redes, esa expectativa falsa viaja sin el aviso al lado.
 * Tampoco la del propio filtro (con Málaga filtrada, "Provincias" se cuenta sin ese filtro y
 * enseña toda España: en el panel compara, en una imagen titulada "en Málaga" desorienta) ni
 * una de una sola barra (Andalucía: 33, que ya dice el total).
 */
export function defaultInfographicSelection(options = [], charts = {}, { max = 3, filters = {} } = {}) {
  return options
    .filter(({ field }) => {
      const stats = charts[field];
      if (!stats || stats.total === 0 || filters[field]?.length) return false;
      if (stats.rows.filter((row) => row.count > 0 && row.value !== STATS_NONE).length < 2) return false;
      return assessChartSample(stats, field).level !== "insufficient";
    })
    .slice(0, max)
    .map(({ field }) => field);
}

/**
 * Qué dice cada gráfica en la imagen. `rows`: las `rows` primeras por orden de la gráfica, más
 * "sin dato" si existe (esconderlo es esconder el hueco). Las notas (sin dato, generalistas,
 * muestra) se escriben siempre: aquí no hay aviso al lado que las diga.
 */
export function buildInfographicCharts({ fields = [], options = [], charts = {}, rows = DEFAULT_INFOGRAPHIC_ROWS, metric, locale, labelFor, titleFor, notesFor, colorOf, phrase = null, views = {} }) {
  // Un campo sin gráfica se salta: la elección del diálogo sobrevive al cambio de pestaña, y la
  // de Explorar pedía en Organizo gráficas que allí no existen (la vista entera caía).
  return fields.filter((field) => charts[field]).map((field) => {
    const stats = charts[field];
    const kind = options.find((option) => option.field === field)?.kind ?? "bars";
    // «Ver como»: la forma elegida para ese campo (la del panel o la del diálogo), si es válida.
    const view = resolveChartView(views, field, kind);
    const sample = assessChartSample(stats, field);
    const notes = notesFor({ field, stats, sample });
    const format = (count, total) => formatStatValue(count, total, { metric, locale });
    // La conclusión va de titular y el nombre del campo, encima y pequeño. Las barras que nombra
    // van en azul y las demás en azul claro: frase y color dicen lo mismo.
    const found = phrase ? describeChartInsight(stats, field, { labelFor, locale }) : null;
    const insight = found ? phrase(found) : null;
    const emphasis = found && kind !== "segments" ? new Set(found.highlight.map((value) => String(value).toLowerCase())) : null;

    if (kind === "segments") {
      const segments = buildSegments(stats.rows, field).filter((segment) => segment.count > 0);
      return {
        field,
        kind,
        view,
        title: titleFor(field),
        insight,
        segments: segments.map((segment) => ({
          label: labelFor(field, segment.value),
          value: format(segment.count, stats.total),
          count: segment.count,
          share: segment.share,
          color: colorOf(field, segment),
        })),
        notes,
      };
    }

    // En el panel, con filtros, las filas siguen el orden de la base (orden estable); aquí no hay
    // base al lado con la que comparar, así que las N primeras son las del valor filtrado.
    const sorted = stats.rows
      .filter((row) => row.count > 0 || row.selected)
      .map((row, position) => ({ row, position }))
      .sort((a, b) => b.row.count - a.row.count || a.position - b.position)
      .map(({ row }) => row);
    const top = sorted.filter((row) => row.value !== STATS_NONE).slice(0, rows);
    const none = sorted.find((row) => row.value === STATS_NONE);
    const shown = none ? [...top, none] : top;
    const max = Math.max(1, ...shown.map((row) => row.count));
    return {
      field,
      kind,
      view,
      title: titleFor(field),
      insight,
      rows: shown.map((row) => ({
        label: labelFor(field, row.value),
        value: format(row.count, stats.total),
        ratio: row.count / max,
        none: row.value === STATS_NONE,
        selected: Boolean(row.selected),
        soft: Boolean(emphasis) && row.value !== STATS_NONE && !row.selected && !emphasis.has(String(row.value).toLowerCase()),
      })),
      hidden: Math.max(0, sorted.filter((row) => row.value !== STATS_NONE).length - top.length),
      notes,
    };
  });
}

/**
 * Gráficas comparadas para la imagen (comparar grupos, `buildCompareChart`): por fila, un punto
 * por grupo sobre la misma escala, la raya del total y la línea del menor al mayor, como en el
 * panel. Las `rows` primeras por el orden del total y «sin dato» al final si existe. Siempre en
 * porcentaje sobre cada grupo. `groupStyles`: color y forma de cada grupo (`GROUP_STYLES`).
 */
export function buildInfographicCompareCharts({ fields = [], compareCharts = {}, rows = DEFAULT_INFOGRAPHIC_ROWS, locale = "es", labelFor, titleFor, groupStyles = [], phrase = null, missingNote = null }) {
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 });
  return fields.filter((field) => compareCharts[field]).map((field) => {
    const chart = compareCharts[field];
    const top = chart.rows.filter((row) => row.value !== STATS_NONE).slice(0, rows);
    const none = chart.rows.find((row) => row.value === STATS_NONE);
    const shown = none ? [...top, none] : top;
    const weak = chart.groups.map((group) => group.sample?.level === "insufficient");
    const notes = [];
    const missing = missingNote?.(chart);
    if (missing) notes.push({ text: missing });
    return {
      field,
      kind: "compare",
      title: titleFor(field),
      insight: phrase ? phrase(chart) : null,
      // Mismo eje que el panel: la escala acaba en una marca y las marcas se escriben.
      // Con la pista estrecha (cuatro grupos, dos columnas) caben menos marcas: se preparan los
      // ejes de 5 a 2 tramos y la maquetación usa el primero cuyas etiquetas no se pisan.
      ...(() => {
        const top = Math.max(0, ...shown.map((row) => Math.max(row.referenceShare, ...row.shares)));
        const axes = [5, 4, 3, 2].map((maxTicks) => {
          const { scale, ticks } = compareAxis(top, { maxTicks });
          return { scale, ticks, tickLabels: ticks.map((tick) => percent.format(tick)) };
        });
        return { ...axes[0], axes };
      })(),
      groups: chart.groups.map((group, position) => ({ ...groupStyles[position], hollow: weak[position] })),
      rows: shown.map((row) => ({
        label: labelFor(field, row.value),
        none: row.value === STATS_NONE,
        shares: row.shares,
        referenceShare: row.referenceShare,
        values: row.shares.map((share) => percent.format(share)),
        referenceValue: percent.format(row.referenceShare),
      })),
      notes,
    };
  });
}

/**
 * La matriz familia × comunidad autónoma (`buildTopicRegionMatrix`) como bloque de la imagen:
 * las `maxRows` familias y `maxColumns` zonas con más comunidades (lo filtrado entra siempre). En
 * la imagen no caben 14 columnas legibles, y las zonas pequeñas son justo las que no se comparan.
 * `colorOf(cls)` y `textColorOf(cls)` los pone el componente (paleta del panel).
 */
export function buildInfographicMatrixChart({ matrix, labelFor, title, phrase = null, legend = [], weakLabel = "", notes = [], colorOf, textColorOf, maxRows = 8, maxColumns = 8 }) {
  if (!matrix?.rows?.length) return null;
  const pick = (list, max) => {
    const chosen = list.filter((entry, position) => position < max || entry.selected);
    // Si lo filtrado ha entrado de más, fuera las últimas sin seleccionar hasta volver a `max`.
    while (chosen.length > max) {
      const drop = chosen.findLastIndex((entry) => !entry.selected);
      if (drop < 0) break;
      chosen.splice(drop, 1);
    }
    return chosen;
  };
  const columns = pick(matrix.columns, maxColumns);
  const rows = pick(matrix.rows, maxRows);
  // El titular sólo puede hablar de lo que se ve: con la matriz entera nombraba familias que no
  // entran en las 8 de la imagen.
  const shown = new Set(columns.map((column) => column.value));
  const best = describeMatrixInsight({ rows: rows.map((row) => ({ ...row, cells: row.cells.filter((cell) => shown.has(cell.region)) })) });
  const insight = best && phrase ? phrase(best) : null;
  return {
    field: "matrix",
    kind: "matrix",
    title,
    insight,
    columns: columns.map((column) => ({ label: labelFor("regions", column.value), total: column.total, selected: column.selected })),
    rows: rows.map((row) => ({
      label: labelFor("tagFamilies", row.value),
      selected: row.selected,
      cells: columns.map((column) => {
        const cell = row.cells.find((entry) => entry.region === column.value);
        return {
          text: cell.count > 0 || cell.comparable ? String(cell.count) : "",
          weak: !cell.comparable,
          color: cell.comparable ? colorOf(cell.cls) : null,
          textColor: cell.comparable ? textColorOf(cell.cls) : COLORS.muted,
          selected: row.selected && column.selected,
        };
      }),
    })),
    legend: [...legend.map((entry) => ({ ...entry })), { label: weakLabel, weak: true }],
    hiddenRows: matrix.rows.length - rows.length,
    hiddenColumns: matrix.columns.length - columns.length,
    notes,
  };
}

/**
 * La celda que más se aparta por encima, para el titular: «Galicia destaca en CMS: ×2,1». Sólo
 * entre las comparables con al menos `minCount` comunidades (una sola no es un rasgo de la zona).
 */
export function describeMatrixInsight(matrix, { minCount = 3, minRatio = 1.5 } = {}) {
  let best = null;
  for (const row of matrix?.rows ?? []) {
    for (const cell of row.cells) {
      if (!cell.comparable || cell.count < minCount || !(cell.ratio >= minRatio)) continue;
      if (!best || cell.ratio > best.ratio) best = { family: row.value, region: cell.region, ratio: cell.ratio, count: cell.count };
    }
  }
  return best;
}

/** Marca de un grupo (color y forma) como elementos de la imagen, centrada en `x, y`. */
export function groupMarkerElements({ x, y, size, color, shape = "circle", hollow = false }) {
  const half = size / 2;
  const paint = hollow ? { color: "#ffffff", stroke: color, strokeWidth: Math.max(1.5, size * 0.16) } : { color, stroke: "#ffffff", strokeWidth: Math.max(1, size * 0.1) };
  if (shape === "square") return [{ type: "rect", x: x - half * 0.85, y: y - half * 0.85, width: half * 1.7, height: half * 1.7, radius: 0, ...paint }];
  if (shape === "triangle") return [{ type: "path", d: `M${round1(x)} ${round1(y - half)}L${round1(x + half)} ${round1(y + half * 0.8)}L${round1(x - half)} ${round1(y + half * 0.8)}Z`, ...paint }];
  if (shape === "diamond") return [{ type: "path", d: `M${round1(x)} ${round1(y - half)}L${round1(x + half)} ${round1(y)}L${round1(x)} ${round1(y + half)}L${round1(x - half)} ${round1(y)}Z`, ...paint }];
  return [{ type: "circle", x, y, r: half, ...paint }];
}

/** Ancho aproximado si no hay con qué medir (tests, servidor). */
export function approximateMeasure(text, size) {
  return String(text).length * size * 0.54;
}

/**
 * Parte un texto en líneas de como mucho `maxWidth`. Con `maxLines`, la última acaba en "…".
 * Una palabra más larga que la línea se corta (las URL no tienen espacios).
 */
export function wrapText(text, maxWidth, { size, weight = 400, measure = approximateMeasure, maxLines = Infinity } = {}) {
  const fits = (value) => measure(value, size, weight) <= maxWidth;
  const lines = [];
  let current = "";
  const pushWord = (word) => {
    let rest = word;
    while (!fits(rest) && rest.length > 1) {
      let cut = rest.length - 1;
      while (cut > 1 && !fits(rest.slice(0, cut))) cut -= 1;
      lines.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    return rest;
  };
  for (const word of String(text ?? "").split(/\s+/).filter(Boolean)) {
    const candidate = current ? `${current} ${word}` : word;
    if (fits(candidate)) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    current = fits(word) ? word : pushWord(word);
  }
  if (current) lines.push(current);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = `${kept[maxLines - 1]}…`;
  while (!fits(last) && last.length > 1) last = `${last.slice(0, -2)}…`;
  kept[maxLines - 1] = last;
  return kept;
}

/**
 * Maquetación: primitivas (`text`, `rect`) con coordenadas absolutas. `overflow` dice si el
 * contenido no cabe: el componente lo avisa y no deja descargar una imagen cortada.
 *
 * `header`: `{ brand, title, subtitle, total?, totalCaption? }` (sin `total`, sin cifra destacada);
 * `footer`: `{ source, url }`.
 */
/**
 * Reparte el alto que sobra entre los bloques, a partes iguales antes, entre y después de ellos
 * (como `space-evenly`), para que la imagen no se quede con todo arriba y un hueco abajo. Cada
 * columna con lo suyo; si hay algún bloque a todo el ancho, todos como una sola secuencia, por su
 * posición. El hueco extra por tramo tiene tope (`maxExtra`): con un solo bloque y media imagen
 * libre, separarlo tanto lo deja flotando; lo que pasa del tope se queda abajo.
 *
 * Un bloque nunca baja más que el siguiente de su columna, y el último no pasa de `contentBottom`:
 * con n bloques el desplazamiento máximo es n/(n+1) del hueco.
 */
const round1 = (value) => Math.round(value * 10) / 10;

/** Tres círculos de la leyenda de tamaño: el mayor, uno intermedio y el menor, sin repetir. */
function pickLegendStops(stops) {
  if (!stops?.length) return [];
  const picked = [stops.at(-1), stops[Math.floor((stops.length - 1) / 2)], stops[0]];
  return picked.filter((stop, index) => picked.findIndex((other) => other.value === stop.value) === index);
}

/** Borde derecho de un elemento pintado (para medir lo que ocupa un grupo). */
function elementRight(element, measure) {
  if (element.type === "text") {
    const w = measure(element.text ?? "", element.size, element.weight);
    return element.anchor === "middle" ? element.x + w / 2 : element.anchor === "end" ? element.x : element.x + w;
  }
  if (element.type === "circle") return element.x + element.r;
  if (element.type === "rect" || element.type === "image") return element.x + (element.width ?? 0);
  return -Infinity;
}

/** Desplaza en horizontal los elementos `[start, end)`; los trazados, con `dx` (un `translate`). */
function shiftElements(elements, start, end, dx) {
  if (!dx) return;
  for (let index = start; index < end; index += 1) {
    const element = elements[index];
    if (element.type === "path") element.dx = (element.dx ?? 0) + dx;
    else element.x += dx;
  }
}

function distributeVertically(elements, placed, { contentBottom, maxExtra }) {
  if (!placed.length) return;
  const sequences = placed.some((block) => block.full)
    ? [[...placed].sort((a, b) => a.top - b.top)]
    : [...new Set(placed.map((block) => block.column))].map((column) => placed.filter((block) => block.column === column));
  for (const sequence of sequences) {
    const bottom = Math.max(...sequence.map((block) => block.bottom));
    const extra = Math.min(maxExtra, Math.max(0, contentBottom - bottom) / (sequence.length + 1));
    if (extra <= 0) continue;
    sequence.forEach((block, rank) => {
      const dy = extra * (rank + 1);
      for (let index = block.start; index < block.end; index += 1) {
        const element = elements[index];
        if (element.type === "path") element.dy = (element.dy ?? 0) + dy;
        else element.y += dy;
      }
    });
  }
}

export function layoutInfographic({ header, charts = [], footer, qr = null, format = DEFAULT_INFOGRAPHIC_FORMAT, measure = approximateMeasure, sequential = false, page = null }) {
  const { width, height } = resolveInfographicSize(format);
  const { scale: k, columns } = infographicScale({ width, height });
  const px = (value) => value * k;
  const padding = Math.round(px(64));
  const elements = [];
  const inner = width - padding * 2;
  const text = (x, y, value, size, { weight = 400, color = COLORS.text, anchor = "start" } = {}) =>
    elements.push({ type: "text", x, y, text: value, size, weight, color, anchor });
  const rect = (x, y, w, h, color, radius = 0) => elements.push({ type: "rect", x, y, width: Math.max(0, w), height: h, color, radius });
  const lines = (x, y, value, size, maxWidth, options = {}) => {
    const wrapped = wrapText(value, maxWidth, { size, weight: options.weight, measure, maxLines: options.maxLines });
    wrapped.forEach((line, index) => text(x, y + index * size * 1.25, line, size, options));
    return wrapped.length * size * 1.25;
  };

  // Cabecera. El QR va en su esquina superior derecha, que el título casi nunca ocupa: en el
  // pie quitaba a las gráficas el alto que en el apaisado no sobra. El título y la cifra van
  // contenidos: son el contexto de las gráficas, no el cartel. Con ellos a 52 y 72 px, un
  // apaisado se quedaba con media imagen de cabecera.
  let y = padding;
  const qrSize = qr ? qrPath(qr, { x: 0, y: 0, size: px(170) }).size : 0;
  const headerWidth = qr ? inner - qrSize - px(24) : inner;
  if (qr) elements.push({ type: "path", d: qrPath(qr, { x: width - padding - qrSize, y: padding - px(8), size: px(170) }).d, color: COLORS.text, crisp: true });
  rect(padding, y - px(8), px(48), px(5), COLORS.accent, px(2.5));
  y += px(22);
  text(padding, y, wrapText(header.brand, headerWidth, { size: px(19), weight: 600, measure, maxLines: 1 })[0], px(19), { color: COLORS.muted, weight: 600 });
  y += px(48);
  y += lines(padding, y, header.title, px(42), headerWidth, { weight: 700, maxLines: 2 }) - px(42) * 1.25;
  if (header.subtitle) {
    y += px(34);
    y += lines(padding, y, header.subtitle, px(22), headerWidth, { color: COLORS.muted, maxLines: 2 }) - px(22) * 1.25;
  }
  // La cifra destacada es opcional: con el título automático la cifra ya va en el titular.
  if (header.total) {
    y += px(72);
    text(padding, y, header.total, px(54), { weight: 700 });
    const totalWidth = measure(header.total, px(54), 700);
    const caption = wrapText(header.totalCaption ?? "", headerWidth - totalWidth - px(14), { size: px(22), measure, maxLines: 1 })[0] ?? "";
    text(padding + totalWidth + px(14), y, caption, px(22), { color: COLORS.muted });
    y += px(26);
  } else {
    y += px(30);
  }
  // Al comparar grupos: la leyenda de los grupos (marca, nombre y tamaño) va en la cabecera, una
  // vez, y no en cada gráfica. Debajo, la nota de cómo se lee (porcentaje, raya del total…).
  if (header.groups?.length) {
    const markerSize = px(18);
    let gx = padding;
    y += px(14);
    for (const group of header.groups) {
      const label = `${group.label} (${group.total})`;
      const w = markerSize + px(8) + measure(label, px(20), 600) + px(24);
      if (gx > padding && gx + w > padding + headerWidth) {
        gx = padding;
        y += px(30);
      }
      elements.push(...groupMarkerElements({ x: gx + markerSize / 2, y: y - px(7), size: markerSize, color: group.color, shape: group.shape, hollow: group.hollow }));
      text(gx + markerSize + px(8), y, label, px(20), { weight: 600 });
      gx += w;
    }
    // La raya gris de cada fila, en la leyenda como uno más: «el total» a secas no decía de qué.
    if (header.reference) {
      const label = `${header.reference.label} (${header.reference.total})`;
      const w = markerSize + px(8) + measure(label, px(20), 400);
      if (gx > padding && gx + w > padding + headerWidth) {
        gx = padding;
        y += px(30);
      }
      rect(gx + markerSize / 2 - px(1.5), y - px(7) - markerSize * 0.55, Math.max(2, px(3)), markerSize * 1.1, COLORS.none);
      text(gx + markerSize + px(8), y, label, px(20), { color: COLORS.muted });
    }
    y += px(10);
    if (header.note) {
      y += px(22);
      y += lines(padding, y, header.note, px(17), headerWidth, { color: COLORS.muted, maxLines: 3 }) - px(17) * 1.25;
    }
    y += px(12);
  }
  y = Math.max(y, padding - px(8) + qrSize + px(10));
  rect(padding, y, inner, Math.max(1, px(2)), COLORS.rule);
  y += px(34);

  // Pie (se reserva antes para saber dónde acaban las gráficas). Fuente y enlace en una línea si
  // caben: dos líneas de pie son alto que pierden las gráficas.
  const footerSize = px(16);
  // En un carrusel, cada imagen dice cuál es ("2/3") a la derecha del pie: circulan sueltas.
  const pageLabel = page && page.total > 1 ? `${page.index + 1}/${page.total}` : null;
  const pageWidth = pageLabel ? measure(pageLabel, footerSize * 1.15, 700) + px(20) : 0;
  const footerWidth = inner - pageWidth;
  const oneLine = measure(`${footer.source} `, footerSize, 600) + measure(`· ${footer.url}`, footerSize, 400);
  const footerLines = oneLine <= footerWidth
    ? [{ text: footer.source, url: footer.url }]
    : [{ text: footer.source }, ...wrapText(footer.url, footerWidth, { size: footerSize, measure, maxLines: 2 }).map((line) => ({ url: line }))];
  const footerHeight = footerSize * 1.35 * footerLines.length + px(20);
  const contentBottom = height - padding - footerHeight;

  // Gráficas, en `columns` columnas, cada una debajo de la anterior de su columna. Un bloque
  // `fullWidth` ocupa todas, por debajo de la más baja.
  const gap = px(40);
  const columnWidth = (inner - gap * (columns - 1)) / columns;
  const cursors = Array.from({ length: columns }, () => y);
  const dropped = [];
  const placed = [];

  // Lo que no cabe se quita entero, no se recorta ni se pinta encima del pie: una gráfica a
  // medias en una imagen que circula sola se lee como la gráfica completa.
  // `sequential` (carrusel): en cuanto uno no cabe, ese y los siguientes van a la imagen
  // siguiente. Rellenar el hueco con uno posterior rompería el orden que se ha elegido.
  charts.forEach((chart) => {
    if (sequential && dropped.length) {
      dropped.push(chart.field);
      return;
    }
    const start = elements.length;
    const b = INFOGRAPHIC_BLOCK_SIZES[chart.size] ?? 1;
    const titleSize = px(28) * b;
    const rowSize = px(22) * b;
    const rowHeight = px(38) * b;
    const noteSize = px(18) * Math.min(b, 1.1);
    // El mapa no va a todo el ancho: ya se dimensiona con el alto libre, y a lo ancho se queda
    // pequeño y echa de la imagen todo lo demás.
    // Solo en una imagen de dos columnas, un bloque va a todo el ancho: media imagen vacía al
    // lado se lee como algo que falta (pasa en la última de un carrusel).
    const alone = charts.length === 1 && !sequential;
    const full = columns > 1 && (chart.fullWidth || alone) && chart.kind !== "map";
    const column = full || columns === 1 ? 0 : cursors.indexOf(Math.min(...cursors));
    const blockWidth = full ? inner : columnWidth;
    const x = padding + column * (columnWidth + gap);
    let cy = full ? Math.max(...cursors) : cursors[column];
    const blockTop = cy;
    // Alineación del bloque (`align`): el titular (y en el mapa, mapa + leyenda) a la izquierda o
    // centrados. De entrada, el mapa centrado y las gráficas a la izquierda, con sus barras.
    const centered = (chart.align ?? (chart.kind === "map" ? "center" : "start")) === "center";
    const tx = centered ? x + blockWidth / 2 : x;
    const anchor = centered ? "middle" : "start";
    // Titular reescrito a mano (`customHeadline`): manda sobre la conclusión automática, y el
    // nombre de la gráfica sigue encima, pequeño: sin él, un titular libre no dice qué se mide.
    const headline = (typeof chart.customHeadline === "string" && chart.customHeadline.trim()) || chart.insight;
    if (headline) {
      const kickerSize = px(18) * b;
      cy += kickerSize;
      text(tx, cy, wrapText(chart.title.toLocaleUpperCase(), blockWidth, { size: kickerSize, weight: 600, measure, maxLines: 1 })[0], kickerSize, { weight: 600, color: COLORS.kicker, anchor });
      cy += px(12) * b + titleSize;
      cy += lines(tx, cy, headline, titleSize, blockWidth, { weight: 700, maxLines: 2, anchor }) - titleSize + px(18) * b;
    } else {
      cy += titleSize;
      cy += lines(tx, cy, chart.title, titleSize, blockWidth, { weight: 700, maxLines: 1, anchor }) - titleSize + px(18) * b;
    }

    const labelWidth = blockWidth * 0.4;
    const valueWidth = px(84) * b;
    const barX = x + labelWidth + px(12);
    const barWidth = blockWidth - labelWidth - valueWidth - px(24);

    if (chart.kind === "map") {
      // El mapa no puede comerse la imagen: en una columna, como mucho algo más de la mitad del
      // alto libre (el resto es para las gráficas); en dos, todo el de su columna. Se descuenta
      // antes lo que ocupan sus notas, medidas igual que se pintan abajo.
      const notesHeight = chart.notes.reduce((sum, note) => sum + noteSize * 0.6
        + wrapText(note.text, blockWidth, { size: noteSize, measure, maxLines: 3 }).length * noteSize * 1.25, noteSize);
      const free = contentBottom - cy - notesHeight - px(8);
      const aspect = mercatorAspect(STATS_MAP_EXTENT);
      const legendWidth = px(220) * b;
      const share = columns > 1 && !full ? 1 : 0.55 * b;
      const mapWidth = Math.max(0, Math.min(blockWidth - legendWidth - px(16), free * Math.min(1, share) * aspect));
      // Mapa y leyenda se pintan pegados a la izquierda y, si el bloque va centrado, se desplazan
      // juntos según lo que de verdad ocupan (la leyenda casi nunca llena su hueco reservado).
      const groupStart = elements.length;
      const mapX = x;
      const map = layoutInfographicMap({
        provinces: chart.provinces, attributes: chart.attributes, byRate: chart.byRate, venues: Boolean(chart.venues),
        x: mapX, y: cy, width: mapWidth, font: { label: rowSize * 0.72 },
      });
      elements.push(...map.elements);
      // Leyenda a la derecha del mapa: por habitante, un cuadrado por clase; siempre, el tamaño.
      const lx = mapX + mapWidth + px(20);
      const legendSpace = blockWidth - mapWidth - px(20);
      let ly = cy + rowSize;
      if (chart.venues) {
        // Sedes por tipo: un punto por grupo, con el color de su porción del donut.
        ly += lines(lx, ly, chart.legendTitle, noteSize, legendSpace, { weight: 600, color: COLORS.muted, maxLines: 3 }) - noteSize;
        for (const entry of chart.legend) {
          ly += rowHeight * 0.8;
          const r = rowSize * 0.38;
          elements.push({ type: "circle", x: lx + r, y: ly - rowSize * 0.33, r, color: entry.color, stroke: "#ffffff", strokeWidth: 1 });
          text(lx + rowSize * 1.15, ly, entry.label, rowSize * 0.9);
        }
        ly += rowHeight * 0.9;
      } else if (chart.byRate) {
        ly += lines(lx, ly, chart.legendTitle, noteSize, legendSpace, { weight: 600, color: COLORS.muted, maxLines: 3 }) - noteSize;
        for (const entry of chart.legend) {
          ly += rowHeight * 0.8;
          const side = rowSize * 0.8;
          const top = ly - rowSize * 0.75;
          if (entry.pattern === "hatch") {
            // Rayado, como en el mapa: «sin muestra» no es otro gris.
            rect(lx, top, side, side, "#ffffff", px(2));
            const step = side / 4;
            let d = "";
            for (let offset = step; offset < side * 2; offset += step) {
              const x0 = Math.max(0, offset - side);
              const x1 = Math.min(offset, side);
              d += `M${round1(lx + x0)} ${round1(top + offset - x0)}L${round1(lx + x1)} ${round1(top + offset - x1)}`;
            }
            elements.push({ type: "path", d, color: "none", stroke: entry.color, strokeWidth: Math.max(1, px(1.5)) });
          } else {
            rect(lx, top, side, side, entry.color, px(2));
          }
          text(lx + rowSize * 1.15, ly, entry.label, rowSize * 0.9);
        }
        ly += rowHeight * 0.9;
      }
      // Con las sedes, el tamaño lo dicen los números de los donuts.
      const sizeStops = chart.venues ? [] : pickLegendStops(map.stops);
      if (sizeStops.length) {
        ly += lines(lx, ly, chart.sizeTitle, noteSize, legendSpace, { weight: 600, color: COLORS.muted, maxLines: 2 }) - noteSize;
        const widest = sizeStops[0].size;
        for (const stop of sizeStops) {
          const rowTop = ly + px(10);
          const r = stop.size / 2;
          elements.push(chart.byRate
            ? { type: "circle", x: lx + widest / 2, y: rowTop + r, r, color: "#ffffff", stroke: COLORS.text, strokeWidth: 1.5 }
            : { type: "circle", x: lx + widest / 2, y: rowTop + r, r, color: "#1b64be", opacity: 0.78, stroke: "#ffffff", strokeWidth: 1 });
          text(lx + widest + px(12), rowTop + r + rowSize * 0.32, String(stop.value), rowSize * 0.9);
          ly = rowTop + Math.max(stop.size, rowSize * 0.9) + px(4);
        }
      }
      if (centered) {
        const right = Math.max(mapX + mapWidth, ...elements.slice(groupStart).map((element) => elementRight(element, measure)));
        shiftElements(elements, groupStart, elements.length, Math.max(0, (blockWidth - (right - x)) / 2));
      }
      cy += Math.max(map.height, ly - cy) + px(8);
    } else if (chart.kind === "matrix") {
      // Celdas cuadradas con el número y su color; las zonas en cabecera, giradas (los nombres no
      // caben en horizontal sobre una celda). Las que no se comparan, en blanco con borde.
      const gap = Math.max(1, px(3));
      const labelColumn = Math.min(blockWidth * 0.34, Math.max(...chart.rows.map((row) => measure(row.label, rowSize * 0.9, 400))) + px(12));
      // La celda sale del ancho y también del alto que queda (cabecera, leyenda y notas aparte):
      // en el apaisado, 8 filas a tamaño fijo no cabían debajo del titular.
      const reserved = px(110) + px(90) * b + chart.notes.length * noteSize * 2.6;
      const byHeight = (contentBottom - cy - reserved) / chart.rows.length - gap;
      const cell = Math.max(px(18), Math.min(px(52) * b, (blockWidth - labelColumn) / chart.columns.length - gap, byHeight));
      const headSize = Math.min(rowSize * 0.78, Math.max(cell * 0.62, rowSize * 0.55));
      // En el apaisado el alto escasea: la cabecera no pasa de un 28 % de lo que queda (se recorta el nombre).
      const headHeight = Math.min(px(240) * b, Math.max(px(90), (contentBottom - cy) * 0.28), Math.max(...chart.columns.map((column) => measure(column.label, headSize, 600))) + px(8));
      const gridX = x + labelColumn;
      cy += px(6) + headHeight;
      chart.columns.forEach((column, n) => {
        const cx = gridX + n * (cell + gap) + cell / 2 + headSize * 0.35;
        const label = wrapText(column.label, headHeight - px(8), { size: headSize, weight: 600, measure, maxLines: 1 })[0];
        elements.push({ type: "text", x: cx, y: cy - px(6), text: label, size: headSize, weight: column.selected ? 700 : 400, color: COLORS.text, anchor: "start", rotate: -90 });
      });
      const cellText = Math.min(rowSize * 0.85, cell * 0.5);
      for (const row of chart.rows) {
        cy += gap;
        text(gridX - px(10), cy + cell * 0.5 + rowSize * 0.32, wrapText(row.label, labelColumn - px(12), { size: rowSize * 0.9, measure, maxLines: 1 })[0], rowSize * 0.9, { anchor: "end", weight: row.selected ? 700 : 400 });
        row.cells.forEach((entry, n) => {
          const cx = gridX + n * (cell + gap);
          if (entry.weak) elements.push({ type: "rect", x: cx, y: cy, width: cell, height: cell, color: "#ffffff", radius: px(3), stroke: "#d3dbe6", strokeWidth: Math.max(1, px(1.5)) });
          else rect(cx, cy, cell, cell, entry.color, px(3));
          if (entry.selected) elements.push({ type: "rect", x: cx - px(2), y: cy - px(2), width: cell + px(4), height: cell + px(4), color: "none", radius: px(4), stroke: COLORS.text, strokeWidth: Math.max(2, px(3)) });
          if (entry.text) text(cx + cell / 2, cy + cell / 2 + cellText * 0.35, entry.text, cellText, { weight: 600, color: entry.textColor, anchor: "middle" });
        });
        cy += cell;
      }
      // Leyenda: los cinco tramos y «no se compara», en filas que envuelven.
      cy += px(14);
      const swatch = rowSize * 0.7;
      const legendSize = rowSize * 0.72;
      let lx = x;
      cy += legendSize;
      for (const entry of chart.legend) {
        const w = swatch + px(6) + measure(entry.label, legendSize, 400) + px(16);
        if (lx > x && lx + w > x + blockWidth) {
          lx = x;
          cy += legendSize * 1.5;
        }
        if (entry.weak) elements.push({ type: "rect", x: lx, y: cy - swatch * 0.85, width: swatch, height: swatch * 0.8, color: "#ffffff", radius: px(2), stroke: "#d3dbe6", strokeWidth: Math.max(1, px(1.5)) });
        else rect(lx, cy - swatch * 0.85, swatch, swatch * 0.8, entry.color, px(2));
        text(lx + swatch + px(6), cy, entry.label, legendSize, { color: COLORS.muted });
        lx += w;
      }
      cy += px(4);
    } else if (chart.kind === "compare") {
      // Un punto por grupo sobre la misma escala, la raya gris del total y la línea del menor al
      // mayor; los porcentajes a la derecha, en el orden de los grupos.
      const markerSize = rowSize * 0.62;
      // Las cifras, en columnas fijas: una por grupo, en el orden de los grupos, y la última la del
      // total, en gris. Con orden fijo se baja por la columna de un grupo y se leen todas sus cifras,
      // como en una tabla; ordenadas como los puntos, cada fila las ponía en otro sitio (y el orden
      // ya lo dice la posición del punto). La marca de cada columna va una vez, como cabecera.
      const valueSize0 = rowSize * 0.8;
      const valueGap = px(14);
      const columnsOf = (row) => [...row.values, row.referenceValue ?? ""];
      const columnCount = chart.groups.length + 1;
      const columnWidths = (size) => Array.from({ length: columnCount }, (_, n) => Math.max(
        size * 0.7, ...chart.rows.map((row) => measure(columnsOf(row)[n], size, 600)),
      ));
      const tableWidth = (size) => columnWidths(size).reduce((sum, w) => sum + w, 0) + valueGap * (columnCount - 1);
      const valuesCap = blockWidth * 0.36;
      // Con cuatro grupos no siempre cabe: se encoge la letra antes que recortar una cifra.
      const widest = tableWidth(valueSize0);
      const valueSize = widest > valuesCap ? Math.max(rowSize * 0.6, valueSize0 * (valuesCap / widest)) : valueSize0;
      const widths = columnWidths(valueSize);
      const valuesWidth = tableWidth(valueSize) + px(12);
      // Borde derecho de cada columna (las cifras van alineadas a la derecha).
      const columnRight = widths.map((_, n) => x + blockWidth - widths.slice(n + 1).reduce((sum, w) => sum + w + valueGap, 0));
      const compareLabelWidth = blockWidth * 0.32;
      const trackX = x + compareLabelWidth + px(12) + markerSize / 2;
      const trackWidth = blockWidth - compareLabelWidth - valuesWidth - px(24) - markerSize;
      const axisSize = rowSize * 0.72;
      const roomFor = (axis) => Math.max(...axis.tickLabels.map((label) => measure(label, axisSize, 400))) + px(20);
      const axis = (chart.axes ?? [chart]).find((candidate) => candidate.ticks.length < 2
        || trackWidth / (candidate.ticks.length - 1) >= roomFor(candidate)) ?? (chart.axes ?? [chart]).at(-1);
      const at = (share) => trackX + trackWidth * Math.min(1, share / axis.scale);
      // Eje: los números arriba y una línea guía por marca que baja por todas las filas. Sin
      // ellos, la posición de un punto sólo se comparaba a ojo con la de otra fila.
      const ticks = axis.ticks ?? [];
      if (ticks.length) {
        cy += axisSize + px(6);
        const gridTop = cy + px(6);
        const gridHeight = chart.rows.length * rowHeight - rowSize * 0.1;
        ticks.forEach((tick, n) => {
          rect(at(tick) - px(1), gridTop, Math.max(1, px(2)), gridHeight, "#d3dbe6");
          const anchor = n === 0 ? "start" : n === ticks.length - 1 ? "end" : "middle";
          const shift = n === 0 ? -markerSize / 2 : n === ticks.length - 1 ? markerSize / 2 : 0;
          text(at(tick) + shift, cy, axis.tickLabels?.[n] ?? String(tick), axisSize, { color: COLORS.muted, anchor });
        });
      }
      // Cabecera de las columnas de cifras: la marca de cada grupo y la raya del total, a la
      // altura del eje y centradas sobre el número.
      {
        const marker = valueSize * 0.7;
        const hy = cy - axisSize * 0.34;
        widths.forEach((w, n) => {
          const cx = columnRight[n] - Math.min(w, measure("00 %", valueSize, 600)) / 2;
          if (n === columnCount - 1) rect(cx - px(1.5), hy - marker * 0.6, Math.max(2, px(3)), marker * 1.2, COLORS.none);
          else {
            const group = chart.groups[n] ?? {};
            elements.push(...groupMarkerElements({ x: cx, y: hy, size: marker, color: group.color, shape: group.shape, hollow: group.hollow }));
          }
        });
      }
      for (const row of chart.rows) {
        cy += rowHeight;
        const mid = cy - rowSize * 0.345;
        text(x, cy, wrapText(row.label, compareLabelWidth, { size: rowSize, measure, maxLines: 1 })[0], rowSize, { color: row.none ? COLORS.muted : COLORS.text });
        rect(trackX, mid - px(1), trackWidth, Math.max(1, px(2)), COLORS.ghost);
        const low = Math.min(...row.shares);
        const high = Math.max(...row.shares);
        rect(at(low), mid - px(2), Math.max(0, at(high) - at(low)), Math.max(2, px(4)), COLORS.soft);
        rect(at(row.referenceShare) - px(1.5), mid - rowSize * 0.42, Math.max(2, px(3)), rowSize * 0.84, COLORS.none);
        row.shares.forEach((share, position) => {
          const group = chart.groups[position] ?? {};
          elements.push(...groupMarkerElements({ x: at(share), y: mid, size: markerSize, color: group.color, shape: group.shape, hollow: group.hollow }));
        });
        columnsOf(row).forEach((label, n) => {
          const reference = n === columnCount - 1;
          text(columnRight[n], cy, label, valueSize, { weight: reference ? 400 : 600, color: reference ? COLORS.muted : COLORS.text, anchor: "end" });
        });
      }
    } else if (chart.kind === "segments" && chart.view === "waffle") {
      // Cuadrícula de 100 (como en el panel, por filas y en el orden de la barra), con la leyenda
      // a la derecha: «17 de cada 100» se cuenta sin leer porcentajes.
      const cellGap = Math.max(1, px(3));
      const cell = Math.max(px(8), Math.min(px(26) * b, (blockWidth * 0.42 - cellGap * 9) / 10));
      const gridSide = cell * 10 + cellGap * 9;
      const top = cy + px(12) * b;
      let index = 0;
      for (const segment of buildWaffleCells(chart.segments)) {
        for (let n = 0; n < segment.cells; n += 1, index += 1) {
          rect(x + (index % 10) * (cell + cellGap), top + Math.floor(index / 10) * (cell + cellGap), cell, cell, segment.color, Math.max(1, px(2)));
        }
      }
      const lx = x + gridSide + px(24);
      const legendWidth = blockWidth - gridSide - px(24);
      let ly = top;
      for (const segment of chart.segments) {
        ly += rowHeight * 0.8;
        rect(lx, ly - rowSize * 0.75, rowSize * 0.7, rowSize * 0.7, segment.color, px(2));
        text(lx + rowSize, ly, wrapText(segment.label, legendWidth - valueWidth - rowSize - px(12), { size: rowSize, measure, maxLines: 1 })[0], rowSize);
        text(x + blockWidth, ly, segment.value, rowSize, { weight: 600, anchor: "end" });
      }
      cy = Math.max(top + gridSide, ly) + px(8);
    } else if (chart.kind === "segments") {
      const barHeight = px(26) * b;
      cy += px(18) * b;
      let sx = x;
      chart.segments.forEach((segment, position) => {
        const w = blockWidth * segment.share - (position < chart.segments.length - 1 ? 2 : 0);
        rect(sx, cy - barHeight + px(6), w, barHeight, segment.color, px(3));
        sx += blockWidth * segment.share;
      });
      cy += px(28) * b;
      for (const segment of chart.segments) {
        cy += rowHeight * 0.8;
        rect(x, cy - rowSize * 0.75, rowSize * 0.7, rowSize * 0.7, segment.color, px(2));
        text(x + rowSize, cy, wrapText(segment.label, blockWidth - valueWidth - rowSize - px(12), { size: rowSize, measure, maxLines: 1 })[0], rowSize);
        text(x + blockWidth, cy, segment.value, rowSize, { weight: 600, anchor: "end" });
      }
    } else {
      for (const row of chart.rows) {
        cy += rowHeight;
        const label = wrapText(row.label, labelWidth, { size: rowSize, measure, maxLines: 1 })[0];
        text(x, cy, label, rowSize, { color: row.none ? COLORS.muted : COLORS.text, weight: row.selected ? 700 : 400 });
        const fill = row.none ? COLORS.none : row.soft ? COLORS.soft : COLORS.bar;
        if (chart.view === "lollipop") {
          // Piruleta: la misma lectura con menos tinta; el palo fino y el valor en el punto.
          const mid = cy - rowSize * 0.345;
          const r = rowSize * 0.3;
          const end = barX + r + Math.max(0, barWidth - 2 * r) * row.ratio;
          rect(barX, mid - px(1), barWidth, Math.max(1, px(2)), COLORS.ghost);
          if (row.ratio > 0) rect(barX, mid - px(1.5), end - barX, Math.max(1, px(3)), fill);
          elements.push({ type: "circle", x: end, y: mid, r, color: fill });
        } else {
          rect(barX, cy - rowSize * 0.62, barWidth, rowSize * 0.55, COLORS.ghost, px(3));
          rect(barX, cy - rowSize * 0.62, Math.max(row.ratio > 0 ? px(4) : 0, barWidth * row.ratio), rowSize * 0.55, fill, px(3));
        }
        text(x + blockWidth, cy, row.value, rowSize, { weight: 600, anchor: "end" });
      }
    }
    for (const note of chart.notes) {
      cy += noteSize * 0.6;
      cy += lines(tx, cy + noteSize, note.text, noteSize, blockWidth, { color: note.warning ? COLORS.warning : COLORS.muted, maxLines: 3, anchor });
    }
    if (cy > contentBottom) {
      elements.splice(start);
      dropped.push(chart.field);
      return;
    }
    placed.push({ start, end: elements.length, column, full, top: blockTop, bottom: cy });
    if (full) cursors.fill(cy + gap);
    else cursors[column] = cy + gap;
  });

  distributeVertically(elements, placed, { contentBottom, maxExtra: px(90) });

  // Pie
  let fy = height - padding - footerHeight + px(20);
  rect(padding, fy - px(12), inner, Math.max(1, px(2)), COLORS.rule);
  footerLines.forEach((line, index) => {
    fy += footerSize * (index === 0 ? 1 : 1.35);
    let fx = padding;
    if (line.text) {
      text(fx, fy, line.text, footerSize, { color: COLORS.muted, weight: 600 });
      fx += measure(`${line.text} `, footerSize, 600);
    }
    if (line.url) text(fx, fy, line.text ? `· ${line.url}` : line.url, footerSize, { color: COLORS.accent });
  });
  if (pageLabel) {
    text(width - padding, height - padding - footerHeight + px(20) + footerSize * 1.1, pageLabel, footerSize * 1.15, { weight: 700, color: COLORS.muted, anchor: "end" });
  }

  return { width, height, columns, elements, overflow: dropped.length > 0, dropped, font: INFOGRAPHIC_FONT };
}

/**
 * Varias imágenes del mismo formato cuando no cabe todo en una (un carrusel de Instagram o
 * LinkedIn). Se reparte **en el orden elegido**: lo que no cabe, y todo lo que va detrás, pasa a
 * la siguiente. Cada imagen lleva la cabecera entera y "n/N" en el pie, porque circulan sueltas.
 * Un bloque que no cabe ni solo en una imagen vacía se quita (`tooBig`): repartir no lo arregla.
 * `numbered: false` quita el "n/N" (hay quien prefiere que el carrusel no se lea como serie).
 *
 * Devuelve `{ pages, pageOf, tooBig }`; `pageOf[field]` es la imagen en la que va cada bloque.
 */
export function paginateInfographic({ charts = [], maxPages = 10, numbered = true, ...options }) {
  const groups = [];
  const tooBig = [];
  let remaining = charts;
  // Al repartir se reserva ya el sitio del número ("10/10", el más ancho): si se midiera sin él,
  // al ponerlo el pie podría pasar a dos líneas y la última gráfica dejaría de caber.
  const reserve = numbered ? { index: maxPages - 1, total: maxPages } : null;
  while (remaining.length && groups.length < maxPages) {
    const { dropped } = layoutInfographic({ ...options, charts: remaining, sequential: true, page: reserve });
    const placed = remaining.length - dropped.length;
    if (placed === 0) {
      tooBig.push(remaining[0].field);
      remaining = remaining.slice(1);
      continue;
    }
    groups.push(remaining.slice(0, placed));
    remaining = remaining.slice(placed);
  }
  const total = Math.max(1, groups.length);
  const pages = (groups.length ? groups : [[]]).map((group, index) => layoutInfographic({ ...options, charts: group, page: numbered ? { index, total } : null }));
  const pageOf = {};
  groups.forEach((group, index) => group.forEach((chart) => { pageOf[chart.field] = index; }));
  return { pages, pageOf, tooBig, truncated: remaining.map((chart) => chart.field) };
}
