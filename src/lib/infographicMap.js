/**
 * Mapa y QR de la infografía (src/lib/statsInfographic.js). Lógica pura: de contornos y de una
 * matriz de QR salen trazados SVG; el componente los pide y los pinta.
 *
 * **El mapa se pinta en la propia imagen**, no se captura del panel: así sale nítido al tamaño de
 * publicación, con Canarias en su recuadro a la medida de la imagen y sin depender de que el
 * mapa del panel esté cargado. Los contornos son los de la misma capa que usa el panel (IGN vía
 * Esri España en Living Atlas): ningún tercero nuevo, y se piden sólo si se marca "Incluir mapa".
 */

/**
 * Consulta de la capa de provincias (`503ef1cb…` en Living Atlas), simplificada a 0,02° (un píxel
 * a tamaño de publicación) y con tres decimales: unos 58 KB comprimidos.
 */
export const PROVINCE_GEOMETRY_URL =
  "https://services1.arcgis.com/nCKYwcSONQTkPA4K/arcgis/rest/services/Prov/FeatureServer/0/query"
  + "?where=1%3D1&outFields=CODINE_PRO&returnGeometry=true&outSR=4326&maxAllowableOffset=0.02&geometryPrecision=3&f=json";

export const MAP_ATTRIBUTION = "IGN · Esri España";

/** Mismas extensiones que el mapa del panel (`StatsMap.jsx`): océano al suroeste para el recuadro. */
export const MAP_MAIN_EXTENT = { xmin: -13.8, ymin: 33.2, xmax: 4.6, ymax: 43.9 };
export const MAP_CANARIAS_EXTENT = { xmin: -18.25, ymin: 27.55, xmax: -13.35, ymax: 29.5 };
/** Ancho del recuadro de Canarias respecto al del mapa. */
const INSET_WIDTH = 0.34;

/** Equirrectangular corregida por la latitud media: a esta escala, suficiente y sin librería. */
function scaleX(extent) {
  return Math.cos((((extent.ymin + extent.ymax) / 2) * Math.PI) / 180);
}

export function extentAspect(extent) {
  return ((extent.xmax - extent.xmin) * scaleX(extent)) / (extent.ymax - extent.ymin);
}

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
    const canarias = Math.max(...lats) < MAP_MAIN_EXTENT.ymin;
    provinces.push({ provinceId, rings, canarias });
  }
  return provinces;
}

function projector(extent, box) {
  const kx = scaleX(extent);
  const scale = Math.min(box.width / ((extent.xmax - extent.xmin) * kx), box.height / (extent.ymax - extent.ymin));
  return ([lon, lat]) => [
    box.x + (lon - extent.xmin) * kx * scale,
    box.y + (extent.ymax - lat) * scale,
  ];
}

const round = (value) => Math.round(value * 10) / 10;

function ringsToPath(rings, project) {
  return rings
    .map((ring) => ring.map((point, index) => {
      const [x, y] = project(point);
      return `${index === 0 ? "M" : "L"}${round(x)} ${round(y)}`;
    }).join("") + "Z")
    .join("");
}

/**
 * Elementos del mapa en una caja `{ x, y, width }`: el alto sale de la proporción del mapa.
 * `fillOf(provinceId)` da el color y `isSelected(provinceId)` el contorno oscuro de lo filtrado.
 * Canarias va en un recuadro con marco, abajo a la izquierda, sobre el océano.
 */
export function layoutSpainMap({ provinces = [], x, y, width, fillOf, isSelected = () => false, frameColor = "#c9d3e0" }) {
  const height = width / extentAspect(MAP_MAIN_EXTENT);
  const main = projector(MAP_MAIN_EXTENT, { x, y, width, height });
  const insetWidth = width * INSET_WIDTH;
  const insetHeight = insetWidth / extentAspect(MAP_CANARIAS_EXTENT);
  const insetBox = { x, y: y + height - insetHeight, width: insetWidth, height: insetHeight };
  const inset = projector(MAP_CANARIAS_EXTENT, insetBox);

  const elements = [];
  const strokes = [];
  for (const province of provinces) {
    const selected = isSelected(province.provinceId);
    const element = {
      type: "path",
      d: ringsToPath(province.rings, province.canarias ? inset : main),
      color: fillOf(province.provinceId),
      stroke: selected ? "#1f2a37" : "#ffffff",
      strokeWidth: selected ? 2.5 : 0.8,
    };
    // Lo seleccionado se pinta encima: un contorno oscuro bajo el blanco del vecino no se ve.
    (selected ? strokes : elements).push(element);
  }
  const frame = {
    type: "path",
    d: `M${round(insetBox.x)} ${round(insetBox.y)}h${round(insetBox.width)}v${round(insetBox.height)}h${-round(insetBox.width)}Z`,
    color: "none",
    stroke: frameColor,
    strokeWidth: 1.5,
  };
  return { elements: [...elements, ...strokes, frame], height };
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
