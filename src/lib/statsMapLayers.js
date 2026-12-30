/**
 * Datos de las capas del mapa del panel (`StatsMap.jsx`). Lógica pura, sin ArcGIS: de los
 * contornos simplificados de las provincias (`parseProvinceGeometry`) salen polígonos y puntos
 * ancla en Web Mercator, con los atributos que leen los renderizadores y las etiquetas.
 *
 * Las capas son **del cliente** (`FeatureLayer` con `source`), no la capa publicada: así cada
 * provincia lleva su recuento y su tasa como campos, y renderizador, etiquetas, leyenda y efecto
 * de selección leen lo mismo sin reescribir expresiones de Arcade en cada cambio.
 */

const EARTH_RADIUS = 6378137;

/** Lon/lat (grados) → Web Mercator (metros). */
export function toWebMercator([lon, lat]) {
  const x = (lon * Math.PI * EARTH_RADIUS) / 180;
  const y = EARTH_RADIUS * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  return [Math.round(x) || 0, Math.round(y) || 0];
}

export function extentToWebMercator({ xmin, ymin, xmax, ymax }) {
  const [x0, y0] = toWebMercator([xmin, ymin]);
  const [x1, y1] = toWebMercator([xmax, ymax]);
  return { xmin: x0, ymin: y0, xmax: x1, ymax: y1, spatialReference: { wkid: 102100 } };
}

/** Ancho / alto de una extensión geográfica una vez proyectada: la proporción del contenedor. */
export function mercatorAspect(extent) {
  const box = extentToWebMercator(extent);
  return (box.xmax - box.xmin) / (box.ymax - box.ymin);
}

/**
 * Encuadre del panel. **El contenedor toma la proporción de la extensión** (`mercatorAspect`):
 * con otra proporción la vista la centra dejando franjas vacías, y la península se veía
 * desplazada arriba a la derecha. Península, Baleares, Ceuta y Melilla, con océano al oeste
 * sólo hasta donde llega el recuadro de Canarias (abajo a la izquierda, donde no hay nada
 * dibujado: Portugal no está en la capa). El recuadro no puede tapar la costa de Huelva
 * (−7,4°). La franja de atribución se reserva con `padding` en la vista, no aquí.
 */
export const STATS_MAP_EXTENT = { xmin: -12.6, ymin: 34.75, xmax: 4.5, ymax: 43.9 };
export const STATS_CANARIAS_EXTENT = { xmin: -18.25, ymin: 27.55, xmax: -13.35, ymax: 29.5 };
/** Ancho del recuadro de Canarias respecto al mapa: hasta −7,6°, antes de Huelva. */
export const STATS_INSET_WIDTH = 0.29;

/** Provincias que a esta escala son un punto: se marcan aparte para que existan en el mapa. */
export const POINT_PROVINCES = new Set(["ceuta", "melilla"]);

function ringArea(ring) {
  let area = 0;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
    area += ring[previous][0] * ring[index][1] - ring[index][0] * ring[previous][1];
  }
  return area / 2;
}

/**
 * Punto donde va el círculo de una provincia: el centroide de su anillo más grande. El de todos
 * los anillos caería en el mar en Baleares o en Canarias; el de la isla mayor, no.
 */
