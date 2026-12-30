import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  buildInfographicCharts,
  buildInfographicCompareCharts,
  buildInfographicMatrixChart,
  buildStatsShareUrl,
  CUSTOM_SIZE_LIMITS,
  INFOGRAPHIC_BLOCK_SIZES,
  INFOGRAPHIC_DESTINATIONS,
  defaultInfographicSelection,
  describeInfographicFilters,
  INFOGRAPHIC_FONT,
  INFOGRAPHIC_ROW_OPTIONS,
  infographicChartOptions,
  paginateInfographic,
  reorderAmong,
  resolveInfographicSize,
} from "../../lib/statsInfographic.js";
import { assessChartSample, domainFor, getStatsPanel } from "../../lib/statsView.js";
import { MAP_ATTRIBUTION, parseProvinceGeometry } from "../../lib/infographicMap.js";
import { loadProvinceGeometry } from "./provinceGeometry.js";
import { buildProvinceAttributes, projectProvinces } from "../../lib/statsMapLayers.js";
import { provinceLabel } from "../../lib/spainRegions.js";
import { buildIneCodeIndex, formatRate, formatRatio, RELATIVE_CLASS_KEYS } from "../../lib/population.js";
import { chartViewsFor, resolveChartView, setChartView } from "../../lib/statsChartViews.js";
import { buildTerritoryMapClasses, buildVenuePoints, RELATIVE_COLORS, segmentColor, VENUE_GROUPS } from "./statsMapColors.js";
import { SPECIALIZATION_MIN_SAMPLE } from "../../lib/topicSpecialization.js";
import { STATS_NONE } from "../../lib/directoryStats.js";
import { describeCompareInsight, GROUP_STYLES } from "../../lib/statsCompare.js";
import { buildTopicRegionMatrix } from "../../lib/topicMatrix.js";
import { StatsShareBlocks } from "./StatsShareBlocks.jsx";
import { readInfographicPrefs, writeInfographicPrefs } from "../../lib/infographicPrefs.js";

// ArcGIS sólo se descarga si alguien incluye el mapa en la imagen.
const loadMapImage = (spec) => import("./statsMapImage.js").then((m) => m.loadStatsMapImage(spec));
const mapImageKey = (spec) => JSON.stringify([spec.view, Math.round(spec.width), Math.round(spec.height), spec.render, spec.byRate, spec.selectedCount,
  spec.classes, spec.attributes.map((row) => [row.provinceId, row.count, row.cls, row.selected]),
  spec.venues?.map((v) => `${v.grp}${v.lon},${v.lat}`).join("|") ?? null]);

/**
 * Contornos de provincia para el mapa de la imagen: se piden la primera vez que alguien marca
 * "Incluir mapa", y se guardan para el resto de la visita (son los mismos siempre).
 */
function useProvinceGeometry(enabled, population) {
  const [state, setState] = useState({ status: "idle", provinces: null });
  useEffect(() => {
    if (!enabled || !population || state.provinces) return undefined;
    let cancelled = false;
    setState({ status: "loading", provinces: null });
    loadProvinceGeometry()
      .then((json) => { if (!cancelled) setState({ status: "ready", provinces: projectProvinces(parseProvinceGeometry(json, buildIneCodeIndex(population))) }); })
      .catch(() => { if (!cancelled) setState({ status: "error", provinces: null }); });
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, population]);
  return state;
}

/** Matriz del QR. La librería se carga sólo si se marca la casilla: el panel no la necesita. */
function useQrMatrix(enabled, url) {
  const [matrix, setMatrix] = useState(null);
  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    import("qrcode-generator").then(({ default: qrcode }) => {
      if (cancelled) return;
      const qr = qrcode(0, "M");
      qr.addData(url);
      qr.make();
      setMatrix({ count: qr.getModuleCount(), isDark: (row, col) => qr.isDark(row, col) });
    }).catch(() => { if (!cancelled) setMatrix(null); });
    return () => { cancelled = true; };
  }, [enabled, url]);
  return enabled ? matrix : null;
}

/** Mide con el mismo tipo de letra que la imagen, para que el texto parta donde se pintará. */
function useMeasure() {
  return useMemo(() => {
    const canvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
    const context = canvas?.getContext?.("2d");
    if (!context) return undefined;
    return (text, size, weight = 400) => {
      context.font = `${weight} ${size}px ${INFOGRAPHIC_FONT}`;
      return context.measureText(String(text)).width;
    };
  }, []);
}

function InfographicSvg({ layout, svgRef, title, mapImages, mapSpecOf }) {
  return (
    <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" width={layout.width} height={layout.height}
      viewBox={`0 0 ${layout.width} ${layout.height}`} role="img" aria-label={title}
      style={{ fontFamily: layout.font }}>
      <rect x="0" y="0" width={layout.width} height={layout.height} fill="#ffffff" />
      {layout.elements.map((element, index) => {
        if (element.type === "rect") {
          return <rect key={index} x={element.x} y={element.y} width={element.width} height={element.height} rx={element.radius} fill={element.color}
            stroke={element.stroke ?? undefined} strokeWidth={element.strokeWidth} />;
        }
        if (element.type === "path") {
          return (
            <path key={index} d={element.d} transform={element.dy || element.dx ? `translate(${element.dx ?? 0} ${element.dy ?? 0})` : undefined} fill={element.color} fillRule="evenodd"
              stroke={element.stroke ?? "none"} strokeWidth={element.strokeWidth} strokeLinejoin="round"
              shapeRendering={element.crisp ? "crispEdges" : undefined} />
          );
        }
        if (element.type === "circle") {
          return <circle key={index} cx={element.x} cy={element.y} r={element.r} fill={element.color} fillOpacity={element.opacity}
            stroke={element.stroke ?? "none"} strokeWidth={element.strokeWidth} />;
        }
        if (element.type === "image") {
          // La cartografía la pinta ArcGIS aparte; mientras llega, un fondo gris.
          const key = mapImageKey(mapSpecOf(element));
          const href = mapImages[key];
          return href
            ? <image key={index} href={href} data-map-key={key} x={element.x} y={element.y} width={element.width} height={element.height} preserveAspectRatio="none" />
            : <rect key={index} data-map-key={key} x={element.x} y={element.y} width={element.width} height={element.height} fill="#f5f7fa" />;
        }
        return (
          <text key={index} x={element.x} y={element.y} fontSize={element.size} fontWeight={element.weight}
            fill={element.color} textAnchor={element.anchor} fontFamily={layout.font}
            transform={element.rotate ? `rotate(${element.rotate} ${element.x} ${element.y})` : undefined}
            stroke={element.halo ?? undefined} strokeWidth={element.halo ? element.size * 0.18 : undefined}
            strokeLinejoin="round" paintOrder={element.halo ? "stroke" : undefined}>{element.text}</text>
        );
      })}
    </svg>
  );
}

