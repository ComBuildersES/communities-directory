import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import ArcGISMap from "@arcgis/core/Map";
import MapView from "@arcgis/core/views/MapView";
import Extent from "@arcgis/core/geometry/Extent";
import Point from "@arcgis/core/geometry/Point";
import Graphic from "@arcgis/core/Graphic";
import FeatureLayer from "@arcgis/core/layers/FeatureLayer";
import { buildMapLocations } from "../../lib/communityLocations.js";
import { classIndexFor } from "../../lib/population.js";
import { CHOROPLETH_COLORS, CHOROPLETH_ZERO } from "./statsMapColors.js";
import "../Map/Map.css";

/**
 * Capa de provincias del IGN publicada por Esri España en Living Atlas. Es la misma que usa el
 * visor del mapa (`Map.jsx`): el panel no añade ningún tercero nuevo.
 */
const PROVINCES_ITEM_ID = "503ef1cb832f4e8bb4be7fc024ad9aa2";

const OUTLINE = [255, 255, 255, 1];
const OUTLINE_SELECTED = [31, 42, 55, 1];

// Península + Baleares + Ceuta y Melilla; Canarias va en su recuadro.
// Con océano de sobra al suroeste: es donde va el recuadro, y no puede tapar Cádiz ni Huelva.
const MAIN_EXTENT = { xmin: -13.8, ymin: 33.2, xmax: 4.6, ymax: 43.9 };
const CANARIAS_EXTENT = { xmin: -18.25, ymin: 27.55, xmax: -13.35, ymax: 29.5 };

function geographicExtent(box) {
  return new Extent({ ...box, spatialReference: { wkid: 4326 } });
}

function fillSymbol(color, selected) {
  return {
    type: "simple-fill",
    color,
    outline: { color: selected ? OUTLINE_SELECTED : OUTLINE, width: selected ? 2 : 0.6 },
  };
}

/**
 * Una vista que sólo se mira: sin zoom ni arrastre. Es una coropleta y no un visor: para
 * moverse por el mapa está la vista de mapa del directorio, a la que lleva el botón del panel.
 *
 * Se bloquea con la configuración de navegación de la vista, no cortando eventos: con
 * `stopPropagation` sobre `drag` el clic dejaba de llegar.
 */
const LOCKED_NAVIGATION = {
  actionMap: { dragPrimary: "none", dragSecondary: "none", dragTertiary: "none", mouseWheel: "none" },
  browserTouchPanEnabled: false,
  momentumEnabled: false,
  mouseWheelZoomEnabled: false,
};

function lockNavigation(view) {
  view.ui.components = [];
  for (const event of ["double-click", "key-down"]) {
    view.on(event, (e) => e.stopPropagation());
  }
}

/**
 * Coropleta por provincia con Canarias en recuadro (dos `MapView` sobre el mismo mapa).
 *
 * El color sale de `values` (id de provincia → valor) con un `valueExpression` de Arcade que
 * se reescribe en cada cambio: la capa es la publicada y no se toca, sólo cómo se pinta.
 */
