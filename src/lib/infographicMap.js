import {
  buildSizeStops,
  extentToWebMercator,
  labelThreshold,
  mercatorAspect,
  sizeForCount,
  POINT_PROVINCES,
  STATS_CANARIAS_EXTENT,
  STATS_INSET_WIDTH,
  STATS_MAP_EXTENT,
} from "./statsMapLayers.js";

/**
 * Mapa y QR de la infografía (src/lib/statsInfographic.js). Lógica pura: dónde va cada cosa; la
 * cartografía la pinta ArcGIS (`statsMapImage.js`) y el QR sale de su matriz como trazado.
 *
 * **El mapa se pinta para la imagen**, no se captura del panel: así sale nítido al tamaño de
 * publicación, con Canarias en su recuadro a la medida de la imagen y sin depender de que el
 * mapa del panel esté cargado. Los contornos son los de la misma capa que usa el panel (IGN vía
 * Esri España en Living Atlas): ningún tercero nuevo, y se piden sólo si se marca "Incluir mapa".
 */

const round = (value) => Math.round(value * 10) / 10;

/**
 * Consulta de la capa de provincias (`503ef1cb…` en Living Atlas), simplificada a 0,02° (un píxel
 * a tamaño de publicación) y con tres decimales: unos 58 KB comprimidos.
 */
export const PROVINCE_GEOMETRY_URL =
  "https://services1.arcgis.com/nCKYwcSONQTkPA4K/arcgis/rest/services/Prov/FeatureServer/0/query"
  + "?where=1%3D1&outFields=CODINE_PRO&returnGeometry=true&outSR=4326&maxAllowableOffset=0.02&geometryPrecision=3&f=json";

export const MAP_ATTRIBUTION = "IGN · Esri España";


/**
 * Contornos de la respuesta de la capa → `[{ provinceId, rings, canarias }]`. `ineIndex`: código
 * INE → id de provincia (`buildIneCodeIndex`). Lo que no casa con ninguna provincia se descarta.
 */
export function parseProvinceGeometry(json, ineIndex) {
  const features = Array.isArray(json?.features) ? json.features : [];
  const provinces = [];
  for (const feature of features) {
    const provinceId = ineIndex.get(Number(feature?.attributes?.CODINE_PRO));
    const rings = feature?.geometry?.rings;
    if (!provinceId || !Array.isArray(rings) || rings.length === 0) continue;
    const lats = rings.flat().map((point) => point[1]);
    const canarias = Math.max(...lats) < STATS_MAP_EXTENT.ymin;
    provinces.push({ provinceId, rings, canarias });
  }
  return provinces;
}

/** Un número sólo va dentro de un círculo si cabe: desbordado se lee como un borrón. */
export function fitsInCircle(count, diameter, size) {
  return diameter >= String(count).length * size * 0.62 + size * 0.5;
}

/**
 * Mapa de la imagen en una caja `{ x, y, width }`. La cartografía (polígonos, círculos, Ceuta y
 * Melilla) la pinta ArcGIS fuera de pantalla con las mismas capas que el panel, y entra como
 * dos imágenes (`type: "image"`, `view: "main" | "canarias"`) al tamaño exacto del hueco, sin
 * reescalar. Lo que es **texto va en vectorial encima**: los números de los círculos y los
 * nombres de Ceuta y Melilla, colocados con la misma proyección que usa la vista (el contenedor
 * tiene la proporción de la extensión, así que el encuadre es exacto). Así no se pixelan, y usan
 * la letra de la imagen.
 *
 * `provinces`: contornos proyectados (`projectProvinces`); `attributes`: `buildProvinceAttributes`.
 * Devuelve `{ elements, height, stops, markerSize }`; `stops` y `markerSize` son los que tiene
 * que usar ArcGIS para que la leyenda cuadre con lo pintado.
 */
/** Ancho de referencia del mapa del panel en escritorio, para escalar donuts y números. */
const VENUE_PANEL_WIDTH = 520;