export function provinceAnchor(rings) {
  let best = null;
  let bestArea = 0;
  for (const ring of rings ?? []) {
    const area = Math.abs(ringArea(ring));
    if (area > bestArea) { best = ring; bestArea = area; }
  }
  if (!best) return null;
  const signed = ringArea(best);
  if (signed === 0) {
    const [sx, sy] = best.reduce(([ax, ay], [x, y]) => [ax + x, ay + y], [0, 0]);
    return [sx / best.length, sy / best.length];
  }
  let cx = 0;
  let cy = 0;
  for (let index = 0, previous = best.length - 1; index < best.length; previous = index, index += 1) {
    const [x0, y0] = best[previous];
    const [x1, y1] = best[index];
    const cross = x0 * y1 - x1 * y0;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  return [cx / (6 * signed), cy / (6 * signed)];
}

/**
 * Atributos de cada provincia. `counts` y `rates`: id → valor; `classOf(provinceId)` da la clase
 * de color (−1 = cero). `cls` es número, no texto: así el renderizador ordena la leyenda.
 */
export function buildProvinceAttributes(provinces, { counts, rates, classOf, selected, nameOf }) {
  return provinces.map((province, index) => ({
    ObjectID: index + 1,
    provinceId: province.provinceId,
    name: nameOf(province.provinceId),
    count: counts.get(province.provinceId) ?? 0,
    rate: rates?.get(province.provinceId) ?? null,
    cls: classOf(province.provinceId),
    selected: selected.has(province.provinceId) ? 1 : 0,
  }));
}

/** Polígonos y anclas ya proyectados, una vez por geometría. */
export function projectProvinces(provinces) {
  return provinces.map((province) => {
    const anchor = provinceAnchor(province.rings);
    return {
      provinceId: province.provinceId,
      rings: province.rings.map((ring) => ring.map(toWebMercator)),
      anchor: anchor ? toWebMercator(anchor) : null,
    };
  });
}

/**
 * Paradas del tamaño de los círculos. Un círculo comunica por **área**, y la variable visual de
 * ArcGIS interpola el **diámetro** linealmente entre paradas: con dos paradas (1 y el máximo),
 * una provincia con la cuarta parte saldría con la cuarta parte del diámetro, o sea un dieciseisavo
 * del área. Con varias paradas en raíz cuadrada, la interpolación por tramos queda a pocos
 * píxeles de lo proporcional, y la leyenda enseña esas mismas paradas.
 */
export function buildSizeStops(maxCount, { maxSize = 38, minSize = 5 } = {}) {
  if (!(maxCount > 0)) return [];
  const raw = [1, maxCount * 0.05, maxCount * 0.2, maxCount * 0.5, maxCount];
  const values = [...new Set(raw.map((value) => Math.max(1, Math.round(value))))].sort((a, b) => a - b);
  return values.map((value) => ({
    value,
    size: Math.max(minSize, Math.round(maxSize * Math.sqrt(value / maxCount) * 10) / 10),
  }));
}

/**
 * A partir de qué recuento se escribe el número dentro del círculo: las `top` mayores (y al
 * menos 3), para que los números quepan y no se pisen en el centro.
 */
export function labelThreshold(counts, { top = 8, minimum = 3 } = {}) {
  const sorted = [...counts].filter((value) => value > 0).sort((a, b) => b - a);
  if (sorted.length === 0) return Infinity;
  return Math.max(minimum, sorted[Math.min(top, sorted.length) - 1]);
}

/** Diámetro (px) de un recuento con las paradas de `buildSizeStops`, interpolando como ArcGIS. */
export function sizeForCount(count, stops) {
  if (!(count > 0) || stops.length === 0) return 0;
  if (count <= stops[0].value) return stops[0].size;
  for (let index = 1; index < stops.length; index += 1) {
    const low = stops[index - 1];
    const high = stops[index];
    if (count <= high.value) return low.size + ((count - low.value) / (high.value - low.value)) * (high.size - low.size);
  }
  return stops.at(-1).size;
}

/** Punto dentro de un polígono de varios anillos (par-impar: los huecos quedan fuera). */
export function pointInRings([x, y], rings) {
  let inside = false;
  for (const ring of rings) {
    for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
      const [xi, yi] = ring[index];
      const [xj, yj] = ring[previous];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/**
 * Provincia bajo el puntero, sin `hitTest`: con WebGL por software (y en móviles modestos) el
 * `hitTest` tardaba segundos, y el tooltip llegaba cuando el puntero ya estaba en otra parte.
 * Primero los marcadores (`markers`: `{ provinceId, x, y, radius }` en píxeles de pantalla), el
 * más cercano si hay varios, porque un círculo grande se sale de su provincia; si no, el polígono
 * que contiene `mapPoint` (Web Mercator).
 */
export function findProvinceAt({ screen, mapPoint, markers = [], polygons = [] }) {
  let best = null;
  let bestDistance = Infinity;
  for (const marker of markers) {
    const distance = Math.hypot(screen.x - marker.x, screen.y - marker.y);
    if (distance <= marker.radius && distance < bestDistance) {
      best = marker.provinceId;
      bestDistance = distance;
    }
  }
  if (best) return best;
  if (!mapPoint) return null;
  return polygons.find((province) => pointInRings(mapPoint, province.rings))?.provinceId ?? null;
}

/**
 * Desde cuántas sedes cabe el número en el hueco de un donut (`hole` del diámetro, con las
 * paradas de `buildSizeStops`): en los pequeños se saldría y taparía el reparto.
 */
export function donutLabelFrom(stops, { hole = 0.5, minHole = 13, minSize = 14 } = {}) {
  const maxValue = stops.at(-1)?.value ?? 0;
  for (let count = 2; count <= maxValue; count += 1) {
    if (Math.max(minSize, sizeForCount(count, stops)) * hole >= minHole) return count;
  }
  return Infinity;
}

/**
 * Paradas de los donuts de sedes: las de los círculos, un 35 % mayores. Siguen siendo de área
 * proporcional entre sí; lo que se gana es sitio para el reparto y para el número del hueco
 * (con las de los círculos sólo cabía el de Madrid). Con sedes no hay leyenda de tamaño que
 * tenga que coincidir.
 */
export function venueSizeStops(stops, grow = 1.35) {
  return stops.map(({ value, size }) => ({ value, size: Math.round(size * grow * 10) / 10 }));
}