export function StatsMap({ values, breaks, selected, ineIndex, communities, showVenues, describe, onToggleProvince }) {
  const { t } = useTranslation();
  const mainRef = useRef(null);
  const insetRef = useRef(null);
  const layersRef = useRef(null);
  const [tooltip, setTooltip] = useState(null);
  const [failed, setFailed] = useState(false);

  const toggleRef = useRef(onToggleProvince);
  const ineIndexRef = useRef(ineIndex);
  useLayoutEffect(() => {
    toggleRef.current = onToggleProvince;
    ineIndexRef.current = ineIndex;
  });

  useEffect(() => {
    const provinces = new FeatureLayer({
      portalItem: { id: PROVINCES_ITEM_ID },
      outFields: ["CODINE_PRO", "NAMEUNIT"],
      popupEnabled: false,
    });
    const venues = new FeatureLayer({
      source: [],
      objectIdField: "ObjectID",
      fields: [{ name: "ObjectID", type: "oid" }, { name: "name", type: "string" }],
      geometryType: "point",
      spatialReference: { wkid: 4326 },
      renderer: {
        type: "simple",
        symbol: { type: "simple-marker", size: 5, color: "#f08c00", outline: { color: [255, 255, 255, 0.9], width: 0.75 } },
      },
      popupEnabled: false,
      visible: false,
    });
    const map = new ArcGISMap({ layers: [provinces, venues] });
    const common = {
      map, spatialReference: { wkid: 102100 }, popupEnabled: false,
      background: { color: [0, 0, 0, 0] }, navigation: LOCKED_NAVIGATION,
    };
    const main = new MapView({ ...common, container: mainRef.current, extent: geographicExtent(MAIN_EXTENT) });
    const inset = new MapView({ ...common, container: insetRef.current, extent: geographicExtent(CANARIAS_EXTENT) });
    lockNavigation(main);
    lockNavigation(inset);
    // Si la vista se desmonta antes de estar lista, ArcGIS rechaza su arranque con un
    // `AbortError`: es lo esperado, no un fallo que tenga que llegar a la consola.
    for (const view of [main, inset]) view.when().catch(() => {});
    // Al cambiar de tamaño, una vista conserva su escala y no su extensión: girar el móvil o
    // estrechar la ventana dejaba media España fuera. Se reencuadra cada vez.
    const fit = (view, box) => view.on("resize", () => {
      view.goTo(geographicExtent(box), { animate: false }).catch(() => {});
    });
    layersRef.current = { provinces, venues };

    const provinceAt = async (view, event) => {
      // Al desmontar, ArcGIS aborta los hitTest pendientes: no es un error que contar.
      const hit = await view.hitTest(event, { include: [provinces] }).catch(() => null);
      if (!hit) return null;
      const graphic = hit.results.find((result) => result.graphic?.layer === provinces)?.graphic;
      const code = graphic?.attributes?.CODINE_PRO;
      return code == null ? null : ineIndexRef.current.get(Number(code)) ?? null;
    };

    const handles = [fit(main, MAIN_EXTENT), fit(inset, CANARIAS_EXTENT)];
    for (const view of [main, inset]) {
      let frame = 0;
      handles.push(view.on("pointer-move", (event) => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(async () => {
          const provinceId = await provinceAt(view, event);
          const box = view.container.getBoundingClientRect();
          const parent = mainRef.current?.parentElement?.getBoundingClientRect();
          setTooltip(provinceId && parent
            ? { provinceId, x: box.left - parent.left + event.x, y: box.top - parent.top + event.y }
            : null);
          view.container.style.cursor = provinceId ? "pointer" : "default";
        });
      }));
      handles.push(view.on("pointer-leave", () => setTooltip(null)));
      // El clic se arma con `pointer-down` + `pointer-up`: con la navegación bloqueada, la vista
      // no emite `immediate-click` (comprobado). Poco desplazamiento y poco tiempo entre los dos
      // es un clic, o un toque en móvil; lo demás es alguien intentando arrastrar. La provincia
      // se busca ya al bajar, para no sumar la espera del `hitTest` a la del dedo.
      let down = null;
      handles.push(view.on("pointer-down", (event) => {
        if (event.button !== 0) return;
        down = { x: event.x, y: event.y, at: Date.now(), province: provinceAt(view, event) };
      }));
      handles.push(view.on("pointer-up", async (event) => {
        const start = down;
        down = null;
        if (!start || Math.hypot(event.x - start.x, event.y - start.y) > 6 || Date.now() - start.at > 800) return;
        const provinceId = await start.province;
        if (provinceId) toggleRef.current(provinceId);
      }));
    }

    // En desarrollo, StrictMode monta dos veces: la primera vista se destruye y su carga
    // rechaza. Eso no es un fallo del mapa, así que sólo cuenta lo que pase antes de limpiar.
    let disposed = false;
    provinces.load().catch(() => { if (!disposed) setFailed(true); });

    return () => {
      disposed = true;
      handles.forEach((handle) => handle.remove());
      main.destroy();
      inset.destroy();
      map.destroy();
      layersRef.current = null;
    };
  }, []);

  // Pintar: un valor por provincia → clase → color. Lo seleccionado lleva borde oscuro.
  const renderer = useMemo(() => {
    const classes = {};
    for (const [code, provinceId] of ineIndex.entries()) {
      const classIndex = classIndexFor(values.get(provinceId) ?? 0, breaks);
      classes[code] = `${classIndex}|${selected.has(provinceId) ? 1 : 0}`;
    }
    const uniqueValueInfos = [];
    for (const isSelected of [0, 1]) {
      uniqueValueInfos.push({ value: `-1|${isSelected}`, symbol: fillSymbol(CHOROPLETH_ZERO, isSelected) });
      breaks.forEach((_, index) => {
        uniqueValueInfos.push({ value: `${index}|${isSelected}`, symbol: fillSymbol(CHOROPLETH_COLORS[index], isSelected) });
      });
    }
    return {
      type: "unique-value",
      valueExpression: `var d = Dictionary(${JSON.stringify(JSON.stringify(classes))}); var c = Text($feature.CODINE_PRO); return IIf(HasKey(d, c), d[c], "none");`,
      uniqueValueInfos,
      defaultSymbol: { type: "simple-fill", color: [0, 0, 0, 0], outline: { color: [0, 0, 0, 0], width: 0 } },
    };
  }, [values, breaks, selected, ineIndex]);

  useEffect(() => {
    if (layersRef.current) layersRef.current.provinces.renderer = renderer;
  }, [renderer]);

  // Sedes: las mismas que pinta el visor del mapa (sólo las que tienen coordenadas).
  useEffect(() => {
    const layers = layersRef.current;
    if (!layers) return undefined;
    layers.venues.visible = showVenues;
    if (!showVenues) return undefined;
    let cancelled = false;
    const graphics = buildMapLocations(communities.filter((c) => c.displayOnMap && c.communityType !== "umbrella-org"))
      .map(({ community, location }, index) => new Graphic({
        geometry: new Point({ latitude: location.latLon.lat, longitude: location.latLon.lon }),
        attributes: { ObjectID: index + 1, name: community.name },
      }));
    layers.venues.queryFeatures().then((current) => {
      if (cancelled) return;
      layers.venues.applyEdits({ deleteFeatures: current.features, addFeatures: graphics });
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [communities, showVenues]);

  return (
    <div className="stats-map">
      <div ref={mainRef} className="stats-map-main" role="img" aria-label={t("stats.map.ariaLabel")} />
      <div className="stats-map-inset" aria-hidden="true">
        <div ref={insetRef} className="stats-map-inset-view" />
      </div>
      {tooltip && (
        <div className="stats-map-tooltip" style={{ left: tooltip.x, top: tooltip.y }} aria-hidden="true">
          {describe(tooltip.provinceId)}
        </div>
      )}
      {failed && <p className="stats-map-error">{t("stats.map.error")}</p>}
    </div>
  );
}
