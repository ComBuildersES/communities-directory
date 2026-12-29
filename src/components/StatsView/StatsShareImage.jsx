import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  buildInfographicCharts,
  buildStatsShareUrl,
  DEFAULT_INFOGRAPHIC_FORMAT,
  DEFAULT_INFOGRAPHIC_ROWS,
  defaultInfographicSelection,
  describeInfographicFilters,
  INFOGRAPHIC_FONT,
  INFOGRAPHIC_FORMATS,
  INFOGRAPHIC_ROW_OPTIONS,
  infographicChartOptions,
  layoutInfographic,
} from "../../lib/statsInfographic.js";
import { assessChartSample } from "../../lib/statsView.js";
import { MAP_ATTRIBUTION, parseProvinceGeometry, PROVINCE_GEOMETRY_URL } from "../../lib/infographicMap.js";
import {
  buildChoroplethBreaks,
  buildIneCodeIndex,
  classIndexFor,
  formatBreakLabel,
  formatRate,
  provincePopulation,
  ratePer100k,
} from "../../lib/population.js";
import { CHOROPLETH_COLORS, CHOROPLETH_ZERO, segmentColor } from "./statsMapColors.js";

/**
 * Contornos de provincia para el mapa de la imagen: se piden la primera vez que alguien marca
 * "Incluir mapa", y se guardan para el resto de la visita (son los mismos siempre).
 */
let geometryRequest = null;
function loadProvinceGeometry() {
  geometryRequest ??= fetch(PROVINCE_GEOMETRY_URL)
    .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
    .catch((error) => { geometryRequest = null; throw error; });
  return geometryRequest;
}

