import { lazy, Suspense, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { provinceLabel } from "../../lib/spainRegions.js";
import {
  buildChoroplethBreaks,
  buildIneCodeIndex,
  formatBreakLabel,
  formatRate,
  isPopulationStale,
  provincePopulation,
  ratePer100k,
  toPerCapitaRows,
} from "../../lib/population.js";
import { StatsBarChart } from "./StatsBarChart.jsx";
import { CHOROPLETH_COLORS, CHOROPLETH_ZERO } from "./statsMapColors.js";
import { MAP_VIEW_KEY } from "../../lib/statsChartViews.js";
import { ChartViewToggle } from "./ChartViewToggle.jsx";
import { useChartView } from "./useChartView.js";
import { StatsTiles } from "./StatsTiles.jsx";

// ArcGIS pesa: sólo se descarga cuando alguien abre el panel.
const StatsMap = lazy(() => import("./StatsMap.jsx").then((m) => ({ default: m.StatsMap })));

const MEASURES = ["count", "rate"];

/**
 * "Dónde": mapa de provincias + gráficas de comunidades autónomas y provincias, leídas en
 * número de comunidades o por 100.000 habitantes. La lectura se elige aquí y no arriba porque
 * sólo el territorio tiene población con la que dividir.
 */
export function StatsTerritory({ section, charts, filters, filtered, labelFor, onToggle, metric, locale, population, onShowMap }) {
  const { t } = useTranslation();
  const [measure, setMeasure] = useState("count");
  const [showVenues, setShowVenues] = useState(false);
  // «Ver como»: mapa (ArcGIS) o teselas, con los mismos colores y cortes.
  const tiles = useChartView(MAP_VIEW_KEY) === "tiles";
  const canRate = Boolean(population);
  const byRate = measure === "rate" && canRate;
  const ineIndex = useMemo(() => buildIneCodeIndex(population), [population]);

  const provinceRows = charts.provinces.rows;
  const mapValues = useMemo(() => {
    const values = new Map();
    for (const row of provinceRows) {
      values.set(row.value, byRate ? ratePer100k(row.count, provincePopulation(population, row.value)) ?? 0 : row.count);
    }
    return values;
  }, [provinceRows, byRate, population]);
  const breaks = useMemo(() => buildChoroplethBreaks([...mapValues.values()]), [mapValues]);
  const selected = useMemo(() => new Set((filters.provinces ?? []).map((v) => String(v).toLowerCase())), [filters.provinces]);

  const formatMapValue = (value) => (byRate ? formatRate(value, locale) : new Intl.NumberFormat(locale).format(value));
  const describe = (provinceId) => {
    const count = provinceRows.find((row) => row.value === provinceId)?.count ?? 0;
    const rate = ratePer100k(count, provincePopulation(population, provinceId));
    return t("stats.map.tooltip", {
      name: provinceLabel(provinceId, locale),
      count,
      rate: rate == null ? "–" : formatRate(rate, locale),
    });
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
        <ChartViewToggle field={MAP_VIEW_KEY} />
        {/* Las sedes son puntos sobre el mapa: en teselas no hay dónde ponerlas. */}
        {!tiles && (
          <label className="stats-venues-toggle">
            <input type="checkbox" checked={showVenues} onChange={(event) => setShowVenues(event.target.checked)} />
            {" "}{t("stats.map.showVenues")}
          </label>
        )}
        <button type="button" className="stats-map-link" onClick={onShowMap}>
          <i className="fas fa-map" aria-hidden="true" /> {t("stats.map.openMap")}
        </button>
      </div>

      <div className="stats-territory">
        <figure className="stats-map-figure">
          {tiles ? (
            <StatsTiles values={mapValues} breaks={breaks} selected={selected} describe={describe}
              formatValue={formatMapValue} onToggleProvince={(provinceId) => onToggle("provinces", provinceId)} />
          ) : canRate ? (
            <Suspense fallback={<div className="stats-map stats-map--loading" />}>
              <StatsMap values={mapValues} breaks={breaks} selected={selected} ineIndex={ineIndex}
                communities={filtered} showVenues={showVenues} describe={describe}
                onToggleProvince={(provinceId) => onToggle("provinces", provinceId)} />
            </Suspense>
          ) : (
            <div className="stats-map stats-map--loading" />
          )}
          <figcaption>
            <ul className="stats-map-legend" aria-label={t(`stats.map.legend.${byRate ? "rate" : "count"}`)}>
              <li className="stats-map-legend-title">{t(`stats.map.legend.${byRate ? "rate" : "count"}`)}</li>
              <li><span className="stats-map-swatch" style={{ background: CHOROPLETH_ZERO }} />{formatMapValue(0)}</li>
              {breaks.map((entry, index) => (
                <li key={entry.max}>
                  <span className="stats-map-swatch" style={{ background: CHOROPLETH_COLORS[index] }} />
                  {formatBreakLabel(entry, index, { byRate, locale })}
                </li>
              ))}
            </ul>
            <p className="stats-map-note">{t(tiles ? "stats.tiles.note" : "stats.map.a11y")}</p>
            <p className="stats-map-source">
              {canRate && (
                <>
                  {t("stats.map.populationSource", { date: new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(`${population.referenceDate}T12:00:00Z`)) })}{" "}
                  <a href={population.sourceUrl} target="_blank" rel="noopener noreferrer">{t("stats.map.populationLink")}</a>.{" "}
                  {stale && <strong>{t("stats.map.populationStale")} </strong>}
                </>
              )}
              {!tiles && t("stats.map.boundariesSource")}
            </p>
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
