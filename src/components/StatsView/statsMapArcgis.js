import ArcGISMap from "@arcgis/core/Map";
import Graphic from "@arcgis/core/Graphic";
import FeatureLayer from "@arcgis/core/layers/FeatureLayer";
import { POINT_PROVINCES } from "../../lib/statsMapLayers.js";
import { CHOROPLETH_ZERO, OUTSIDE_ZONE_CLASS, VENUE_GROUPS } from "./statsMapColors.js";

/**
 * Capas y estilos del mapa del territorio, compartidos por el panel (`StatsMap.jsx`) y la
 * infografía (`statsMapImage.js`): con dos copias, la imagen acabaría pintando otra cosa que el
 * panel del que sale.
 */
export const SR = { wkid: 102100 };
export const MAP_INK = "#1f2a37";
export const CIRCLE_FILL = "#1b64be";
export const NEUTRAL_FILL = "#e6ebf2";
const ATTRIBUTION = "IGN · Esri España";
/** Los tamaños se calculan en píxeles y ArcGIS los lee en puntos. */
const PX_TO_PT = 0.75;

const FIELDS = [
  { name: "ObjectID", type: "oid" },
  { name: "provinceId", type: "string" },
  { name: "name", type: "string" },
  { name: "count", type: "integer" },
  { name: "rate", type: "double" },
  { name: "cls", type: "integer" },
  { name: "selected", type: "integer" },
];

/** Sedes: un 0/1 por grupo, que el agrupado suma para repartir el donut. */
const venueField = (id) => `v_${id}`;
const VENUE_FIELDS = [
  { name: "ObjectID", type: "oid" },
  { name: "name", type: "string" },
  { name: "grp", type: "string" },
  ...VENUE_GROUPS.map(({ id }) => ({ name: venueField(id), type: "integer" })),
];

/** Sedes (`buildVenuePoints`) como entidades de la capa de sedes. */
export function venueGraphics(points) {
  return points.map(({ lon, lat, grp, name }, index) => new Graphic({
    geometry: { type: "point", longitude: lon, latitude: lat },
    attributes: {
      ObjectID: index + 1,
      name,
      grp,
      ...Object.fromEntries(VENUE_GROUPS.map(({ id }) => [venueField(id), id === grp ? 1 : 0])),
    },
  }));
}

function clientLayer(options) {
  return new FeatureLayer({
    source: [],
    objectIdField: "ObjectID",
    fields: FIELDS,
    spatialReference: SR,
    popupEnabled: false,
    copyright: ATTRIBUTION,
    ...options,
  });
}

export function hexAlpha(hex, alpha) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255, alpha];
}

function fill(color, outline = [255, 255, 255, 1], style = "solid") {
  return { type: "simple-fill", style, color, outline: { color: outline, width: 0.6 } };
}

function square(color, size) {
  return { type: "simple-marker", style: "square", size, color, outline: { color: MAP_INK, width: 0.75 } };
}

/**
 * Mapa y capas a partir de los contornos proyectados (`projectProvinces`). Con `attributes`, las
 * entidades nacen con sus valores (la imagen, que se pinta una vez); sin ellos, se rellenan
 * después con `updateStatsMapAttributes` (el panel, que cambia con cada filtro).
 */
export function createStatsMapLayers(geometry, attributes = null) {
  const byProvince = new Map((attributes ?? []).map((row) => [row.provinceId, row]));
  const attributesOf = (provinceId, index) => ({ ...byProvince.get(provinceId), ObjectID: index + 1, provinceId });
  const polygons = geometry.filter((province) => province.rings.length > 0);
  const polygonGraphics = polygons.map((province, index) => new Graphic({
    geometry: { type: "polygon", rings: province.rings, spatialReference: SR },
    attributes: attributesOf(province.provinceId, index),
  }));
  const pointGraphics = geometry.filter((province) => province.anchor).map((province, index) => new Graphic({
    geometry: { type: "point", x: province.anchor[0], y: province.anchor[1], spatialReference: SR },
    attributes: attributesOf(province.provinceId, index),
  }));

  const provinces = clientLayer({ geometryType: "polygon", source: polygonGraphics, title: "" });
  const outline = clientLayer({
    geometryType: "polygon",
    source: polygonGraphics.map((graphic) => graphic.clone()),
    definitionExpression: "selected = 1",
    legendEnabled: false,
    renderer: { type: "simple", symbol: { type: "simple-fill", color: [0, 0, 0, 0], outline: { color: MAP_INK, width: 2 } } },
  });
  const circles = clientLayer({ geometryType: "point", source: pointGraphics, definitionExpression: "count > 0", title: "" });
  const dots = clientLayer({
    geometryType: "point",
    source: pointGraphics.filter((graphic) => POINT_PROVINCES.has(graphic.attributes.provinceId)).map((graphic) => graphic.clone()),
    legendEnabled: false,
  });
  const venues = new FeatureLayer({
    source: [],
    objectIdField: "ObjectID",
    fields: VENUE_FIELDS,
    geometryType: "point",
    spatialReference: { wkid: 4326 },
    popupEnabled: false,
    visible: false,
    legendEnabled: false,
    copyright: ATTRIBUTION,
  });
  const map = new ArcGISMap({ layers: [provinces, outline, dots, venues, circles] });
  return { map, layers: { provinces, outline, circles, dots, venues }, polygons };
}

