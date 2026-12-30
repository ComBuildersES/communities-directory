import { lazy, Suspense, useMemo, useState } from "react";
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

/**
 * "Dónde": mapa de provincias + gráficas de comunidades autónomas y provincias, leídas en
 * número de comunidades o por 100.000 habitantes. La lectura se elige aquí y no arriba porque
 * sólo el territorio tiene población con la que dividir.
 */
export function StatsTerritory({ section, charts, filters, filtered, labelFor, onToggle, metric, locale, population, specialization = null, familyOptions = [], onShowMap }) {
  const { t } = useTranslation();
  const [measure, setMeasure] = useState("count");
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

  return (
    <>
      <div className="stats-territory-controls">
        <div className="stats-metric" role="group" aria-label={t("stats.territory.measureLabel")}>
          <span className="stats-metric-label" aria-hidden="true">{t("stats.territory.measureLabel")}</span>
          {MEASURES.map((option) => (
            <button key={option} type="button" aria-pressed={measure === option}
              disabled={option !== "count" && !canRate}
              className={`stats-metric-option${measure === option ? " stats-metric-option--active" : ""}`}
              onClick={() => setMeasure(option)}>
              {t(`stats.territory.measure.${option}`)}
            </button>
          ))}
        </div>
        <button type="button" className="stats-map-link" onClick={onShowMap}>
          <i className="fas fa-map" aria-hidden="true" /> {t("stats.map.openMap")}
        </button>
      </div>

      {/* La familia se elige aquí mismo: el filtro sólo estaba en una barra de otra sección, y
          nadie llegaba (elegir temáticas sueltas o comparar grupos no lo pone). Son los mismos
          botones que esa barra: alternan el filtro `tf` y se pueden marcar varias. */}
      {measure === "specialization" && (
        <div className="stats-territory-families" role="group" aria-label={t("stats.territory.familyPicker")}>
          <p className="stats-map-note stats-territory-hint" role="status">
            <i className="fas fa-circle-info" aria-hidden="true" />{" "}
            {t(specialization ? "stats.territory.familyPicked" : "stats.territory.specializationHint")}
          </p>
          <div className="stats-territory-family-list">
            {familyOptions.map(({ value, count }) => {
              const pressed = (filters.tagFamilies ?? []).some((v) => String(v).toLowerCase() === String(value).toLowerCase());
              return (
                <button key={value} type="button" aria-pressed={pressed}
                  className={`stats-family-chip${pressed ? " stats-family-chip--active" : ""}`}
                  onClick={() => onToggle("tagFamilies", value)}>
                  {pressed && <i className="fas fa-check" aria-hidden="true" />} {labelFor("tagFamilies", value)}
                  <span className="stats-family-chip-count">{new Intl.NumberFormat(locale).format(count)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="stats-territory">
        <figure className="stats-map-figure">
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
            <p className="stats-map-source">
              {canRate && (
                <>
                  {t("stats.map.populationSource", { date: new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(`${population.referenceDate}T12:00:00Z`)) })}{" "}
                  <a href={population.sourceUrl} target="_blank" rel="noopener noreferrer">{t("stats.map.populationLink")}</a>.{" "}
                  {stale && <strong>{t("stats.map.populationStale")} </strong>}
                </>
              )}
              {t("stats.map.boundariesSource")}
            </p>
            {mapMode === "relative" && <p className="stats-map-note">{t("stats.map.relativeNote")}</p>}
            {showVenues && <p className="stats-map-note">{t("stats.map.venuesNote")}</p>}
            {mapMode === "specialization" && <p className="stats-map-note">{t("stats.map.specializationNote", { min: SPECIALIZATION_MIN_SAMPLE })}</p>}
            {byRate && <p className="stats-map-note">{t("stats.map.smallNumbers")}</p>}
          </figcaption>
        </figure>

        <div className="stats-territory-charts">
          {section.charts.map(({ field, limit }) => (
            <StatsBarChart key={`${field}-${measure}`} field={field} limit={limit} stats={charts[field]} labelFor={labelFor}
              onToggle={onToggle} metric={metric} locale={locale}
              display={byRate ? rateDisplay(field) : null} />
          ))}
        </div>
      </div>
    </>
  );
}
