import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Point from "@arcgis/core/geometry/Point";
import "@arcgis/map-components/components/arcgis-map";
import { parseProvinceGeometry } from "../../lib/infographicMap.js";
import {
  buildProvinceAttributes,
  buildSizeStops,
  donutLabelFrom,
  venueSizeStops,
  extentToWebMercator,
  findProvinceAt,
  labelThreshold,
  mercatorAspect,
  POINT_PROVINCES,
  projectProvinces,
  sizeForCount,
  STATS_CANARIAS_EXTENT,
  STATS_INSET_WIDTH,
  STATS_MAP_EXTENT,
} from "../../lib/statsMapLayers.js";
import { provinceLabel } from "../../lib/spainRegions.js";
import { loadProvinceGeometry } from "./provinceGeometry.js";
import { CIRCLE_FILL, createStatsMapLayers, MAP_INK, SR, styleStatsMapLayers, styleVenueLayer, updateStatsMapAttributes, venueGraphics } from "./statsMapArcgis.js";
import { buildVenuePoints, VENUE_GROUPS } from "./statsMapColors.js";

/** Alto de la franja de atribución: la vista encuadra por encima, y el recuadro también. */
const ATTRIBUTION_HEIGHT = 18;
/** Lado del marcador de Ceuta y Melilla, en píxeles. */
const MARKER_SIZE = 10;

/**
 * Una vista que sólo se mira: sin zoom ni arrastre. Para moverse está la vista de mapa del
 * directorio, a la que lleva el botón del panel. Se bloquea con la navegación de la vista, no
 * cortando eventos: con `stopPropagation` sobre `drag` el clic dejaba de llegar.
 */
function lockNavigation(view) {
  view.navigation.actionMap = { dragPrimary: "none", dragSecondary: "none", dragTertiary: "none", mouseWheel: "none" };
  view.navigation.browserTouchPanEnabled = false;
  view.navigation.momentumEnabled = false;
  view.navigation.mouseWheelZoomEnabled = false;
  view.constraints = { snapToZoom: false, rotationEnabled: false };
}

/**
 * Mapa del territorio sobre dos `<arcgis-map>` que comparten un mapa (Canarias en recuadro).
 *
 * - **Por número**: círculos proporcionales (área ∝ recuento) sobre provincias en gris. Pintar
 *   un recuento como coropleta hace que pese la superficie: Badajoz parecería más que Madrid.
 * - **Por habitante**: coropleta de la tasa (mismas clases y etiquetas que antes) y, encima, los
 *   círculos del recuento en hueco: una tasa alta con un círculo pequeño es una provincia
 *   pequeña donde una comunidad mueve mucho la cifra.
 * - Ceuta y Melilla son un punto a esta escala: llevan marcador y nombre propios.
 * - Lo filtrado lleva contorno oscuro, y el resto se atenúa (`featureEffect`).
 */
