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
