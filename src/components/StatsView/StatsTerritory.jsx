import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { provinceLabel } from "../../lib/spainRegions.js";
import {
  buildIneCodeIndex,
  formatRatio,
  RELATIVE_CLASS_KEYS,
  formatRate,
  isPopulationStale,
  provincePopulation,
  ratePer100k,
  toPerCapitaRows,
} from "../../lib/population.js";
import { StatsBarChart } from "./StatsBarChart.jsx";
import { buildTerritoryMapClasses } from "./statsMapColors.js";
import { SPECIALIZATION_MIN_SAMPLE } from "../../lib/topicSpecialization.js";
import { domainFor } from "../../lib/statsView.js";


// ArcGIS pesa: sólo se descarga cuando alguien abre el panel.
const StatsMap = lazy(() => import("./StatsMap.jsx").then((m) => ({ default: m.StatsMap })));

const MEASURES = ["count", "rate", "relative", "specialization", "venues"];

/** Familias para la especialización: un botón («Familias: Datos +1») que abre una lista con casillas. */
function FamilyPicker({ options, chosen, isChosen, labelFor, locale, onToggle }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const panelId = useId();
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => { if (!rootRef.current?.contains(event.target)) setOpen(false); };
    const onKey = (event) => { if (event.key === "Escape") { setOpen(false); rootRef.current?.querySelector("button")?.focus(); } };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  const number = new Intl.NumberFormat(locale);
  const summary = chosen.length
    ? `${labelFor("tagFamilies", chosen[0])}${chosen.length > 1 ? ` +${chosen.length - 1}` : ""}`
    : t("stats.territory.familyChoose");
  return (
    <div className="stats-family-picker" ref={rootRef}>
      <button type="button" className={`stats-family-picker-button${chosen.length ? "" : " stats-family-picker-button--empty"}`}
        aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((value) => !value)}
        title={chosen.map((value) => labelFor("tagFamilies", value)).join(", ") || undefined}>
        <span className="stats-family-picker-label">{t("stats.territory.familyPicker")}:</span>{" "}
        <span className="stats-family-picker-value">{summary}</span>
        <i className="fas fa-chevron-down" aria-hidden="true" />
      </button>
      {open && (
        <div id={panelId} className="stats-family-picker-panel" role="group" aria-label={t("stats.territory.familyPicker")}>
          <p className="stats-family-picker-note">{t("stats.territory.familyNote")}</p>
          <ul>
            {options.map(({ value, count }) => (
              <li key={value}>
                <label className="stats-family-picker-option">
                  <input type="checkbox" checked={isChosen(value)} onChange={() => onToggle(value)} />
                  <span>{labelFor("tagFamilies", value)}</span>
                  <span className="stats-family-picker-count">{number.format(count)}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * "Dónde": mapa de provincias + gráficas de comunidades autónomas y provincias, leídas en
 * número de comunidades o por 100.000 habitantes. La lectura se elige aquí y no arriba porque
 * sólo el territorio tiene población con la que dividir.
 */
export function StatsTerritory({ section, charts, filters, filtered, labelFor, onToggle, metric, locale, population, specialization = null, familyOptions = [], measure = "count", onMeasure = () => {} }) {
  const { t } = useTranslation();
  const canRate = Boolean(population);
  // Las gráficas leen por habitante en las dos lecturas que no son el número; el mapa cambia de color.
  // La especialización necesita una familia filtrada; sin ella, se vuelve al número.
  const mapMode = !canRate || (measure === "specialization" && !specialization) ? "count" : measure;
  const byRate = mapMode === "rate" || mapMode === "relative";
  // Sedes por tipo: donuts en vez de círculos; las gráficas, en número.
  const showVenues = mapMode === "venues";
  const familyName = specialization
    ? new Intl.ListFormat(locale, { type: "disjunction" }).format(specialization.families.map((value) => labelFor("tagFamilies", value)))
    : "";
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 });
  const ineIndex = useMemo(() => buildIneCodeIndex(population), [population]);
  const chosenFamilies = filters.tagFamilies ?? [];
  const isChosenFamily = (value) => chosenFamilies.some((v) => String(v).toLowerCase() === String(value).toLowerCase());

  const provinceRows = charts.provinces.rows;
  const counts = useMemo(() => new Map(provinceRows.map((row) => [row.value, row.count])), [provinceRows]);
  // La zona es lo que reparte la gráfica: España, o las comunidades autónomas filtradas. La media
  // es la suya, y las provincias de fuera se pintan aparte.
  const regions = filters.regions ?? [];
  const zone = regions.length
    ? new Intl.ListFormat(locale, { type: "conjunction" }).format(regions.map((value) => labelFor("regions", value)))
    : t("stats.map.spain");
  const domainKey = regions.join();
  const { rates, reference, classes: colorClasses, classOf } = useMemo(() => buildTerritoryMapClasses({
    mode: mapMode,
    stats: charts.provinces,
    population,
    domain: domainFor("provinces", filters),
    locale,
    relativeLabel: (index) => t(`stats.map.relative.${RELATIVE_CLASS_KEYS[index]}`),
    outsideLabel: regions.length ? t("stats.map.outsideZone", { zone }) : null,
    specialization,
    smallSampleLabel: t("stats.map.smallSample", { min: SPECIALIZATION_MIN_SAMPLE }),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [mapMode, charts.provinces, population, domainKey, zone, locale, t, specialization]);
  const legendTitle = mapMode === "specialization"
    ? t("stats.map.legend.specialization", { family: familyName, zone, share: percent.format(specialization.national.share ?? 0) })
    : mapMode === "relative" && reference?.rate != null
      ? t("stats.map.legend.relative", { zone, rate: formatRate(reference.rate, locale) })
      : t("stats.map.legend.rate");
  const selected = useMemo(() => new Set((filters.provinces ?? []).map((v) => String(v).toLowerCase())), [filters.provinces]);

  const describe = (provinceId) => {
    const count = provinceRows.find((row) => row.value === provinceId)?.count ?? 0;
    const rate = ratePer100k(count, provincePopulation(population, provinceId));
    const text = t("stats.map.tooltip", {
      name: provinceLabel(provinceId, locale),
      count,
      rate: rate == null ? "–" : formatRate(rate, locale),
    });
    if (mapMode === "specialization") {
      const entry = specialization.byProvince.get(provinceId);
      if (!entry) return text;
      if (!entry.sample) return `${text}\n${t("stats.map.tooltipSmallSample", { min: SPECIALIZATION_MIN_SAMPLE })}`;
      return `${text}\n${t("stats.map.tooltipSpecialization", {
        family: familyName, matching: entry.matching, total: entry.total, share: percent.format(entry.share),
        ratio: formatRatio(entry.share, specialization.national.share, locale), zone,
      })}`;
    }
    if (mapMode !== "relative" || rate == null || !rates.has(provinceId) || !(reference?.rate > 0)) return text;
    return `${text}\n${t("stats.map.tooltipRelative", { ratio: formatRatio(rate, reference.rate, locale), zone })}`;
  };

  const rateDisplay = (field) => {
    const stats = charts[field];
    const { rows, max, referenceMax } = toPerCapitaRows(stats.rows, field, population, { byReference: stats.hasReference });
    const scale = stats.hasReference ? referenceMax : max;
    const widthOf = (value) => (scale > 0 && value > 0 ? Math.max((value / scale) * 100, 1.5) : 0);
    return {
      rows,
      geometry: (row) => ({
        width: widthOf(row.rate),
        reference: stats.hasReference ? widthOf(row.referenceRate) : null,
        marker: null,
      }),
      format: (row) => formatRate(row.rate, locale),
    };
  };

  const stale = canRate && isPopulationStale(population);
  // La población sólo se cita cuando la lectura la usa.
  const usesPopulation = canRate && byRate;
  const sourcesId = useId();

  // Una gráfica a la derecha del mapa, con su nivel elegido aquí: apiladas, la de provincias
  // quedaba debajo de las 19 comunidades autónomas, lejos del mapa que la explica.
  const levels = section.charts.map(({ field }) => field);
  const [level, setLevel] = useState(() => ((filters.provinces ?? []).length && levels.includes("provinces") ? "provinces" : levels[0]));
  const shownChart = section.charts.find(({ field }) => field === level) ?? section.charts[0];

  return (
    <>
      <div className="stats-territory">
        <div className="stats-territory-map">
        {/* Lectura y familia, encima del mapa y en su columna: a la misma altura que «Ver por» de la
            gráfica. Desplegables, no botones: cinco lecturas y 18 familias en botones ocupaban dos
            filas sobre todo el territorio y empujaban mapa y gráfica. */}
        <div className="stats-territory-head">
          <label className="stats-select">
            <span>{t("stats.territory.measureLabel")}</span>
            <span className="select is-small">
              <select value={measure} onChange={(event) => onMeasure(event.target.value)}>
                {MEASURES.map((option) => (
                  <option key={option} value={option} disabled={option !== "count" && !canRate}>{t(`stats.territory.measure.${option}`)}</option>
                ))}
              </select>
            </span>
          </label>
          {/* La familia se elige aquí mismo (alterna el filtro `tf`, como la barra de «Familias de
              temática»); varias cuentan juntas. Un botón de alto fijo con casillas dentro: con
              chips al lado, cada familia sumada movía mapa y gráfica. */}
          {measure === "specialization" && (
            <FamilyPicker options={familyOptions} chosen={chosenFamilies} isChosen={isChosenFamily}
              labelFor={labelFor} locale={locale} onToggle={(value) => onToggle("tagFamilies", value)} />
          )}
        </div>
        <figure className="stats-map-figure">
          <button type="button" className="stats-map-info" popoverTarget={sourcesId}
            aria-label={t("stats.map.sourcesTitle")} title={t("stats.map.sourcesTitle")}>
            <i className="fas fa-circle-info" aria-hidden="true" /> {t("stats.map.sourcesButton")}
          </button>
          <div id={sourcesId} popover="auto" className="stats-map-sources">
            <h3>{t("stats.map.sourcesTitle")}</h3>
            <p>{t("stats.map.communitiesSource")}</p>
            {usesPopulation && (
              <p>
                {t("stats.map.populationSource", { date: new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(`${population.referenceDate}T12:00:00Z`)) })}{" "}
                <a href={population.sourceUrl} target="_blank" rel="noopener noreferrer">{t("stats.map.populationLink")}</a>.
                {stale && <> <strong>{t("stats.map.populationStale")}</strong></>}
              </p>
            )}
            <p>{t("stats.map.boundariesSource")}</p>
            <button type="button" className="button is-small is-light" popoverTarget={sourcesId} popoverTargetAction="hide">
              {t("stats.map.sourcesClose")}
            </button>
          </div>
          {canRate ? (
            <Suspense fallback={<div className="stats-map stats-map--loading" />}>
              <StatsMap counts={counts} rates={population ? rates : null} colorClasses={colorClasses} classOf={classOf}
                legendTitle={legendTitle} selected={selected}
                ineIndex={ineIndex} communities={filtered} showVenues={showVenues} describe={describe} locale={locale}
                onToggleProvince={(provinceId) => onToggle("provinces", provinceId)} />
            </Suspense>
          ) : (
            <div className="stats-map stats-map--loading" />
          )}
          <figcaption>
            <p className="stats-map-note">{t("stats.map.a11y")}</p>
            {usesPopulation && stale && <p className="stats-map-note"><strong>{t("stats.map.populationStaleNote")}</strong></p>}
            {mapMode === "relative" && <p className="stats-map-note">{t("stats.map.relativeNote")}</p>}
            {showVenues && <p className="stats-map-note">{t("stats.map.venuesNote")}</p>}
            {mapMode === "specialization" && <p className="stats-map-note">{t("stats.map.specializationNote", { min: SPECIALIZATION_MIN_SAMPLE })}</p>}
            {byRate && <p className="stats-map-note">{t("stats.map.smallNumbers")}</p>}
          </figcaption>
        </figure>
        </div>

        <div className="stats-territory-charts">
          {levels.length > 1 && (
            <div className="stats-metric stats-territory-level" role="group" aria-label={t("stats.territory.levelLabel")}>
              <span className="stats-metric-label" aria-hidden="true">{t("stats.territory.levelLabel")}</span>
              {levels.map((field) => (
                <button key={field} type="button" aria-pressed={level === field}
                  className={`stats-metric-option${level === field ? " stats-metric-option--active" : ""}`}
                  onClick={() => setLevel(field)}>
                  {t(`stats.territory.level.${field}`)}
                </button>
              ))}
            </div>
          )}
          <StatsBarChart key={`${shownChart.field}-${measure}`} field={shownChart.field} limit={shownChart.limit}
            stats={charts[shownChart.field]} labelFor={labelFor}
            onToggle={onToggle} metric={metric} locale={locale}
            display={byRate ? rateDisplay(shownChart.field) : null} />
        </div>
      </div>
    </>
  );
}