export function StatsMap({ counts, rates, colorClasses, classOf, legendTitle, selected, ineIndex, communities = [], showVenues = false, countTitle = null, circleColor = null, sizeMax = null, formatSize = null, showLegend = true, labels = true, onScale = null, describe, onToggleProvince, locale }) {
  const byRate = Boolean(colorClasses);
  const { t } = useTranslation();
  const mainRef = useRef(null);
  const insetRef = useRef(null);
  const layersRef = useRef(null);
  /** Marcadores pintados (`{ provinceId, anchor, radius }`): lo que se puede pulsar fuera del polígono. */
  const markersRef = useRef([]);
  const [geometry, setGeometry] = useState(null);
  const [ready, setReady] = useState(false);
  const [tooltip, setTooltip] = useState(null);
  const [width, setWidth] = useState(0);
  const [failed, setFailed] = useState(false);
  const [legendStops, setLegendStops] = useState([]);

  const toggleRef = useRef(onToggleProvince);
  useLayoutEffect(() => { toggleRef.current = onToggleProvince; });
  const onScaleRef = useRef(onScale);
  useLayoutEffect(() => { onScaleRef.current = onScale; });

  // Contornos: los mismos simplificados que usa la infografía (~58 KB, una vez por sesión).
  useEffect(() => {
    let cancelled = false;
    loadProvinceGeometry()
      .then((json) => { if (!cancelled) setGeometry(projectProvinces(parseProvinceGeometry(json, ineIndex))); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [ineIndex]);

  // Mapa, capas y vistas: una vez que hay contornos.
  useEffect(() => {
    const mainEl = mainRef.current;
    const insetEl = insetRef.current;
    if (!geometry || !mainEl || !insetEl) return undefined;

    const { map, layers, polygons } = createStatsMapLayers(geometry);
    layersRef.current = layers;

    let disposed = false;
    const fit = (el, box) => el.goTo(extentToWebMercator(box), { animate: false }).catch(() => {});
    const setup = (el, box) => {
      el.map = map;
      el.spatialReference = SR;
      el.background = { color: [0, 0, 0, 0] };
      el.popupDisabled = true;
      el.extent = extentToWebMercator(box);
      if (el === mainEl) el.padding = { bottom: ATTRIBUTION_HEIGHT };
      return el.viewOnReady().then(() => {
        if (disposed) return;
        lockNavigation(el.view);
        fit(el, box);
      });
    };
    Promise.all([setup(mainEl, STATS_MAP_EXTENT), setup(insetEl, STATS_CANARIAS_EXTENT)])
      .then(() => { if (!disposed) setReady(true); })
      .catch(() => { if (!disposed) setFailed(true); });

    // Una vista conserva escala, no extensión: al cambiar de ancho se reencuadra.
    const observer = new ResizeObserver(() => {
      setWidth(mainEl.clientWidth);
      if (mainEl.ready) fit(mainEl, STATS_MAP_EXTENT);
      if (insetEl.ready) fit(insetEl, STATS_CANARIAS_EXTENT);
    });
    observer.observe(mainEl);

    // Sin `hitTest`: la provincia se calcula aquí (ver `findProvinceAt`).
    const provinceAt = (el, event) => {
      if (!el.ready) return null;
      const mapPoint = el.toMap({ x: event.x, y: event.y });
      const markers = [];
      for (const { provinceId, anchor, radius } of markersRef.current) {
        const screen = el.toScreen(new Point({ x: anchor[0], y: anchor[1], spatialReference: SR }));
        if (screen) markers.push({ provinceId, x: screen.x, y: screen.y, radius });
      }
      return findProvinceAt({
        screen: { x: event.x, y: event.y },
        mapPoint: mapPoint ? [mapPoint.x, mapPoint.y] : null,
        markers,
        polygons,
      });
    };

    const listeners = [];
    const listen = (el, type, handler) => {
      el.addEventListener(type, handler);
      listeners.push(() => el.removeEventListener(type, handler));
    };
    for (const el of [mainEl, insetEl]) {
      let frame = 0;
      listen(el, "arcgisViewPointerMove", ({ detail }) => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          const provinceId = provinceAt(el, detail);
          const box = el.getBoundingClientRect();
          const parent = mainEl.parentElement?.getBoundingClientRect();
          setTooltip(provinceId && parent
            ? { provinceId, x: box.left - parent.left + detail.x, y: box.top - parent.top + detail.y }
            : null);
          el.style.cursor = provinceId ? "pointer" : "default";
        });
      });
      listen(el, "arcgisViewPointerLeave", () => setTooltip(null));
      for (const type of ["arcgisViewDoubleClick", "arcgisViewKeyDown"]) {
        listen(el, type, ({ detail }) => detail.stopPropagation());
      }
      // El clic se arma con `pointer-down` + `pointer-up`: con la navegación bloqueada, la vista
      // no emite `click`. Poco desplazamiento y poco tiempo es un clic o un toque; lo demás es
      // alguien intentando arrastrar.
      let down = null;
      listen(el, "arcgisViewPointerDown", ({ detail }) => {
        if (detail.button !== 0) return;
        down = { x: detail.x, y: detail.y, at: Date.now(), province: provinceAt(el, detail) };
      });
      listen(el, "arcgisViewPointerUp", ({ detail }) => {
        const start = down;
        down = null;
        if (!start || Math.hypot(detail.x - start.x, detail.y - start.y) > 6 || Date.now() - start.at > 800) return;
        const provinceId = start.province;
        if (provinceId) toggleRef.current(provinceId);
      });
    }

    return () => {
      disposed = true;
      observer.disconnect();
      listeners.forEach((remove) => remove());
      layersRef.current = null;
      setReady(false);
      map.destroy();
    };
  }, [geometry]);

  // Atributos: recuento, tasa, clase y selección de cada provincia.
  const attributes = useMemo(() => {
    if (!geometry) return null;
    return buildProvinceAttributes(geometry, {
      counts,
      rates,
      classOf: (provinceId) => (byRate ? classOf(provinceId) : -1),
      selected,
      nameOf: (provinceId) => provinceLabel(provinceId, locale),
    });
  }, [geometry, counts, rates, classOf, byRate, selected, locale]);

  useEffect(() => {
    const layers = layersRef.current;
    if (!ready || !layers || !attributes) return;
    updateStatsMapAttributes(layers, attributes).catch(() => {});
  }, [ready, attributes]);

  // Renderizadores, etiquetas y efecto: dependen de la lectura, las clases y el máximo.
  useEffect(() => {
    const layers = layersRef.current;
    if (!ready || !layers || !attributes) return;
    // `sizeMax`: el máximo común a varios mapas (al comparar grupos), para que un círculo mida
    // lo mismo en todos.
    const maxCount = sizeMax ?? Math.max(0, ...attributes.map((row) => row.count));
    // El círculo mayor, a un 7 % del ancho: 38 px en escritorio eran media Castilla en un móvil.
    const stops = buildSizeStops(maxCount, { maxSize: Math.min(40, Math.max(20, (width || 540) * 0.07)) });
    const threshold = labels ? labelThreshold(attributes.map((row) => row.count)) : Infinity;
    const anchors = new Map(geometry.filter((province) => province.anchor).map((province) => [province.provinceId, province.anchor]));
    markersRef.current = attributes.flatMap(({ provinceId, count }) => {
      const anchor = anchors.get(provinceId);
      if (!anchor) return [];
      // Con las sedes no hay círculos: sólo Ceuta y Melilla siguen siendo un punto pulsable.
      const circle = showVenues ? 0 : sizeForCount(count, stops) / 2 + 2;
      const radius = Math.max(POINT_PROVINCES.has(provinceId) ? MARKER_SIZE : 0, circle);
      return radius > 2 ? [{ provinceId, anchor, radius }] : [];
    });
    styleStatsMapLayers(layers, {
      byRate, classes: colorClasses ?? [], stops, threshold, locale,
      selectedCount: selected.size,
      markerSize: MARKER_SIZE,
      titles: { rate: legendTitle, count: countTitle ?? t("stats.map.legend.count") },
      circleColor: circleColor ?? undefined,
      formatSize: formatSize ?? undefined,
    });
    onScaleRef.current?.(stops);
    setLegendStops((previous) => (JSON.stringify(previous) === JSON.stringify(stops) ? previous : stops));
    // Sedes por tipo: los donuts sustituyen a los círculos del recuento (dos símbolos
    // proporcionales a la vez no se leen). Misma escala de área que los círculos.
    layers.circles.visible = !showVenues;
    layers.dots.visible = !showVenues;
    layers.venues.visible = showVenues;
    if (showVenues) {
      const donutStops = venueSizeStops(stops);
      styleVenueLayer(layers.venues, {
        stops: donutStops,
        labelFrom: donutLabelFrom(donutStops),
        title: t("stats.map.legend.venues"),
        groupLabels: Object.fromEntries(VENUE_GROUPS.map(({ id }) => [id, t(`stats.map.venueGroup.${id}`)])),
      });
    }
  }, [ready, geometry, attributes, colorClasses, legendTitle, countTitle, byRate, selected, locale, t, width, showVenues, circleColor, sizeMax, formatSize, labels]);

  // Sedes: las mismas que pinta el visor del mapa (sólo las que tienen coordenadas).
  useEffect(() => {
    const layers = layersRef.current;
    if (!ready || !layers) return undefined;
    if (!showVenues) return undefined;
    let cancelled = false;
    const graphics = venueGraphics(buildVenuePoints(communities));
    layers.venues.queryFeatures().then((current) => {
      if (cancelled) return;
      layers.venues.applyEdits({ deleteFeatures: current.features, addFeatures: graphics });
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [ready, communities, showVenues]);

  // Leyenda propia, vertical y compacta, dentro del mapa abajo a la derecha (en el mar): debajo,
  // en tarjetas, alargaba la figura y separaba la clave de lo que explica; la de ArcGIS dentro
  // del mapa tapaba media costa mediterránea (sus círculos van a tamaño real y no se reducen).
  // Usa las mismas clases y paradas que recibe ArcGIS. Va debajo en un mapa estrecho y con
  // clases de color (cinco o siete filas taparían media España), en bloques lado a lado.
  const narrowLegend = (width > 0 && width < 500) || (byRate && colorClasses?.length > 0);
  const legend = showLegend && (
    <StatsMapLegend inside={!narrowLegend} bottom={ATTRIBUTION_HEIGHT + 6}
      classes={byRate ? colorClasses : null} classTitle={legendTitle}
      stops={showVenues ? [] : legendStops} sizeTitle={countTitle ?? t("stats.map.legend.count")}
      hollow={byRate} circleColor={circleColor ?? CIRCLE_FILL} formatSize={formatSize}
      venues={showVenues ? VENUE_GROUPS.map(({ id, color }) => ({ id, color, label: t(`stats.map.venueGroup.${id}`) })) : null}
      venuesTitle={t("stats.map.legend.venues")} locale={locale} />
  );

  const insetHeight = (STATS_INSET_WIDTH * mercatorAspect(STATS_MAP_EXTENT)) / mercatorAspect(STATS_CANARIAS_EXTENT);

  return (
    <>
      <div className="stats-map" style={{ aspectRatio: String(mercatorAspect(STATS_MAP_EXTENT)) }}>
        <arcgis-map ref={mainRef} class="stats-map-main" role="img" aria-label={t("stats.map.ariaLabel")} />
        <div className="stats-map-inset" aria-hidden="true"
          style={{ width: `${STATS_INSET_WIDTH * 100}%`, height: `${insetHeight * 100}%`, bottom: ATTRIBUTION_HEIGHT }}>
          <arcgis-map ref={insetRef} class="stats-map-inset-view" hide-attribution />
        </div>
        {tooltip && (
          <div className="stats-map-tooltip" style={{ left: tooltip.x, top: tooltip.y }} aria-hidden="true">
            {describe(tooltip.provinceId)}
          </div>
        )}
        {failed && <p className="stats-map-error">{t("stats.map.error")}</p>}
        {!narrowLegend && legend}
      </div>
      {narrowLegend && legend}
    </>
  );
}


/** Tres círculos de tamaño, como en la imagen: el mayor, el del medio y el menor. */
function pickSizeStops(stops) {
  if (!stops?.length) return [];
  const picked = [stops.at(-1), stops[Math.floor((stops.length - 1) / 2)], stops[0]];
  return picked.filter((stop, index) => picked.findIndex((other) => other.value === stop.value) === index);
}

function StatsMapLegend({ inside, bottom, classes, classTitle, stops, sizeTitle, hollow, circleColor, formatSize, venues, venuesTitle, locale }) {
  const sizes = pickSizeStops(stops);
  const number = new Intl.NumberFormat(locale);
  const widest = sizes[0]?.size ?? 0;
  if (!classes?.length && !sizes.length && !venues) return null;
  return (
    <div className={`stats-map-legend${inside ? " stats-map-legend--inside" : ""}`} style={inside ? { bottom } : undefined}>
      {venues && (
        <div className="stats-map-legend-block">
          <p className="stats-map-legend-title">{venuesTitle}</p>
          <ul>
            {venues.map(({ id, color, label }) => (
              <li key={id}><span className="stats-map-legend-swatch" style={{ background: color }} />{label}</li>
            ))}
          </ul>
        </div>
      )}
      {classes?.length > 0 && (
        <div className="stats-map-legend-block">
          <p className="stats-map-legend-title">{classTitle}</p>
          <ul>
            {classes.map(({ value, label, color, pattern }) => (
              <li key={value}>
                <span className={`stats-map-legend-swatch${pattern === "hatch" ? " stats-map-legend-swatch--hatch" : ""}`}
                  style={{ "--swatch": color }} />
                {label}
              </li>
            ))}
          </ul>
        </div>
      )}
      {sizes.length > 0 && (
        <div className="stats-map-legend-block">
          <p className="stats-map-legend-title">{sizeTitle}</p>
          <ul>
            {sizes.map(({ value, size }) => (
              <li key={value}>
                <span className="stats-map-legend-size" style={{ width: widest }}>
                  <span style={{
                    width: size, height: size,
                    background: hollow ? "rgb(255 255 255 / 30%)" : circleColor,
                    border: hollow ? `1.5px solid ${MAP_INK}` : "1px solid #fff",
                  }} />
                </span>
                {formatSize ? formatSize(value) : number.format(value)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