export function updateStatsMapAttributes(layers, attributes) {
  const byProvince = new Map(attributes.map((row) => [row.provinceId, row]));
  const update = (layer) => layer.queryFeatures({ where: "1=1", outFields: ["ObjectID", "provinceId"], returnGeometry: false })
    .then(({ features }) => layer.applyEdits({
      updateFeatures: features.map((feature) => {
        const { ObjectID, provinceId } = feature.attributes;
        return new Graphic({ attributes: { ...byProvince.get(provinceId), ObjectID, provinceId } });
      }),
    }));
  return Promise.all(["provinces", "outline", "circles", "dots"].map((key) => update(layers[key])));
}

/**
 * Renderizadores, etiquetas y efecto.
 *
 * - Por número, círculos de área proporcional sobre provincias en gris; por habitante o frente a
 *   la media (`byRate`), coropleta con `classes` (`mapColorClasses`) y los círculos en hueco.
 * - `stops` en píxeles (`buildSizeStops`). `threshold`: desde qué recuento se escribe el número.
 * - `labels: false` en la imagen: allí los números y los nombres van en vectorial encima.
 * - Con algo seleccionado, el resto se atenúa.
 */
export function styleStatsMapLayers(layers, { byRate, classes = [], stops, threshold, selectedCount, locale, titles = {}, labels = true, markerSize = 8, circleColor = CIRCLE_FILL, formatSize = null }) {
  const number = new Intl.NumberFormat(locale);
  // Fuera de la zona va en blanco y sin muestra va rayado: los dos necesitan contorno gris
  // (el rayado, para que «sin muestra» no se lea como otro gris).
  const classInfos = classes.map(({ value, label, color, pattern }) => ({
    value,
    label,
    symbol: value === OUTSIDE_ZONE_CLASS ? fill(color, "#c9d3e0")
      : pattern === "hatch" ? fill(color, "#c9d3e0", "backward-diagonal")
        : fill(color),
  }));
  layers.provinces.renderer = byRate
    ? { type: "unique-value", field: "cls", uniqueValueInfos: classInfos, legendOptions: { title: " " } }
    : { type: "simple", symbol: fill(NEUTRAL_FILL), legendOptions: { title: " " } };
  layers.provinces.legendEnabled = byRate;
  // La tarjeta de la leyenda pinta siempre el título de la capa: el texto útil va ahí.
  if (titles.rate) layers.provinces.title = titles.rate;
  if (titles.count) layers.circles.title = titles.count;

  layers.circles.renderer = {
    type: "simple",
    symbol: byRate
      ? { type: "simple-marker", style: "circle", color: [255, 255, 255, 0.3], outline: { color: MAP_INK, width: 1.25 } }
      : { type: "simple-marker", style: "circle", color: hexAlpha(circleColor, 0.78), outline: { color: [255, 255, 255, 0.95], width: 1 } },
    visualVariables: stops.length ? [{
      type: "size",
      field: "count",
      stops: stops.map(({ value, size }) => ({ value, size: size * PX_TO_PT, label: formatSize ? formatSize(value) : number.format(value) })),
      legendOptions: { title: " " },
    }] : [],
  };
  layers.circles.orderBy = [{ field: "count", order: "descending" }];
  layers.circles.labelingInfo = labels && Number.isFinite(threshold) ? [{
    where: `count >= ${threshold}`,
    labelPlacement: "center-center",
    labelExpressionInfo: { expression: "Text($feature.count, '#,###')" },
    symbol: {
      type: "text",
      color: byRate ? MAP_INK : "#ffffff",
      haloColor: byRate ? [255, 255, 255, 0.9] : hexAlpha(CIRCLE_FILL, 0.9),
      haloSize: 1,
      font: { size: 10, weight: "bold", family: "sans-serif" },
    },
  }] : [];

  const markerPt = markerSize * PX_TO_PT;
  layers.dots.renderer = byRate
    ? {
        type: "unique-value",
        field: "cls",
        uniqueValueInfos: classInfos.map((info) => ({ ...info, symbol: square(info.symbol.color, markerPt) })),
        defaultSymbol: square(CHOROPLETH_ZERO, markerPt),
      }
    : { type: "simple", symbol: square(NEUTRAL_FILL, markerPt) };
  layers.dots.labelingInfo = labels ? [{
    labelPlacement: "center-right",
    labelExpressionInfo: { expression: "$feature.name" },
    symbol: { type: "text", color: "#4a5a70", haloColor: [255, 255, 255, 0.9], haloSize: 1, font: { size: 9, family: "sans-serif" } },
  }] : [];

  const effect = selectedCount > 0 ? { filter: { where: "selected = 1" }, excludedEffect: "opacity(45%)" } : null;
  layers.provinces.featureEffect = effect;
  layers.circles.featureEffect = effect;
  layers.dots.featureEffect = effect;
}