/**
 * SVG → PNG en el navegador. Sin imágenes externas en el SVG: un canvas "manchado" no exporta. La
 * del mapa no lo es: es una captura propia, incrustada como `data:`.
 */
async function svgToPngBlob(svg, { width, height }) {
  const source = new XMLSerializer().serializeToString(svg);
  const url = URL.createObjectURL(new Blob([source], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const image = new Image();
    image.decoding = "sync";
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("svg"));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d").drawImage(image, 0, 0, width, height);
    return await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}

const SHARE_TABS = ["charts", "format", "text"];

/**
 * La imagen en grande: ajustada a la pantalla o a tamaño real (con scroll), con ← → si hay varias.
 * En la vista previa, reducida al 40 %, los números del mapa y las notas no se leen.
 */
function ShareLightbox({ page, index, total, onMove, onClose, mapImages, mapSpecOf, title }) {
  const { t } = useTranslation();
  const ref = useRef(null);
  const [actual, setActual] = useState(false);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  const onKeyDown = (event) => {
    if (event.key === "ArrowLeft" && index > 0) onMove(index - 1);
    if (event.key === "ArrowRight" && index < total - 1) onMove(index + 1);
  };
  return (
    <dialog ref={ref} className="stats-share-lightbox" aria-label={t("stats.share.enlarge")} onKeyDown={onKeyDown}
      onCancel={(event) => { event.preventDefault(); event.stopPropagation(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="stats-share-lightbox-bar">
        {total > 1 && (
          <>
            <button type="button" className="stats-share-move" onClick={() => onMove(index - 1)} disabled={index === 0} aria-label={t("stats.share.previous")}>
              <i className="fas fa-chevron-left" aria-hidden="true" />
            </button>
            <span>{t("stats.share.pageOf", { page: index + 1, total })}</span>
            <button type="button" className="stats-share-move" onClick={() => onMove(index + 1)} disabled={index === total - 1} aria-label={t("stats.share.next")}>
              <i className="fas fa-chevron-right" aria-hidden="true" />
            </button>
          </>
        )}
        <button type="button" className="button is-small is-light" onClick={() => setActual((value) => !value)}>
          {t(actual ? "stats.share.lightboxFit" : "stats.share.lightboxActual")}
        </button>
        <button type="button" className="button is-small" onClick={onClose}>{t("stats.share.lightboxClose")}</button>
      </div>
      <div className={`stats-share-lightbox-body${actual ? " stats-share-lightbox-body--actual" : ""}`}
        onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
        <InfographicSvg layout={page} mapImages={mapImages} mapSpecOf={mapSpecOf} title={title} />
      </div>
    </dialog>
  );
}

/**
 * "Compartir como imagen": eliges gráficas, barras por gráfica, título y formato, y se genera
 * un PNG con los mismos números del panel (src/lib/statsInfographic.js).
 */
export function StatsShareImage({ open, onClose, panel, metric, filters, charts, summary, reference, labelFor, locale, population, specialization = null, communities = [], initialMapMeasure = "count", views = {}, compare = null, data = null, index = null }) {
  const { t } = useTranslation();
  const dialogRef = useRef(null);
  const svgRefs = useRef([]);
  const [current, setCurrent] = useState(0);
  const [tab, setTab] = useState("charts");
  const [lightbox, setLightbox] = useState(false);
  const measure = useMeasure();
  // Comparando grupos, los bloques son las gráficas comparadas (las que el panel enseña al partir).
  const source = compare ? compare.charts : charts;
  const options = useMemo(() => infographicChartOptions(panel).filter((option) => source[option.field]), [panel, source]);
  const initialSelection = () => (compare
    ? options.filter(({ field }) => source[field].rows.filter((row) => row.value !== STATS_NONE).length >= 2).slice(0, 3).map(({ field }) => field)
    : defaultInfographicSelection(options, charts, { filters }));
  // El mapa sólo existe en los paneles con la gráfica de provincias: sus cifras son las del mapa.
  // Al comparar no se ofrece: un mapa por grupo en la imagen queda pendiente.
  const canMap = Boolean(!compare && charts.provinces && population);
  // La matriz familia × zona, sólo en el panel que la tiene (y sin comparar).
  const canMatrix = Boolean(!compare && data && index && getStatsPanel(panel).sections.some((section) => section.kind === "matrix"));
  // Orden de los bloques en la imagen: el mapa es uno más, y va primero hasta que se mueva.
  const defaultOrder = useMemo(() => [...(canMap ? ["map"] : []), ...(canMatrix ? ["matrix"] : []), ...options.map((option) => option.field)], [canMap, canMatrix, options]);
  const [order, setOrder] = useState(defaultOrder);
  const [selected, setSelected] = useState(initialSelection);
  // Otra pestaña, otras gráficas: la elección de la anterior no vale aquí. Mientras se rehace,
  // sólo se usa lo que existe en esta (`available`): con la de Explorar en Organizo, la vista caía.
  const panelKey = `${compare ? `${compare.split.field}:${compare.split.values.join()}|` : ""}${defaultOrder.join()}`;
  const [orderPanel, setOrderPanel] = useState(panelKey);
  if (orderPanel !== panelKey) {
    setOrderPanel(panelKey);
    setOrder(defaultOrder);
    setSelected(initialSelection());
  }
  const available = (id) => (id === "map" ? canMap : id === "matrix" ? canMatrix : Boolean(source[id]));
  const [blockSettings, setBlockSettings] = useState({});
  // «Ver como» de cada gráfica en la imagen: de entrada, la del panel; se cambia por bloque.
  const [chartViews, setChartViews] = useState(views);
  // Formato, barras, QR, numeración y cifra destacada se recuerdan (src/lib/infographicPrefs.js).
  const [savedPrefs] = useState(() => readInfographicPrefs());
  const [rows, setRows] = useState(savedPrefs.rows);
  // Primero dónde se comparte; eso propone los tamaños (src/lib/statsInfographic.js).
  const [destination, setDestination] = useState(savedPrefs.destination);
  const destinationFormats = INFOGRAPHIC_DESTINATIONS.find((entry) => entry.id === destination)?.formats ?? [];
  const [formatKey, setFormatKey] = useState(savedPrefs.formatKey ?? destinationFormats[0]);
  const [custom, setCustom] = useState(savedPrefs.custom);
  const format = destination === "custom" ? custom : (destinationFormats.includes(formatKey) ? formatKey : destinationFormats[0]);
  const chooseDestination = (id) => {
    setDestination(id);
    setFormatKey(INFOGRAPHIC_DESTINATIONS.find((entry) => entry.id === id)?.formats[0]);
  };
  const filterDescriptions = useMemo(() => {
    const list = new Intl.ListFormat(locale, { type: "conjunction" });
    const described = describeInfographicFilters(filters, {
      labelFor,
      categoryOf: (key) => (key === "openTo" ? t("openTo.title") : t(`resultsBar.filterLabel.${key}`, { defaultValue: key })),
      listJoin: (items) => list.format(items),
    });
    return { ...described, base: described.base || t("stats.share.anyStatus") };
  // labelFor cambia en cada render; lo que cambia la descripción son los filtros y el idioma.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, locale, t]);
  // Titular automático: la cifra y el alcance («33 comunidades tech activas en Málaga, el 8 % de
  // España»), que es verdad siempre y se entiende suelto. Con la cifra destacada, la cifra va en
  // su fila y el titular nombra sólo el tema. Se puede reescribir y volver al automático.
  const [highlight, setHighlight] = useState(savedPrefs.highlight);
  const [customTitle, setCustomTitle] = useState(null);
  const headline = useMemo(() => {
    const number = new Intl.NumberFormat(locale);
    const zone = filterDescriptions.zone || t("stats.map.spain");
    const onlyActive = (filters.status ?? []).length === 1 && String(filters.status[0]) === "active" && !(filters.id ?? []).length;
    const shareOf = reference && reference.total > 0 ? summary.total / reference.total : null;
    const percent = shareOf === null ? null
      : shareOf > 0 && shareOf < 0.01 ? `<${new Intl.NumberFormat(locale, { style: "percent" }).format(0.01)}`
        : new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(shareOf);
    const hasOthers = Boolean(filterDescriptions.others);
    const title = highlight
      ? t(onlyActive ? "stats.share.topicActive" : "stats.share.topic", { zone })
      : t(onlyActive ? "stats.share.headlineActive" : "stats.share.headline", { count: summary.total, formatted: number.format(summary.total), zone })
        // El porcentaje va en el titular sólo si lo único que recorta es la zona: con más filtros,
        // «el 2 % de España» de 10 conferencias se leería como el peso de toda la zona.
        + (percent && filterDescriptions.zone && !hasOthers ? t("stats.share.headlineShare", { percent }) : "");
    const shareLine = percent && (hasOthers || !filterDescriptions.zone) && !highlight
      ? t("stats.share.shareOfBase", { percent, total: number.format(reference.total) }) : "";
    return {
      title,
      subtitleParts: [filterDescriptions.others, shareLine, onlyActive ? "" : filterDescriptions.base].filter(Boolean),
      total: highlight ? number.format(summary.total) : null,
      totalCaption: highlight
        ? [t("stats.share.unit", { count: summary.total }), percent ? t("stats.share.ofTotal", { total: number.format(reference.total), percent }) : ""].filter(Boolean).join(" · ")
        : null,
    };
  }, [filterDescriptions, filters.status, filters.id, highlight, locale, reference, summary.total, t]);
  const defaultTitle = headline.title;
  const title = customTitle ?? defaultTitle;
  const [status, setStatus] = useState(null);
  const includeMap = selected.includes("map");
  const [mapMeasure, setMapMeasure] = useState("count");
  const [includeQr, setIncludeQr] = useState(savedPrefs.includeQr);
  const [numbered, setNumbered] = useState(savedPrefs.numbered);
  useEffect(() => {
    writeInfographicPrefs({ destination, formatKey, custom, rows, includeQr, numbered, highlight });
  }, [destination, formatKey, custom, rows, includeQr, numbered, highlight]);
  const geometry = useProvinceGeometry(includeMap && canMap, population);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      // Se reabre con lo que se esté mirando ahora, no con lo de la última vez.
      setSelected(initialSelection());
      setOrder(defaultOrder);
      setCustomTitle(null);
      // Los titulares escritos a mano hablaban de lo que se miraba entonces: se vuelve al automático.
      setBlockSettings((current) => Object.fromEntries(Object.entries(current).map(([id, settings]) => [id, { ...settings, customHeadline: undefined }])));
      setStatus(null);
      // El mapa sale con la lectura que se está mirando en el panel (se puede cambiar aquí).
      setMapMeasure(initialMapMeasure);
      setChartViews(views);
      dialog.showModal();
    }
    if (!open && dialog.open) dialog.close();
    // Sólo al abrir o cerrar: las gráficas cambian con cada filtro y no deben pisar la elección.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const url = buildStatsShareUrl({ filters, panel, metric, locale, split: compare?.split });
  const qrMatrix = useQrMatrix(includeQr, url);
  const mapChart = useMemo(() => {
    if (!includeMap || !canMap || !geometry.provinces) return null;
    const mode = mapMeasure === "specialization" && !specialization ? "count" : mapMeasure;
    const venues = mode === "venues";
    const byRate = mode !== "count" && !venues;
    const familyName = specialization
      ? new Intl.ListFormat(locale, { type: "disjunction" }).format(specialization.families.map((value) => labelFor("tagFamilies", value)))
      : "";
    const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 });
    const counts = new Map(charts.provinces.rows.map((row) => [row.value, row.count]));
    const regions = filters.regions ?? [];
    const zone = regions.length
      ? new Intl.ListFormat(locale, { type: "conjunction" }).format(regions.map((value) => labelFor("regions", value)))
      : t("stats.map.spain");
    const built = buildTerritoryMapClasses({
      mode, stats: charts.provinces, population, domain: domainFor("provinces", filters), locale,
      relativeLabel: (index) => t(`stats.map.relative.${RELATIVE_CLASS_KEYS[index]}`),
      outsideLabel: regions.length ? t("stats.map.outsideZone", { zone }) : null,
      specialization,
      smallSampleLabel: t("stats.map.smallSample", { min: SPECIALIZATION_MIN_SAMPLE }),
    });
    const { rates, reference } = built;
    const classes = built.classes ?? [];
    const classOf = (provinceId) => (byRate ? built.classOf(provinceId) : -1);
    const selectedProvinces = new Set((filters.provinces ?? []).map((value) => String(value).toLowerCase()));
    // Una sola nota de fuentes: en el apaisado cada línea es alto que el mapa pierde.
    const source = t("stats.share.mapSource", { attribution: MAP_ATTRIBUTION });
    const notes = [{ text: mode === "rate" || mode === "relative" ? `${source} ${t("stats.share.mapPopulation", { year: population.referenceDate.slice(0, 4) })}` : source }];
    if (mode === "specialization") notes.push({ text: t("stats.map.specializationNote", { min: SPECIALIZATION_MIN_SAMPLE }) });
    if (venues) notes.push({ text: t("stats.map.venuesNote") });
    if (selectedProvinces.size) notes.push({ text: t("stats.share.mapCrossNote") });
    return {
      kind: "map",
      field: "map",
      title: t(`stats.share.mapTitle.${mode}`, { family: familyName }),
      provinces: geometry.provinces,
      attributes: buildProvinceAttributes(geometry.provinces, {
        counts, rates, classOf, selected: selectedProvinces,
        nameOf: (provinceId) => provinceLabel(provinceId, locale),
      }),
      byRate,
      classes,
      selectedCount: selectedProvinces.size,
      venues,
      venuePoints: venues ? buildVenuePoints(communities) : null,
      legendTitle: venues ? t("stats.map.legend.venues") : mode === "specialization"
        ? t("stats.map.legend.specialization", { family: familyName, zone, share: percent.format(specialization.national.share ?? 0) })
        : mode === "relative" && reference?.rate != null
          ? t("stats.map.legend.relative", { zone, rate: formatRate(reference.rate, locale) })
          : t("stats.map.legend.rate"),
      legend: venues
        ? VENUE_GROUPS.map(({ id, color }) => ({ color, label: t(`stats.map.venueGroup.${id}`) }))
        : classes.map(({ color, label, pattern }) => ({ color, label, pattern })),
      sizeTitle: t("stats.map.legend.count"),
      notes,
    };
  // labelFor cambia en cada render; la zona la deciden los filtros de comunidad autónoma.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [includeMap, canMap, geometry.provinces, mapMeasure, charts.provinces, population, filters.provinces, filters.regions, locale, t, specialization, communities]);

  // Cartografía de cada imagen: la pinta ArcGIS fuera de pantalla al tamaño exacto del hueco.
  const mapSpecOf = (element) => ({
    geometry: mapChart?.provinces ?? [],
    attributes: mapChart?.attributes ?? [],
    byRate: mapChart?.byRate ?? false,
    classes: mapChart?.classes ?? [],
    selectedCount: mapChart?.selectedCount ?? 0,
    locale,
    view: element.view,
    width: element.width,
    height: element.height,
    render: element.render,
    venues: element.render?.venues ? mapChart?.venuePoints ?? null : null,
    groupLabels: Object.fromEntries(VENUE_GROUPS.map(({ id }) => [id, t(`stats.map.venueGroup.${id}`)])),
  });
  const [mapImages, setMapImages] = useState({});
  const [mapImageError, setMapImageError] = useState(false);
  const today = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(new Date());
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 });

  const notesFor = ({ field, stats }) => {
    const notes = [];
    const sample = assessChartSample(stats, field);
    if (sample.level !== "ok") {
      notes.push({
        warning: true,
        text: t(`stats.share.sample.${sample.level === "insufficient" ? "insufficient" : `low_${sample.reason}`}`, {
          known: sample.known, total: sample.total, percent: percent.format(sample.coverage),
        }),
      });
    }
    if (filters[field]?.length) notes.push({ text: t("stats.share.crossNote") });
    if (stats.missing > 0) notes.push({ text: t("stats.chart.missingLong", { count: stats.missing }) });
    if (stats.generalists > 0) notes.push({ text: t("stats.chart.generalists", { count: stats.generalists }) });
    return notes;
  };

  const includeMatrix = selected.includes("matrix");
  const matrixChart = useMemo(() => {
    if (!includeMatrix || !canMatrix) return null;
    const matrix = buildTopicRegionMatrix({ data, index, filters });
    return buildInfographicMatrixChart({
      matrix, labelFor,
      title: t("stats.matrix.title"),
      phrase: (best) => t("stats.matrix.insight", { zone: labelFor("regions", best.region), family: labelFor("tagFamilies", best.family), ratio: formatRatio(best.ratio, 1, locale) }),
      legend: RELATIVE_COLORS.map((color, position) => ({ color, label: t(`stats.map.relative.${RELATIVE_CLASS_KEYS[position]}`) })),
      weakLabel: t("stats.share.matrixWeak"),
      colorOf: (cls) => RELATIVE_COLORS[cls],
      textColorOf: (cls) => (cls === 0 || cls === 4 ? "#ffffff" : "#1f2a37"),
      notes: [{ text: t("stats.share.matrixNote", { generalists: matrix.generalists, untagged: matrix.untagged }) }],
    });
  // labelFor cambia en cada render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [includeMatrix, canMatrix, data, index, filters, locale]);

  // Lo marcado, en el orden elegido y con su tamaño. El mapa entra cuando sus contornos han llegado.
  const ordered = order.filter((id) => selected.includes(id) && available(id));
  const blocks = useMemo(() => {
    if (compare) {
      const groupLabel = (value) => labelFor(compare.split.field, value);
      return buildInfographicCompareCharts({
        fields: ordered,
        compareCharts: compare.charts, rows, locale, labelFor,
        titleFor: (field) => t(`stats.charts.${field}.title`),
        groupStyles: GROUP_STYLES,
        phrase: (chart) => {
          const insight = describeCompareInsight(chart, { labelFor, groupLabel, locale });
          return insight ? t(`stats.compare.${insight.key}`, insight.values) : null;
        },
        missingNote: (chart) => (chart.groups.some((group) => group.missing > 0)
          ? t("stats.compare.missing", { list: chart.groups.filter((group) => group.missing > 0).map((group) => `${groupLabel(group.value)} ${group.missing}`).join(" · ") })
          : null),
      }).map((block) => ({ ...block, ...blockSettings[block.field] }));
    }
    const byField = Object.fromEntries(buildInfographicCharts({
      fields: ordered.filter((id) => id !== "map" && id !== "matrix"),
      options, charts, rows, metric, locale, labelFor,
      titleFor: (field) => t(`stats.charts.${field}.title`),
      notesFor,
      colorOf: segmentColor,
      phrase: (insight) => t(`stats.insight.${insight.key}`, insight.values),
      views: chartViews,
    }).map((chart) => [chart.field, chart]));
    return ordered
      .map((id) => (id === "map" ? mapChart : id === "matrix" ? matrixChart : byField[id]))
      .filter(Boolean)
      .map((block) => ({ ...block, ...blockSettings[block.field] }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ordered.join(), charts, compare, rows, metric, locale, mapChart, matrixChart, blockSettings, chartViews]);

  // Si no cabe en una imagen, se reparte en varias del mismo formato (un carrusel).
  const paginated = useMemo(() => paginateInfographic({
    format,
    measure,
    header: {
      brand: t("stats.share.brand"),
      title: title.trim() || defaultTitle,
      // Al comparar, qué se parte va en el subtítulo: los grupos solos no dicen de qué son.
      subtitle: [compare ? t("stats.share.compareBy", { field: t(`stats.charts.${compare.split.field}.title`) }) : "", ...headline.subtitleParts].filter(Boolean).join(" · "),
      total: headline.total,
      totalCaption: headline.totalCaption,

      ...(compare ? {
        groups: compare.groups.map((group, position) => ({
          label: labelFor(compare.split.field, group.value),
          total: new Intl.NumberFormat(locale).format(group.total),
          ...GROUP_STYLES[position],
          hollow: group.sample?.level === "insufficient",
        })),
        reference: { label: t("stats.compare.reference"), total: new Intl.NumberFormat(locale).format(compare.referenceTotal ?? 0) },
        note: [
          t("stats.compare.note"),
          compare.overlap > 0 ? t("stats.compare.overlap", { count: compare.overlap }) : "",
          compare.generalistsExcluded > 0 ? t("stats.compare.generalists", { count: compare.generalistsExcluded }) : "",
        ].filter(Boolean).join(" "),
      } : {}),
    },
    footer: { source: t("stats.share.source", { date: today }), url },
    qr: qrMatrix,
    numbered,
    charts: blocks,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [format, measure, title, blocks, headline, url, qrMatrix, numbered, compare]);
  const { pages, pageOf, tooBig } = paginated;
  const mapSpecs = useMemo(() => {
    const specs = new Map();
    if (!mapChart) return specs;
    for (const page of pages) {
      for (const element of page.elements) {
        if (element.type !== "image") continue;
        const spec = mapSpecOf(element);
        specs.set(mapImageKey(spec), spec);
      }
    }
    return specs;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, mapChart, locale]);
  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setMapImageError(false);
    for (const [key, spec] of mapSpecs) {
      if (mapImages[key]) continue;
      loadMapImage(spec)
        .then((href) => { if (!cancelled) setMapImages((current) => ({ ...current, [key]: href })); })
        .catch(() => { if (!cancelled) setMapImageError(true); });
    }
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mapSpecs]);
  const layout = pages[0];
  const shown = Math.min(current, pages.length - 1);
  useEffect(() => { if (current > pages.length - 1) setCurrent(pages.length - 1); }, [current, pages.length]);

  const baseName = `${t("stats.share.fileName")}-${new Date().toISOString().slice(0, 10)}`;
  const fileNameFor = (index) => (pages.length > 1 ? `${baseName}-${index + 1}-${pages.length}.png` : `${baseName}.png`);
  const makeFile = async (index) => {
    // El mapa puede no haber llegado aún a la vista previa: se espera aquí, en una copia del SVG.
    const svg = svgRefs.current[index].cloneNode(true);
    for (const node of svg.querySelectorAll("[data-map-key]")) {
      const spec = mapSpecs.get(node.getAttribute("data-map-key"));
      if (!spec) continue;
      const image = document.createElementNS("http://www.w3.org/2000/svg", "image");
      for (const name of ["x", "y", "width", "height"]) image.setAttribute(name, node.getAttribute(name));
      image.setAttribute("preserveAspectRatio", "none");
      image.setAttribute("href", await loadMapImage(spec));
      node.replaceWith(image);
    }
    const blob = await svgToPngBlob(svg, pages[index]);
    return blob ? new File([blob], fileNameFor(index), { type: "image/png" }) : null;
  };
  const saveFile = (file) => {
    const href = URL.createObjectURL(file);
    Object.assign(document.createElement("a"), { href, download: file.name }).click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  };
  // Una descarga por imagen, en orden y con un respiro: algunos navegadores bloquean varias
  // descargas lanzadas en el mismo instante.
  const download = async (indexes) => {
    try {
      for (const [position, index] of indexes.entries()) {
        if (position > 0) await new Promise((resolve) => setTimeout(resolve, 350));
        saveFile(await makeFile(index));
      }
      setStatus(indexes.length > 1 ? "downloadedAll" : "downloaded");
    } catch {
      setStatus("error");
    }
  };
  const allIndexes = pages.map((_, index) => index);
  const canShareFiles = typeof navigator !== "undefined" && typeof navigator.canShare === "function";
  // Compartir manda todas: en el móvil es lo que abre el carrusel de Instagram o LinkedIn.
  const share = async () => {
    try {
      const files = (await Promise.all(allIndexes.map(makeFile))).filter(Boolean);
      if (!files.length || !navigator.canShare({ files })) return download(allIndexes);
      await navigator.share({ files, title: title.trim() || defaultTitle, text: url });
    } catch (error) {
      if (error?.name !== "AbortError") setStatus("error");
    }
  };
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("copied");
    } catch {
      window.open(url, "_blank", "noopener");
    }
  };
  const kindOf = (id) => options.find((option) => option.field === id)?.kind ?? "bars";
  const viewOptions = (id) => chartViewsFor(id, kindOf(id));
  const setBlock = (id, patch) => setBlockSettings((current) => ({ ...current, [id]: { ...current[id], ...patch } }));
  const blockTitle = (id) => (id === "map" ? mapChart?.title ?? t("stats.share.mapTitle.count") : id === "matrix" ? t("stats.matrix.title") : t(`stats.charts.${id}.title`));
  const nothing = ordered.length === 0;
  const size = resolveInfographicSize(format);
  const formatLabel = (key) => {
    const { width, height } = resolveInfographicSize(key);
    return t("stats.share.formatOption", { name: t(`stats.share.format.${key}`), width, height });
  };

  return (
    <dialog ref={dialogRef} className="stats-share" aria-labelledby="stats-share-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="stats-share-inner">
        <header className="stats-share-head">
          <h2 id="stats-share-title">{t("stats.share.title")}</h2>
          <button type="button" className="delete" aria-label={t("stats.share.close")} onClick={onClose} />
        </header>
        <div className="stats-share-body">
          <div className="stats-share-controls">
            <div className="stats-share-tabs" role="tablist" aria-label={t("stats.share.title")}>
              {SHARE_TABS.map((id) => (
                <button key={id} type="button" role="tab" id={`stats-share-tab-${id}`} aria-selected={tab === id}
                  aria-controls="stats-share-tabpanel" className={`stats-share-tab${tab === id ? " stats-share-tab--active" : ""}`}
                  onClick={() => setTab(id)}>
                  {t(`stats.share.tabs.${id}`)}
                </button>
              ))}
            </div>
            <div id="stats-share-tabpanel" className="stats-share-tabpanel" role="tabpanel" aria-labelledby={`stats-share-tab-${tab}`}>
              {tab === "charts" && (
                <StatsShareBlocks items={ordered} rest={order.filter((id) => available(id) && !selected.includes(id))}
                  nameOf={(id) => (id === "map" ? t("stats.share.includeMap") : blockTitle(id))}
                  flagsOf={(id, { available: offered = false } = {}) => {
                    const sample = id === "map" || id === "matrix" || compare ? { level: "ok" } : assessChartSample(charts[id], id);
                    return (
                      <>
                        {sample.level !== "ok" && <span className={`stats-share-flag stats-share-flag--${sample.level}`}>{t(`stats.share.flag.${sample.level}`)}</span>}
                        {!offered && tooBig.includes(id) && <span className="stats-share-flag stats-share-flag--insufficient">{t("stats.share.flag.dropped")}</span>}
                        {!offered && pages.length > 1 && pageOf[id] !== undefined && (
                          <button type="button" className="stats-share-flag stats-share-flag--page" onClick={() => setCurrent(pageOf[id])}
                            title={t("stats.share.goToPage", { page: pageOf[id] + 1 })}>
                            {t("stats.share.pageBadge", { page: pageOf[id] + 1 })}
                          </button>
                        )}
                      </>
                    );
                  }}
                  onAdd={(id) => {
                    setSelected((current) => [...current, id]);
                    setOrder((current) => reorderAmong(current, [...ordered, id]));
                  }}
                  onRemove={(id) => setSelected((current) => current.filter((value) => value !== id))}
                  onReorder={(sequence) => setOrder((current) => reorderAmong(current, sequence))}
                  renderSettings={(id) => {
                    const settings = blockSettings[id] ?? {};
                    const name = blockTitle(id);
                    // El titular automático (la conclusión, o el nombre si no hay) se puede reescribir.
                    const block = blocks.find((entry) => entry.field === id);
                    const autoHeadline = block?.insight ?? block?.title ?? name;
                    return (
                      <div className="stats-share-card-settings">
                        <div className="stats-share-card-headline">
                          <input className="input is-small" value={settings.customHeadline ?? ""} placeholder={autoHeadline} maxLength={90}
                            aria-label={t("stats.share.headlineLabel", { name })}
                            onChange={(event) => setBlock(id, { customHeadline: event.target.value || undefined })} />
                          {settings.customHeadline && (
                            <button type="button" className="stats-rail-clear" title={t("stats.share.titleAuto")}
                              onClick={() => setBlock(id, { customHeadline: undefined })}>↺</button>
                          )}
                        </div>
                        <div className="stats-share-sizes" role="group" aria-label={t("stats.share.sizeLabel", { name })}>
                          {Object.keys(INFOGRAPHIC_BLOCK_SIZES).map((key) => (
                            <button key={key} type="button" aria-pressed={(settings.size ?? "normal") === key}
                              className={`stats-share-size-option${(settings.size ?? "normal") === key ? " stats-share-size-option--active" : ""}`}
                              onClick={() => setBlock(id, { size: key })}>
                              {t(`stats.share.size.${key}`)}
                            </button>
                          ))}
                        </div>
                        <div className="stats-share-sizes stats-share-align" role="group" aria-label={t("stats.share.alignLabel", { name })}>
                          {["start", "center"].map((key) => {
                            const current = settings.align ?? (id === "map" ? "center" : "start");
                            return (
                              <button key={key} type="button" aria-pressed={current === key} title={t(`stats.share.align.${key}`)}
                                aria-label={t(`stats.share.align.${key}`)}
                                className={`stats-share-size-option${current === key ? " stats-share-size-option--active" : ""}`}
                                onClick={() => setBlock(id, { align: key })}>
                                <i className={`fas ${key === "center" ? "fa-align-center" : "fa-align-left"}`} aria-hidden="true" />
                              </button>
                            );
                          })}
                        </div>
                        {id !== "map" && id !== "matrix" && !compare && viewOptions(id).length > 1 && (
                          <span className="select is-small">
                            <select value={resolveChartView(chartViews, id, kindOf(id))} aria-label={t("stats.share.viewLabel", { name })}
                              onChange={(event) => setChartViews((current) => setChartView(current, id, event.target.value, kindOf(id)))}>
                              {viewOptions(id).map((view) => <option key={view} value={view}>{t(`stats.view.${view}`)}</option>)}
                            </select>
                          </span>
                        )}
                        {id === "map" && (
                          <span className="select is-small">
                            <select value={mapMeasure} aria-label={t("stats.share.mapMeasureLabel")} onChange={(event) => setMapMeasure(event.target.value)}>
                              {["count", "rate", "relative", ...(specialization ? ["specialization"] : []), "venues"].map((option) => (
                                <option key={option} value={option}>{t(`stats.share.mapMeasure.${option}`)}</option>
                              ))}
                            </select>
                          </span>
                        )}
                        {layout.columns > 1 && id !== "map" && (
                          <label className="stats-share-full" title={t("stats.share.fullWidth")}>
                            <input type="checkbox" checked={Boolean(settings.fullWidth)} onChange={(event) => setBlock(id, { fullWidth: event.target.checked })} />{" "}
                            {t("stats.share.fullWidth")}
                          </label>
                        )}
                        {id === "map" && geometry.status === "loading" && <span className="stats-share-help">{t("stats.share.mapLoading")}</span>}
                        {id === "map" && (geometry.status === "error" || mapImageError) && <span className="stats-calendar-warning" role="alert">{t("stats.share.mapError")}</span>}
                      </div>
                    );
                  }} />
              )}
              {tab === "format" && (
                <>
                  <label className="stats-share-field">
                    <span>{t("stats.share.destinationLabel")}</span>
                    <span className="select is-small">
                      <select value={destination} onChange={(event) => chooseDestination(event.target.value)}>
                        {INFOGRAPHIC_DESTINATIONS.map(({ id }) => <option key={id} value={id}>{t(`stats.share.destination.${id}`)}</option>)}
                      </select>
                    </span>
                  </label>
                  {destination === "custom" ? (
                    <fieldset className="stats-share-field">
                      <legend>{t("stats.share.customLabel")}</legend>
                      <div className="stats-share-size">
                        {["width", "height"].map((key) => (
                          <label key={key}>
                            <span>{t(`stats.share.${key}`)}</span>
                            <input className="input is-small" type="number" inputMode="numeric" min={CUSTOM_SIZE_LIMITS.min} max={CUSTOM_SIZE_LIMITS.max}
                              value={custom[key]} onChange={(event) => setCustom((current) => ({ ...current, [key]: event.target.value }))} />
                          </label>
                        ))}
                      </div>
                      <span className="stats-share-help">{t("stats.share.customHelp", { ...CUSTOM_SIZE_LIMITS, width: size.width, height: size.height })}</span>
                    </fieldset>
                  ) : (
                    <fieldset className="stats-share-field">
                      <legend>{t("stats.share.formatLabel")}</legend>
                      <ul className="stats-share-formats">
                        {destinationFormats.map((key, position) => (
                          <li key={key}>
                            <label>
                              <input type="radio" name="stats-share-format" checked={format === key} onChange={() => setFormatKey(key)} />{" "}
                              {formatLabel(key)}
                              {position === 0 && destinationFormats.length > 1 && <span className="stats-share-flag stats-share-flag--ok">{t("stats.share.recommended")}</span>}
                            </label>
                          </li>
                        ))}
                      </ul>
                      <span className="stats-share-help">{t("stats.share.formatsChange")}</span>
                    </fieldset>
                  )}
                  <label className="stats-share-field">
                    <span>{t("stats.share.rowsLabel")}</span>
                    <span className="select is-small">
                      <select value={rows} onChange={(event) => setRows(Number(event.target.value))}>
                        {INFOGRAPHIC_ROW_OPTIONS.map((value) => <option key={value} value={value}>{value}</option>)}
                      </select>
                    </span>
                  </label>
                  <label className="stats-share-field stats-share-check">
                    <span>
                      <input type="checkbox" checked={includeQr} onChange={(event) => setIncludeQr(event.target.checked)} />{" "}
                      {t("stats.share.includeQr")}
                    </span>
                    <span className="stats-share-help">{t("stats.share.qrHelp")}</span>
                  </label>
                  {pages.length > 1 && (
                    <label className="stats-share-field stats-share-check">
                      <span>
                        <input type="checkbox" checked={numbered} onChange={(event) => setNumbered(event.target.checked)} />{" "}
                        {t("stats.share.numbered", { count: pages.length })}
                      </span>
                    </label>
                  )}
                </>
              )}
              {tab === "text" && (
                <>
                  <label className="stats-share-field">
                    <span>{t("stats.share.titleLabel")}</span>
                    <input className="input is-small" value={title} maxLength={110} onChange={(event) => setCustomTitle(event.target.value)} />
                    <span className="stats-share-help">
                      {customTitle !== null
                        ? <button type="button" className="stats-rail-clear" onClick={() => setCustomTitle(null)}>↺ {t("stats.share.titleAuto")}</button>
                        : t("stats.share.titleHelp")}
                    </span>
                  </label>
                  <label className="stats-share-field stats-share-check">
                    <span>
                      <input type="checkbox" checked={highlight} onChange={(event) => setHighlight(event.target.checked)} />{" "}
                      {t("stats.share.highlight")}
                    </span>
                    <span className="stats-share-help">{t("stats.share.highlightHelp")}</span>
                  </label>
                  <p className="stats-share-help">{t("stats.share.always")}</p>
                </>
              )}
            </div>
          </div>

          <div className="stats-share-preview">
            {/* Alto de la vista previa acotado: una historia 9:16 a todo el ancho no cabría en pantalla.
                Se pintan todas las imágenes (las ocultas, para poder exportarlas) y se ve una. */}
            {/* La vista previa ocupa el alto que queda; pulsarla abre la imagen en grande. */}
            <div className="stats-share-stage">
            <div className="stats-share-canvas" style={{ "--share-ratio": layout.width / layout.height }}
              onClick={() => setLightbox(true)} title={t("stats.share.enlarge")}
              role="group" aria-roledescription={t("stats.share.carousel")} aria-label={t("stats.share.pageOf", { page: shown + 1, total: pages.length })}>
              {pages.map((page, index) => (
                <div key={index} hidden={index !== shown}>
                  <InfographicSvg layout={page} svgRef={(node) => { svgRefs.current[index] = node; }}
                    mapImages={mapImages} mapSpecOf={mapSpecOf}
                    title={`${title} · ${t("stats.share.pageOf", { page: index + 1, total: pages.length })}`} />
                </div>
              ))}
              <button type="button" className="stats-share-enlarge" onClick={(event) => { event.stopPropagation(); setLightbox(true); }}>
                <i className="fas fa-expand" aria-hidden="true" /> {t("stats.share.enlarge")}
              </button>
            </div>
            </div>
            {pages.length > 1 && (
              <div className="stats-share-pager">
                <button type="button" className="stats-share-move" onClick={() => setCurrent(shown - 1)} disabled={shown === 0}
                  aria-label={t("stats.share.previous")} title={t("stats.share.previous")}>
                  <i className="fas fa-chevron-left" aria-hidden="true" />
                </button>
                <ol className="stats-share-dots">
                  {pages.map((_, index) => (
                    <li key={index}>
                      <button type="button" className={`stats-share-dot${index === shown ? " stats-share-dot--active" : ""}`}
                        aria-current={index === shown ? "true" : undefined} onClick={() => setCurrent(index)}
                        aria-label={t("stats.share.pageOf", { page: index + 1, total: pages.length })} />
                    </li>
                  ))}
                </ol>
                <button type="button" className="stats-share-move" onClick={() => setCurrent(shown + 1)} disabled={shown === pages.length - 1}
                  aria-label={t("stats.share.next")} title={t("stats.share.next")}>
                  <i className="fas fa-chevron-right" aria-hidden="true" />
                </button>
                <span className="stats-share-pager-label" aria-live="polite">{t("stats.share.pageOf", { page: shown + 1, total: pages.length })}</span>
              </div>
            )}
            {pages.length > 1 && <p className="stats-share-help">{t("stats.share.split", { count: pages.length })}</p>}
            {tooBig.length > 0 && (
              <p className="stats-calendar-warning" role="alert">
                {t("stats.share.tooBig", { charts: new Intl.ListFormat(locale).format(tooBig.map((field) => (field === "map" ? t("stats.share.mapName") : field === "matrix" ? t("stats.matrix.title") : t(`stats.charts.${field}.title`)))) })}
              </p>
            )}
            {nothing && <p className="stats-calendar-warning">{t("stats.share.empty")}</p>}
            <div className="stats-share-actions">
              <button type="button" className="button is-link is-small" onClick={() => download(allIndexes)} disabled={nothing}>
                <span className="icon"><i className="fas fa-download" aria-hidden="true" /></span>
                <span>{pages.length > 1 ? t("stats.share.downloadAll", { count: pages.length }) : t("stats.share.download")}</span>
              </button>
              {pages.length > 1 && (
                <button type="button" className="button is-light is-small" onClick={() => download([shown])} disabled={nothing}>
                  <span>{t("stats.share.downloadThis")}</span>
                </button>
              )}
              {canShareFiles && (
                <button type="button" className="button is-light is-small" onClick={share} disabled={nothing}>
                  <span className="icon"><i className="fas fa-share-nodes" aria-hidden="true" /></span>
                  <span>{t("stats.share.share")}</span>
                </button>
              )}
              <button type="button" className="button is-light is-small" onClick={copyLink}>
                <span className="icon"><i className="fas fa-link" aria-hidden="true" /></span>
                <span>{t("stats.share.copyLink")}</span>
              </button>
              <span className="stats-share-status" role="status">{status && t(`stats.share.status.${status}`)}</span>
            </div>
          </div>
        </div>
      </div>
      {lightbox && (
        <ShareLightbox page={pages[shown]} index={shown} total={pages.length} onMove={setCurrent}
          onClose={() => setLightbox(false)} mapImages={mapImages} mapSpecOf={mapSpecOf} title={title} />
      )}
    </dialog>
  );
}