function useProvinceGeometry(enabled, population) {
  const [state, setState] = useState({ status: "idle", provinces: null });
  useEffect(() => {
    if (!enabled || !population || state.provinces) return undefined;
    let cancelled = false;
    setState({ status: "loading", provinces: null });
    loadProvinceGeometry()
      .then((json) => { if (!cancelled) setState({ status: "ready", provinces: parseProvinceGeometry(json, buildIneCodeIndex(population)) }); })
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

function InfographicSvg({ layout, svgRef, title }) {
  return (
    <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" width={layout.width} height={layout.height}
      viewBox={`0 0 ${layout.width} ${layout.height}`} role="img" aria-label={title}
      style={{ fontFamily: layout.font }}>
      <rect x="0" y="0" width={layout.width} height={layout.height} fill="#ffffff" />
      {layout.elements.map((element, index) => (element.type === "rect" ? (
        <rect key={index} x={element.x} y={element.y} width={element.width} height={element.height}
          rx={element.radius} fill={element.color} />
      ) : element.type === "path" ? (
        <path key={index} d={element.d} fill={element.color} fillRule="evenodd"
          stroke={element.stroke ?? "none"} strokeWidth={element.strokeWidth} strokeLinejoin="round"
          shapeRendering={element.crisp ? "crispEdges" : undefined} />
      ) : (
        <text key={index} x={element.x} y={element.y} fontSize={element.size} fontWeight={element.weight}
          fill={element.color} textAnchor={element.anchor} fontFamily={layout.font}>{element.text}</text>
      )))}
    </svg>
  );
}

/** SVG → PNG en el navegador. Sin imágenes externas en el SVG: un canvas "manchado" no exporta. */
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

/**
 * "Compartir como imagen": eliges gráficas, barras por gráfica, título y formato, y se genera
 * un PNG con los mismos números del panel (src/lib/statsInfographic.js).
 */
export function StatsShareImage({ open, onClose, panel, metric, filters, charts, summary, reference, labelFor, locale, population }) {
  const { t } = useTranslation();
  const dialogRef = useRef(null);
  const svgRef = useRef(null);
  const measure = useMeasure();
  const options = useMemo(() => infographicChartOptions(panel).filter((option) => charts[option.field]), [panel, charts]);
  const [selected, setSelected] = useState(() => defaultInfographicSelection(options, charts, { filters }));
  const [rows, setRows] = useState(DEFAULT_INFOGRAPHIC_ROWS);
  const [format, setFormat] = useState(DEFAULT_INFOGRAPHIC_FORMAT);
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
  const zone = filterDescriptions.zone;
  const defaultTitle = zone ? t("stats.share.titleZone", { zone }) : t("stats.share.titleAll");
  const [title, setTitle] = useState(defaultTitle);
  const [status, setStatus] = useState(null);
  // El mapa sólo existe en los paneles con la gráfica de provincias: sus cifras son las del mapa.
  const canMap = Boolean(charts.provinces && population);
  const [includeMap, setIncludeMap] = useState(false);
  const [mapMeasure, setMapMeasure] = useState("count");
  const [includeQr, setIncludeQr] = useState(false);
  const geometry = useProvinceGeometry(includeMap && canMap, population);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      // Se reabre con lo que se esté mirando ahora, no con lo de la última vez.
      setSelected(defaultInfographicSelection(options, charts, { filters }));
      setTitle(defaultTitle);
      setStatus(null);
      dialog.showModal();
    }
    if (!open && dialog.open) dialog.close();
    // Sólo al abrir o cerrar: las gráficas cambian con cada filtro y no deben pisar la elección.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const url = buildStatsShareUrl({ filters, panel, metric, locale });
  const qrMatrix = useQrMatrix(includeQr, url);
  const mapChart = useMemo(() => {
    if (!includeMap || !canMap || !geometry.provinces) return null;
    const byRate = mapMeasure === "rate";
    const values = new Map(charts.provinces.rows.map((row) => [
      row.value,
      byRate ? ratePer100k(row.count, provincePopulation(population, row.value)) ?? 0 : row.count,
    ]));
    const breaks = buildChoroplethBreaks([...values.values()]);
    const selectedProvinces = new Set((filters.provinces ?? []).map((value) => String(value).toLowerCase()));
    const zero = byRate ? formatRate(0, locale) : new Intl.NumberFormat(locale).format(0);
    // Una sola nota de fuentes: en el apaisado cada línea es alto que el mapa pierde.
    const source = t("stats.share.mapSource", { attribution: MAP_ATTRIBUTION });
    const notes = [{ text: byRate ? `${source} ${t("stats.share.mapPopulation", { year: population.referenceDate.slice(0, 4) })}` : source }];
    if (selectedProvinces.size) notes.push({ text: t("stats.share.mapCrossNote") });
    return {
      kind: "map",
      field: "map",
      title: t(`stats.share.mapTitle.${mapMeasure}`),
      provinces: geometry.provinces,
      fillOf: (provinceId) => {
        const value = values.get(provinceId) ?? 0;
        return value > 0 ? CHOROPLETH_COLORS[classIndexFor(value, breaks)] : CHOROPLETH_ZERO;
      },
      isSelected: (provinceId) => selectedProvinces.has(provinceId),
      legendTitle: t(`stats.map.legend.${mapMeasure}`),
      legend: [
        { color: CHOROPLETH_ZERO, label: zero },
        ...breaks.map((entry, position) => ({ color: CHOROPLETH_COLORS[position], label: formatBreakLabel(entry, position, { byRate, locale }) })),
      ],
      notes,
    };
  }, [includeMap, canMap, geometry.provinces, mapMeasure, charts.provinces, population, filters.provinces, locale, t]);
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
    if (stats.missing > 0) notes.push({ text: t("stats.chart.missing", { count: stats.missing }) });
    if (stats.generalists > 0) notes.push({ text: t("stats.chart.generalists", { count: stats.generalists }) });
    return notes;
  };

  const layout = useMemo(() => layoutInfographic({
    format,
    measure,
    header: {
      brand: t("stats.share.brand"),
      title: title.trim() || defaultTitle,
      subtitle: filterDescriptions.others,
      total: new Intl.NumberFormat(locale).format(summary.total),
      totalCaption: reference
        ? t("stats.share.ofBase", { total: new Intl.NumberFormat(locale).format(reference.total), percent: Math.round((summary.total / Math.max(1, reference.total)) * 100), base: filterDescriptions.base })
        : filterDescriptions.base,
    },
    footer: { source: t("stats.share.source", { date: today }), url },
    qr: qrMatrix,
    charts: [...(mapChart ? [mapChart] : []), ...buildInfographicCharts({
      fields: options.map((option) => option.field).filter((field) => selected.includes(field)),
      options, charts, rows, metric, locale, labelFor,
      titleFor: (field) => t(`stats.charts.${field}.title`),
      notesFor,
      colorOf: segmentColor,
    })],
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [format, measure, title, selected, rows, charts, metric, locale, summary, reference, filterDescriptions, url, mapChart, qrMatrix]);

  const fileName = `${t("stats.share.fileName")}-${new Date().toISOString().slice(0, 10)}.png`;
  const makeFile = async () => {
    const blob = await svgToPngBlob(svgRef.current, layout);
    return blob ? new File([blob], fileName, { type: "image/png" }) : null;
  };
  const download = async () => {
    try {
      const file = await makeFile();
      const href = URL.createObjectURL(file);
      const link = Object.assign(document.createElement("a"), { href, download: fileName });
      link.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
      setStatus("downloaded");
    } catch {
      setStatus("error");
    }
  };
  const canShareFiles = typeof navigator !== "undefined" && typeof navigator.canShare === "function";
  const share = async () => {
    try {
      const file = await makeFile();
      if (!file || !navigator.canShare({ files: [file] })) return download();
      await navigator.share({ files: [file], title: title.trim() || defaultTitle, text: url });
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
  const toggleField = (field) => setSelected((current) => (current.includes(field) ? current.filter((value) => value !== field) : [...current, field]));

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
            <label className="stats-share-field">
              <span>{t("stats.share.titleLabel")}</span>
              <input className="input is-small" value={title} maxLength={90} onChange={(event) => setTitle(event.target.value)} />
            </label>
            <fieldset className="stats-share-field">
              <legend>{t("stats.share.formatLabel")}</legend>
              <div className="stats-metric">
                {Object.keys(INFOGRAPHIC_FORMATS).map((option) => (
                  <button key={option} type="button" aria-pressed={format === option}
                    className={`stats-metric-option${format === option ? " stats-metric-option--active" : ""}`}
                    onClick={() => setFormat(option)}>
                    {t(`stats.share.format.${option}`)}
                  </button>
                ))}
              </div>
            </fieldset>
            <label className="stats-share-field">
              <span>{t("stats.share.rowsLabel")}</span>
              <span className="select is-small">
                <select value={rows} onChange={(event) => setRows(Number(event.target.value))}>
                  {INFOGRAPHIC_ROW_OPTIONS.map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </span>
            </label>
            {canMap && (
              <div className="stats-share-field">
                <label>
                  <input type="checkbox" checked={includeMap} onChange={(event) => setIncludeMap(event.target.checked)} />{" "}
                  {t("stats.share.includeMap")}
                </label>
                {includeMap && (
                  <div className="stats-metric stats-share-sub">
                    {["count", "rate"].map((option) => (
                      <button key={option} type="button" aria-pressed={mapMeasure === option}
                        className={`stats-metric-option${mapMeasure === option ? " stats-metric-option--active" : ""}`}
                        onClick={() => setMapMeasure(option)}>
                        {t(`stats.share.mapMeasure.${option}`)}
                      </button>
                    ))}
                  </div>
                )}
                {includeMap && geometry.status === "loading" && <span className="stats-share-help">{t("stats.share.mapLoading")}</span>}
                {includeMap && geometry.status === "error" && <span className="stats-calendar-warning" role="alert">{t("stats.share.mapError")}</span>}
              </div>
            )}
            <label className="stats-share-field stats-share-check">
              <span>
                <input type="checkbox" checked={includeQr} onChange={(event) => setIncludeQr(event.target.checked)} />{" "}
                {t("stats.share.includeQr")}
              </span>
              <span className="stats-share-help">{t("stats.share.qrHelp")}</span>
            </label>
            <fieldset className="stats-share-field">
              <legend>{t("stats.share.chartsLabel")}</legend>
              <ul className="stats-share-charts">
                {options.map(({ field }) => {
                  const sample = assessChartSample(charts[field], field);
                  return (
                    <li key={field}>
                      <label>
                        <input type="checkbox" checked={selected.includes(field)} onChange={() => toggleField(field)} />{" "}
                        {t(`stats.charts.${field}.title`)}
                        {sample.level !== "ok" && <span className={`stats-share-flag stats-share-flag--${sample.level}`}>{t(`stats.share.flag.${sample.level}`)}</span>}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
            <p className="stats-share-help">{t("stats.share.always")}</p>
          </div>

          <div className="stats-share-preview">
            <div className={`stats-share-canvas stats-share-canvas--${format}`}>
              <InfographicSvg layout={layout} svgRef={svgRef} title={title} />
            </div>
            {layout.overflow && (
              <p className="stats-calendar-warning" role="alert">
                {t("stats.share.overflow", { charts: new Intl.ListFormat(locale).format(layout.dropped.map((field) => (field === "map" ? t("stats.share.mapName") : t(`stats.charts.${field}.title`)))) })}
              </p>
            )}
            {selected.length === 0 && !mapChart && <p className="stats-calendar-warning">{t("stats.share.empty")}</p>}
            <div className="stats-share-actions">
              <button type="button" className="button is-link is-small" onClick={download} disabled={selected.length === 0 && !mapChart}>
                <span className="icon"><i className="fas fa-download" aria-hidden="true" /></span>
                <span>{t("stats.share.download")}</span>
              </button>
              {canShareFiles && (
                <button type="button" className="button is-light is-small" onClick={share} disabled={selected.length === 0 && !mapChart}>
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
    </dialog>
  );
}
