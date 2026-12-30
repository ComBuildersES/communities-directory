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
import { domainFor } from "../../lib/statsView.js";


// ArcGIS pesa: sólo se descarga cuando alguien abre el panel.
const StatsMap = lazy(() => import("./StatsMap.jsx").then((m) => ({ default: m.StatsMap })));

const MEASURES = ["count", "rate", "relative"];

/**
 * "Dónde": mapa de provincias + gráficas de comunidades autónomas y provincias, leídas en
 * número de comunidades o por 100.000 habitantes. La lectura se elige aquí y no arriba porque
 * sólo el territorio tiene población con la que dividir.
 */
export function StatsTerritory({ section, charts, filters, filtered, labelFor, onToggle, metric, locale, population, onShowMap }) {
  const { t } = useTranslation();
  const [measure, setMeasure] = useState("count");
  const [showVenues, setShowVenues] = useState(false);
  const canRate = Boolean(population);
  // Las gráficas leen por habitante en las dos lecturas que no son el número; el mapa cambia de color.
  const mapMode = canRate ? measure : "count";
  const byRate = mapMode !== "count";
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
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [mapMode, charts.provinces, population, domainKey, zone, locale, t]);
  const legendTitle = mapMode === "relative" && reference?.rate != null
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
              disabled={option === "rate" && !canRate}
              className={`stats-metric-option${measure === option ? " stats-metric-option--active" : ""}`}
              onClick={() => setMeasure(option)}>
              {t(`stats.territory.measure.${option}`)}
            </button>
          ))}
        </div>
        <label className="stats-venues-toggle">
          <input type="checkbox" checked={showVenues} onChange={(event) => setShowVenues(event.target.checked)} />
          {" "}{t("stats.map.showVenues")}
        </label>
        <button type="button" className="stats-map-link" onClick={onShowMap}>
          <i className="fas fa-map" aria-hidden="true" /> {t("stats.map.openMap")}
        </button>
      </div>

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
