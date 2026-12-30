import * as reactiveUtils from "@arcgis/core/core/reactiveUtils";
import "@arcgis/map-components/components/arcgis-map";
import { extentToWebMercator, STATS_CANARIAS_EXTENT, STATS_MAP_EXTENT } from "../../lib/statsMapLayers.js";
import { donutLabelFrom, venueSizeStops } from "../../lib/statsMapLayers.js";
import { createStatsMapLayers, SR, styleStatsMapLayers, styleVenueLayer, venueGraphics } from "./statsMapArcgis.js";

const EXTENTS = { main: STATS_MAP_EXTENT, canarias: STATS_CANARIAS_EXTENT };

/**
 * Cartografía de la infografía, pintada por ArcGIS con las mismas capas y estilos que el panel.
 *
 * **Sin pixelado**: la vista se monta fuera de pantalla con el tamaño exacto del hueco de la
 * imagen (en píxeles de la imagen, no de la vista previa), y la captura se pide a ese mismo
 * tamaño. En una pantalla de densidad 2 el navegador pinta el doble y la captura reduce: sale
 * más fina, nunca ampliada. Nada se manda a un servicio de impresión: todo ocurre aquí.
 *
 * Sin etiquetas: los números y los nombres los pone la imagen en vectorial (`layoutInfographicMap`).
 */
export async function renderStatsMapImage({ geometry, attributes, byRate, classes, selectedCount, locale, view, width, height, render, venues = null, groupLabels = {} }) {
  const host = document.createElement("div");
  Object.assign(host.style, {
    position: "fixed", left: "-20000px", top: "0", width: `${Math.round(width)}px`, height: `${Math.round(height)}px`,
    pointerEvents: "none",
  });
  const el = document.createElement("arcgis-map");
  Object.assign(el.style, { display: "block", width: "100%", height: "100%" });
  host.append(el);
  document.body.append(host);
  const { map, layers } = createStatsMapLayers(geometry, attributes);
  styleStatsMapLayers(layers, {
    byRate, classes, locale, selectedCount,
    stops: render.stops, markerSize: render.markerSize, threshold: Infinity, labels: false,
  });
  if (render.venues && venues) {
    layers.circles.visible = false;
    layers.dots.visible = false;
    layers.venues.source = venueGraphics(venues);
    layers.venues.visible = true;
    const minHole = render.labelSize * 1.4;
    const donutStops = venueSizeStops(render.stops);
    styleVenueLayer(layers.venues, {
      stops: donutStops, groupLabels, minSize: render.donutMin, labelSize: render.labelSize,
      labelFrom: donutLabelFrom(donutStops, { minSize: render.donutMin, minHole }),
      pointSize: Math.max(6, render.donutMin * 0.45),
    });
  }
  try {
    el.map = map;
    el.spatialReference = SR;
    el.background = { color: [0, 0, 0, 0] };
    el.hideAttribution = true;
    el.popupDisabled = true;
    el.extent = extentToWebMercator(EXTENTS[view]);
    await el.viewOnReady();
    el.view.constraints = { snapToZoom: false, rotationEnabled: false };
    await el.goTo(extentToWebMercator(EXTENTS[view]), { animate: false });
    await reactiveUtils.whenOnce(() => !el.view.updating);
    const shot = await el.takeScreenshot({ format: "png", width: Math.round(width), height: Math.round(height) });
    return shot.dataUrl;
  } finally {
    el.map = null;
    el.destroy?.();
    host.remove();
    map.destroy();
  }
}

const cache = new Map();

/** Misma petición, misma imagen: escribir el título no vuelve a pintar el mapa. */
export function statsMapImageKey(spec) {
  return JSON.stringify([
    spec.view, Math.round(spec.width), Math.round(spec.height), spec.byRate, spec.selectedCount, spec.locale,
    spec.render, spec.classes, spec.venues?.map((v) => `${v.grp}${v.lon},${v.lat}`).join("|") ?? null,
    spec.attributes.map((row) => [row.provinceId, row.count, row.cls, row.selected]),
  ]);
}

export function loadStatsMapImage(spec) {
  const key = statsMapImageKey(spec);
  if (!cache.has(key)) {
    // Una vista WebGL por vez: varias a la vez en un móvil pueden perder el contexto.
    const previous = [...cache.values()].at(-1) ?? Promise.resolve();
    const request = previous.catch(() => {}).then(() => renderStatsMapImage(spec))
      .catch((error) => { cache.delete(key); throw error; });
    cache.set(key, request);
    if (cache.size > 12) cache.delete(cache.keys().next().value);
  }
  return cache.get(key);
}
