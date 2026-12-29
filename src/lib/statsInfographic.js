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
import { buildDirectoryStatePath } from "./communitySubmission.js";
import { extentAspect, layoutSpainMap, MAP_MAIN_EXTENT, qrPath } from "./infographicMap.js";

/** Tamaños de publicación: vertical (Instagram, LinkedIn) y apaisado (X, Bluesky, Mastodon). */
export const INFOGRAPHIC_FORMATS = {
  portrait: { width: 1080, height: 1350, columns: 1, padding: 64 },
  landscape: { width: 1200, height: 675, columns: 2, padding: 48 },
};
export const DEFAULT_INFOGRAPHIC_FORMAT = "portrait";
export const INFOGRAPHIC_ROW_OPTIONS = [3, 5, 8];
export const DEFAULT_INFOGRAPHIC_ROWS = 5;
export const INFOGRAPHIC_FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

const COLORS = {
  text: "#1f2a37",
  muted: "#5b6a80",
  bar: "#3273dc",
  ghost: "#e3e9f2",
  none: "#b5c0d0",
  warning: "#7a4d00",
  rule: "#e3e9f2",
  accent: "#3273dc",
};

/** URL pública con los mismos filtros, panel y lectura. Va en la imagen para poder comprobarla. */
export function buildStatsShareUrl({ filters = {}, panel = DEFAULT_STATS_PANEL, metric = DEFAULT_STATS_METRIC, locale = "es" } = {}) {
  const path = buildDirectoryStatePath({ filters, pathname: `/${locale}/`, sortOrder: null });
  const extra = ["view=stats"];
  if (panel !== DEFAULT_STATS_PANEL) extra.push(`${STATS_PANEL_PARAM}=${panel}`);
  if (metric !== DEFAULT_STATS_METRIC) extra.push(`${STATS_METRIC_PARAM}=${metric}`);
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
export function buildInfographicCharts({ fields = [], options = [], charts = {}, rows = DEFAULT_INFOGRAPHIC_ROWS, metric, locale, labelFor, titleFor, notesFor, colorOf }) {
  return fields.map((field) => {
    const stats = charts[field];
    const kind = options.find((option) => option.field === field)?.kind ?? "bars";
    const sample = assessChartSample(stats, field);
    const notes = notesFor({ field, stats, sample });
    const format = (count, total) => formatStatValue(count, total, { metric, locale });

    if (kind === "segments") {
      const segments = buildSegments(stats.rows, field).filter((segment) => segment.count > 0);
      return {
        field,
        kind,
        title: titleFor(field),
        segments: segments.map((segment) => ({
          label: labelFor(field, segment.value),
          value: format(segment.count, stats.total),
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
      title: titleFor(field),
      rows: shown.map((row) => ({
        label: labelFor(field, row.value),
        value: format(row.count, stats.total),
        ratio: row.count / max,
        none: row.value === STATS_NONE,
        selected: Boolean(row.selected),
      })),
      hidden: Math.max(0, sorted.filter((row) => row.value !== STATS_NONE).length - top.length),
      notes,
    };
  });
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
 * `header`: `{ brand, title, subtitle, total, totalCaption }`; `footer`: `{ source, url }`.
 */
export function layoutInfographic({ header, charts = [], footer, qr = null, format = DEFAULT_INFOGRAPHIC_FORMAT, measure = approximateMeasure }) {
  const spec = INFOGRAPHIC_FORMATS[format] ?? INFOGRAPHIC_FORMATS[DEFAULT_INFOGRAPHIC_FORMAT];
  const { width, height, padding, columns } = spec;
  const compact = format === "landscape";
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
  // pie quitaba a las gráficas el alto que en el apaisado no sobra.
  let y = padding;
  const qrSize = qr ? qrPath(qr, { x: 0, y: 0, size: compact ? 150 : 200 }).size : 0;
  const headerWidth = qr ? inner - qrSize - 24 : inner;
  if (qr) elements.push({ type: "path", d: qrPath(qr, { x: width - padding - qrSize, y: padding - 8, size: qrSize }).d, color: COLORS.text, crisp: true });
  rect(padding, y - 8, 56, 6, COLORS.accent, 3);
  y += 26;
  text(padding, y, wrapText(header.brand, headerWidth, { size: compact ? 18 : 22, weight: 600, measure, maxLines: 1 })[0], compact ? 18 : 22, { color: COLORS.muted, weight: 600 });
  y += compact ? 40 : 56;
  y += lines(padding, y, header.title, compact ? 38 : 52, headerWidth, { weight: 700, maxLines: 2 }) - (compact ? 6 : 8);
  if (header.subtitle) {
    y += 8;
    y += lines(padding, y, header.subtitle, compact ? 20 : 26, headerWidth, { color: COLORS.muted, maxLines: 2 });
  }
  y += compact ? 30 : 48;
  text(padding, y, header.total, compact ? 48 : 72, { weight: 700 });
  const totalWidth = measure(header.total, compact ? 48 : 72, 700);
  const caption = wrapText(header.totalCaption, headerWidth - totalWidth - 16, { size: compact ? 20 : 26, measure, maxLines: 1 })[0];
  text(padding + totalWidth + 16, y, caption, compact ? 20 : 26, { color: COLORS.muted });
  y += compact ? 28 : 40;
  y = Math.max(y, padding - 8 + qrSize + 12);
  rect(padding, y, inner, 2, COLORS.rule);
  y += compact ? 32 : 48;

  // Pie (se reserva antes para saber dónde acaban las gráficas)
  const footerSize = compact ? 15 : 18;
  const urlLines = wrapText(footer.url, inner, { size: footerSize, measure, maxLines: 2 });
  const footerHeight = footerSize * 1.3 * (1 + urlLines.length) + (compact ? 16 : 24);
  const contentBottom = height - padding - footerHeight;

  // Gráficas, en `columns` columnas, cada una debajo de la anterior de su columna
  const gap = compact ? 32 : 40;
  const columnWidth = (inner - gap * (columns - 1)) / columns;
  const cursors = Array.from({ length: columns }, () => y);
  const titleSize = compact ? 20 : 28;
  const rowSize = compact ? 15 : 22;
  const rowHeight = compact ? 24 : 38;
  const noteSize = compact ? 13 : 18;
  const dropped = [];

  // Lo que no cabe se quita entero, no se recorta ni se pinta encima del pie: una gráfica a
  // medias en una imagen que circula sola se lee como la gráfica completa.
  charts.forEach((chart) => {
    const start = elements.length;
    const column = columns === 1 ? 0 : cursors.indexOf(Math.min(...cursors));
    const x = padding + column * (columnWidth + gap);
    let cy = cursors[column];
    cy += titleSize;
    cy += lines(x, cy, chart.title, titleSize, columnWidth, { weight: 700, maxLines: 1 }) - titleSize + (compact ? 12 : 18);

    const labelWidth = columnWidth * 0.4;
    const valueWidth = compact ? 56 : 84;
    const barX = x + labelWidth + 12;
    const barWidth = columnWidth - labelWidth - valueWidth - 24;

    if (chart.kind === "map") {
      // El mapa no puede comerse la imagen: como mucho, algo más de la mitad del alto libre.
      // Se descuenta antes lo que ocupan sus notas (atribución, fuente de población), medidas
      // igual que se pintan abajo: en una columna estrecha parten en dos líneas.
      const notesHeight = chart.notes.reduce((sum, note) => sum + noteSize * 0.6
        + wrapText(note.text, columnWidth, { size: noteSize, measure, maxLines: 3 }).length * noteSize * 1.25, noteSize);
      const free = contentBottom - cy - notesHeight - (compact ? 4 : 8);
      const aspect = extentAspect(MAP_MAIN_EXTENT);
      const legendWidth = compact ? 150 : 220;
      const mapWidth = Math.max(0, Math.min(columnWidth - legendWidth - 16, free * (compact ? 1 : 0.55) * aspect));
      const map = layoutSpainMap({ provinces: chart.provinces, x, y: cy, width: mapWidth, fillOf: chart.fillOf, isSelected: chart.isSelected });
      elements.push(...map.elements);
      // Leyenda a la derecha del mapa: un cuadrado y su etiqueta por clase.
      const lx = x + mapWidth + 20;
      let ly = cy + rowSize;
      ly += lines(lx, ly, chart.legendTitle, noteSize, columnWidth - mapWidth - 20, { weight: 600, color: COLORS.muted, maxLines: 3 }) - noteSize;
      for (const entry of chart.legend) {
        ly += rowHeight * 0.8;
        rect(lx, ly - rowSize * 0.75, rowSize * 0.8, rowSize * 0.8, entry.color, 2);
        text(lx + rowSize * 1.15, ly, entry.label, rowSize * 0.9);
      }
      cy += Math.max(map.height, ly - cy) + (compact ? 4 : 8);
    } else if (chart.kind === "segments") {
      const barHeight = compact ? 16 : 26;
      cy += compact ? 12 : 18;
      let sx = x;
      chart.segments.forEach((segment, position) => {
        const w = columnWidth * segment.share - (position < chart.segments.length - 1 ? 2 : 0);
        rect(sx, cy - barHeight + 6, w, barHeight, segment.color, 3);
        sx += columnWidth * segment.share;
      });
      cy += compact ? 18 : 28;
      for (const segment of chart.segments) {
        cy += rowHeight * 0.8;
        rect(x, cy - rowSize * 0.75, rowSize * 0.7, rowSize * 0.7, segment.color, 2);
        text(x + rowSize, cy, wrapText(segment.label, columnWidth - valueWidth - rowSize - 12, { size: rowSize, measure, maxLines: 1 })[0], rowSize);
        text(x + columnWidth, cy, segment.value, rowSize, { weight: 600, anchor: "end" });
      }
    } else {
      for (const row of chart.rows) {
        cy += rowHeight;
        const label = wrapText(row.label, labelWidth, { size: rowSize, measure, maxLines: 1 })[0];
        text(x, cy, label, rowSize, { color: row.none ? COLORS.muted : COLORS.text, weight: row.selected ? 700 : 400 });
        rect(barX, cy - rowSize * 0.62, barWidth, rowSize * 0.55, COLORS.ghost, 3);
        rect(barX, cy - rowSize * 0.62, Math.max(row.ratio > 0 ? 4 : 0, barWidth * row.ratio), rowSize * 0.55, row.none ? COLORS.none : COLORS.bar, 3);
        text(x + columnWidth, cy, row.value, rowSize, { weight: 600, anchor: "end" });
      }
    }
    for (const note of chart.notes) {
      cy += noteSize * 0.6;
      cy += lines(x, cy + noteSize, note.text, noteSize, columnWidth, { color: note.warning ? COLORS.warning : COLORS.muted, maxLines: 3 });
    }
    if (cy > contentBottom) {
      elements.splice(start);
      dropped.push(chart.field);
      return;
    }
    cursors[column] = cy + gap;
  });

  // Pie
  let fy = height - padding - footerHeight + (compact ? 16 : 24);
  rect(padding, fy - (compact ? 10 : 16), inner, 2, COLORS.rule);
  fy += footerSize;
  text(padding, fy, footer.source, footerSize, { color: COLORS.muted, weight: 600 });
  for (const line of urlLines) {
    fy += footerSize * 1.3;
    text(padding, fy, line, footerSize, { color: COLORS.accent });
  }

  return { width, height, elements, overflow: dropped.length > 0, dropped, font: INFOGRAPHIC_FONT };
}
