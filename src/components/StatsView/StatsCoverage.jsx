import { lazy, Suspense, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { buildIneCodeIndex } from "../../lib/population.js";
import { provinceLabel } from "../../lib/spainRegions.js";
import { buildCoverageByProvince, buildCoverageByZone, buildCoverageRows, percentOf, STATS_COVERAGE_FIELDS } from "../../lib/statsView.js";
import { buildCoverageMapClasses } from "./statsMapColors.js";

// ArcGIS pesa: sólo se descarga cuando alguien abre la pestaña.
const StatsMap = lazy(() => import("./StatsMap.jsx").then((m) => ({ default: m.StatsMap })));

/**
 * Cobertura por campo (`buildCoverageRows`): cuántas de las que se miran traen cada dato. La
 * barra es lo que hay; el botón, cuando existe un filtro para ello, lista lo que falta.
 */
export function StatsCoverage({ data, index, filters, onToggle, locale }) {
  const { t } = useTranslation();
  const rows = useMemo(() => buildCoverageRows({ data, index, filters }), [data, index, filters]);
  const number = (value) => new Intl.NumberFormat(locale).format(value);

  return (
    <section className="stats-chart stats-chart--wide" aria-labelledby="stats-coverage-title">
      <h4 id="stats-coverage-title" className="stats-chart-title">{t("stats.coverage.title")}</h4>
      <p className="stats-chart-hint">{t("stats.coverage.hint")}</p>
      <ul className="stats-coverage">
        {rows.map((row) => {
          const percent = percentOf(row.filled, row.total);
          return (
            <li key={row.id} className="stats-coverage-row">
              <span className="stats-bar-label">{t(`stats.coverage.fields.${row.id}`)}</span>
              <span className="stats-bar-track" aria-hidden="true">
                <span className="stats-bar-ghost" style={{ width: "100%" }} />
                <span className="stats-bar-fill" style={{ width: `${row.total > 0 ? (row.filled / row.total) * 100 : 0}%` }} />
              </span>
              <span className="stats-coverage-value">
                {t("stats.coverage.value", { filled: number(row.filled), total: number(row.total), percent })}
              </span>
              {row.missing ? (
                <button type="button" aria-pressed={row.selected}
                  className={`stats-coverage-action${row.selected ? " stats-coverage-action--selected" : ""}`}
                  disabled={row.missingCount === 0 && !row.selected}
                  onClick={() => onToggle(row.missing.field, row.missing.value, row.selected)}>
                  {row.selected && <i className="fas fa-check" aria-hidden="true" />}
                  {t("stats.coverage.showMissing", { count: row.missingCount })}
                </button>
              ) : (
                <span className="stats-coverage-action stats-coverage-action--none">
                  {t("stats.coverage.missingOnly", { count: row.missingCount })}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="stats-chart-notes">{t("stats.coverage.note")}</p>
    </section>
  );
}

/**
 * Un campo por comunidad autónoma, ordenado por lo que falta. El campo se elige en un
 * desplegable: por defecto, la revisión, que es la lista de trabajo de quien reparte.
 */
export function StatsCoverageByZone({ data, index, filters, labelFor, onToggle, locale, population = null }) {
  const { t } = useTranslation();
  const [coverageId, setCoverageId] = useState("reviewed");
  const { rows } = useMemo(() => buildCoverageByZone({ data, index, filters, coverageId }), [data, index, filters, coverageId]);
  const number = (value) => new Intl.NumberFormat(locale).format(value);
  const maxTotal = Math.max(0, ...rows.map((row) => row.total));
  const fieldName = t(`stats.coverage.fields.${coverageId}`);

  // Mapa por provincia (a cada responsable le toca la suya): el círculo es lo que falta, porque
  // es el trabajo; el color, qué parte está hecha. Sin el filtro de provincia, como el territorio.
  const byProvince = useMemo(() => buildCoverageByProvince({ data, index, filters, coverageId }), [data, index, filters, coverageId]);
  const ineIndex = useMemo(() => buildIneCodeIndex(population), [population]);
  const regions = filters.regions ?? [];
  const zone = regions.length
    ? new Intl.ListFormat(locale, { type: "conjunction" }).format(regions.map((value) => labelFor("regions", value)))
    : null;
  const { classes, classOf } = useMemo(() => buildCoverageMapClasses({
    rows: byProvince.rows, locale,
    emptyLabel: t("stats.byZone.map.empty"),
    outsideLabel: zone ? t("stats.map.outsideZone", { zone }) : null,
  }), [byProvince, locale, t, zone]);
  const missingCounts = useMemo(() => new Map(byProvince.rows.map((row) => [row.value, row.missingCount])), [byProvince]);
  const selectedProvinces = useMemo(() => new Set((filters.provinces ?? []).map((v) => String(v).toLowerCase())), [filters.provinces]);
  const describe = (provinceId) => {
    const row = byProvince.rows.find((entry) => entry.value === provinceId);
    const name = provinceLabel(provinceId, locale);
    if (!row) return name;
    if (row.total === 0) return `${name}\n${t("stats.byZone.map.empty")}`;
    return `${name}\n${t("stats.byZone.map.tooltip", {
      field: fieldName, filled: number(row.filled), total: number(row.total),
      percent: percentOf(row.filled, row.total), missing: number(row.missingCount),
    })}`;
  };

  return (
    <section className="stats-chart stats-chart--wide" aria-labelledby="stats-byzone-title">
      <div className="stats-chart-head">
        <h4 id="stats-byzone-title" className="stats-chart-title">{t("stats.byZone.title")}</h4>
        <label className="stats-select">
          <span>{t("stats.byZone.fieldLabel")}</span>
          <span className="select is-small">
            <select value={coverageId} onChange={(event) => setCoverageId(event.target.value)}>
              {STATS_COVERAGE_FIELDS.map((entry) => (
                <option key={entry.id} value={entry.id}>{t(`stats.coverage.fields.${entry.id}`)}</option>
              ))}
            </select>
          </span>
        </label>
      </div>
      {population && (
        <figure className="stats-map-figure stats-byzone-map">
          <Suspense fallback={<div className="stats-map stats-map--loading" />}>
            <StatsMap counts={missingCounts} rates={null} colorClasses={classes} classOf={classOf}
              legendTitle={t("stats.byZone.map.legendShare", { field: fieldName })}
              countTitle={t("stats.byZone.map.legendMissing", { field: fieldName })}
              selected={selectedProvinces} ineIndex={ineIndex} describe={describe} locale={locale}
              onToggleProvince={(provinceId) => onToggle("provinces", provinceId)} />
          </Suspense>
          <figcaption>
            <p className="stats-map-note">{t("stats.byZone.map.note")}</p>
            {byProvince.none.missingCount > 0 && (
              <p className="stats-map-note">{t("stats.byZone.map.noProvince", { count: byProvince.none.missingCount })}</p>
            )}
          </figcaption>
        </figure>
      )}
      <p className="stats-chart-hint">{t("stats.byZone.hint")}</p>
      <ul className="stats-bars">
        {rows.map((row) => {
          const label = labelFor("regions", row.value);
          // Largo de la barra = comunidades de la zona; lo relleno = las que lo tienen. Así se ve
          // a la vez cuánto trabajo hay y cuánto está hecho.
          const scale = maxTotal > 0 ? 100 / maxTotal : 0;
          return (
            <li key={row.value}>
              <button type="button" aria-pressed={row.selected}
                className={`stats-bar${row.selected ? " stats-bar--selected" : ""}`}
                onClick={() => onToggle("regions", row.value, row.selected)}
                title={t("stats.byZone.rowTitle", { label, filled: row.filled, total: row.total, missing: row.missingCount })}>
                <span className="stats-bar-label">
                  {row.selected && <i className="fas fa-check" aria-hidden="true" />}
                  {label}
                </span>
                <span className="stats-bar-track" aria-hidden="true">
                  <span className="stats-bar-ghost" style={{ width: `${row.total * scale}%` }} />
                  <span className="stats-bar-fill" style={{ width: `${row.filled * scale}%` }} />
                </span>
                <span className="stats-bar-count stats-bar-count--wide">
                  {t("stats.byZone.value", { missing: number(row.missingCount), total: number(row.total) })}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