export function layoutInfographicMap({ provinces = [], attributes = [], x, y, width, byRate = false, venues = false, font = {}, frameColor = "#c9d3e0" }) {
  const main = extentToWebMercator(STATS_MAP_EXTENT);
  const scale = width / (main.xmax - main.xmin);
  const height = (main.ymax - main.ymin) * scale;
  const insetWidth = width * STATS_INSET_WIDTH;
  const insetHeight = insetWidth / mercatorAspect(STATS_CANARIAS_EXTENT);
  const insetBox = { x, y: y + height - insetHeight, width: insetWidth, height: insetHeight };
  const canarias = extentToWebMercator(STATS_CANARIAS_EXTENT);
  const insetScale = insetWidth / (canarias.xmax - canarias.xmin);
  const toScreen = ([mx, my]) => (my < main.ymin
    ? [insetBox.x + (mx - canarias.xmin) * insetScale, insetBox.y + (canarias.ymax - my) * insetScale]
    : [x + (mx - main.xmin) * scale, y + (main.ymax - my) * scale]);

  const counts = attributes.map((row) => row.count);
  const maxCount = Math.max(0, ...counts);
  const stops = buildSizeStops(maxCount, { maxSize: width * 0.07, minSize: Math.max(3, width * 0.008) });
  const threshold = labelThreshold(counts);
  const markerSize = Math.max(6, width * 0.014);
  const labelSize = font.label ?? Math.max(11, width * 0.024);
  const anchors = new Map(provinces.filter((p) => p.anchor).map((p) => [p.provinceId, p.anchor]));
  const anySelected = attributes.some((row) => row.selected);

  // Lo que ArcGIS necesita para pintar lo mismo que dice la leyenda viaja en la propia imagen.
  // Con las sedes, los donuts y sus números los pinta ArcGIS en la captura (sólo él sabe dónde
  // agrupa); a tamaño 1:1 no pixelan. `donutMin` y `labelSize`, en píxeles de la imagen.
  // Las proporciones del panel (donut mínimo de 14 px y números de 12 px en un mapa de ~520 px),
  // escaladas al ancho del hueco: el radio de agrupación sale del donut mínimo, así que la imagen
  // agrupa las sedes igual que la pantalla.
  const render = venues
    ? { stops, markerSize, venues: true, donutMin: Math.max(10, Math.round((14 * width) / VENUE_PANEL_WIDTH)), labelSize: Math.max(10, Math.round((12 * width) / VENUE_PANEL_WIDTH)) }
    : { stops, markerSize };
  const elements = [
    { type: "image", view: "main", x, y, width, height, render },
    { type: "rect", x: insetBox.x, y: insetBox.y, width: insetBox.width, height: insetBox.height, color: "#ffffff" },
    { type: "image", view: "canarias", ...insetBox, render },
    {
      type: "path",
      d: `M${round(insetBox.x)} ${round(insetBox.y)}h${round(insetBox.width)}v${round(insetBox.height)}h${-round(insetBox.width)}Z`,
      color: "none",
      stroke: frameColor,
      strokeWidth: 1.5,
    },
  ];
  for (const row of venues ? [] : attributes) {
    const anchor = anchors.get(row.provinceId);
    if (!anchor) continue;
    const [sx, sy] = toScreen(anchor);
    if (POINT_PROVINCES.has(row.provinceId)) {
      elements.push({ type: "text", x: sx + markerSize * 0.9, y: sy + labelSize * 0.32, text: row.name, size: labelSize * 0.85, color: "#4a5a70", halo: "#ffffff" });
    } else if (row.count > 0) {
      // Con algo filtrado, el resto está atenuado: sólo se escribe lo seleccionado, y siempre
      // (encima del círculo si no cabe dentro). Sin filtro, las mayores que quepan.
      const diameter = sizeForCount(row.count, stops);
      const fits = fitsInCircle(row.count, diameter, labelSize);
      if (anySelected ? !row.selected : !(row.count >= threshold && fits)) continue;
      const inside = fits;
      elements.push({
        type: "text", x: sx, y: inside ? sy + labelSize * 0.36 : sy - diameter / 2 - labelSize * 0.35,
        text: String(row.count), size: labelSize, weight: 700, anchor: "middle",
        color: inside && !byRate ? "#ffffff" : "#1f2a37", halo: inside && !byRate ? null : "#ffffff",
      });
    }
  }
  return { elements, height, stops, markerSize };
}

/**
 * Trazado de un QR en un cuadrado de hasta `size` con su margen en blanco. `matrix`: `{ count,
 * isDark(row, col) }` (la da `qrcode-generator`). Cada fila se traza por tramos seguidos, no
 * módulo a módulo: un QR de 41×41 serían 800 cuadraditos en el SVG. El módulo es un número
 * entero de píxeles: con decimales, el antialias deja rayas entre módulos que confunden al lector.
 * Devuelve `{ d, size }` con el tamaño real.
 */
export function qrPath(matrix, { x, y, size, quiet = 2 }) {
  const modules = matrix.count + quiet * 2;
  const unit = Math.max(1, Math.floor(size / modules));
  let d = "";
  for (let row = 0; row < matrix.count; row += 1) {
    let col = 0;
    while (col < matrix.count) {
      if (!matrix.isDark(row, col)) { col += 1; continue; }
      const start = col;
      while (col < matrix.count && matrix.isDark(row, col)) col += 1;
      const left = Math.round(x) + (start + quiet) * unit;
      const top = Math.round(y) + (row + quiet) * unit;
      d += `M${left} ${top}h${(col - start) * unit}v${unit}h${-(col - start) * unit}Z`;
    }
  }
  return { d, size: modules * unit };
}