/**
 * Sedes agrupadas en donuts por tipo (`VENUE_GROUPS`), con área proporcional al número de sedes
 * (`stops` de `venueSizeStops`). Una sede suelta es un punto de su color. El número va en el hueco, y sólo desde
 * `labelFrom` sedes: en los pequeños no cabe.
 * - `minSize` en píxeles: por debajo, un donut deja de leerse como reparto.
 * - `labels: false` en la imagen, donde el texto va aparte.
 */
export function styleVenueLayer(layer, { stops, groupLabels, title, minSize = 14, labelFrom = Infinity, labels = true, labelSize = 12, pointSize = 6 }) {
  layer.title = title ?? "";
  layer.legendEnabled = true;
  layer.renderer = {
    type: "unique-value",
    field: "grp",
    uniqueValueInfos: VENUE_GROUPS.map(({ id, color }) => ({
      value: id,
      label: groupLabels[id],
      symbol: { type: "simple-marker", size: pointSize * PX_TO_PT, color, outline: { color: [255, 255, 255, 0.95], width: 0.75 } },
    })),
    legendOptions: { title: " " },
  };
  const sizeStops = stops.map(({ value, size }) => ({ value, size: Math.max(minSize, size) * PX_TO_PT }));
  layer.featureReduction = {
    type: "cluster",
    clusterRadius: `${Math.round(minSize * 1.6)}px`,
    clusterMinSize: `${minSize}px`,
    clusterMaxSize: `${Math.max(minSize, stops.at(-1)?.size ?? minSize)}px`,
    popupEnabled: false,
    fields: VENUE_GROUPS.map(({ id }) => ({ name: `n_${id}`, onStatisticField: venueField(id), statisticType: "sum" })),
    renderer: {
      type: "pie-chart",
      holePercentage: 0.5,
      size: minSize * PX_TO_PT,
      backgroundFillSymbol: { type: "simple-fill", color: [255, 255, 255, 1], outline: { color: [255, 255, 255, 1], width: 1 } },
      outline: { color: [255, 255, 255, 1], width: 0.75 },
      attributes: VENUE_GROUPS.map(({ id, color }) => ({ field: `n_${id}`, color, label: groupLabels[id] })),
      visualVariables: sizeStops.length ? [{ type: "size", field: "cluster_count", stops: sizeStops, legendOptions: { showLegend: false } }] : [],
      legendOptions: { title: " " },
    },
    labelingInfo: labels && Number.isFinite(labelFrom) ? [{
      where: `cluster_count >= ${labelFrom}`,
      labelPlacement: "center-center",
      labelExpressionInfo: { expression: "Text($feature.cluster_count, '#,###')" },
      symbol: { type: "text", color: MAP_INK, font: { size: labelSize * PX_TO_PT, weight: "bold", family: "sans-serif" } },
    }] : [],
  };
}
