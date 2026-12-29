import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { bajaString } from "../../constants";
import {
  useAllCommunities,
  useAudience,
  useCommunitiesFiltered,
  useCommunityActions,
  useFilters,
  useInvertedIndex,
  useTags,
} from "../../stores/community.store.js";
import { resolveFilterValueLabel } from "../../lib/directoryActiveFilters.js";
import { buildChartStats, buildStatsSummary, domainFor, getStatsPanel, isValueSelected, percentOf, STATS_METRICS } from "../../lib/statsView.js";
import { StatsBarChart } from "./StatsBarChart.jsx";
import { StatsTerritory } from "./StatsTerritory.jsx";
import "./StatsView.css";

/**
 * Panel de estadísticas (`?view=stats`). Sin motor ni estado propios: mira los filtros del
 * directorio y cuenta lo que devuelven (src/lib/statsView.js).
 */
const POPULATION_URL = `${import.meta.env.BASE_URL}data/population.json`;

/** Población por provincia (src/lib/population.js). Sin ella, el panel sigue, sin "por habitante". */
function usePopulation() {
  const [population, setPopulation] = useState(null);
  useEffect(() => {
    let cancelled = false;
    fetch(POPULATION_URL)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => { if (!cancelled) setPopulation(data); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);
  return population;
}

export function StatsView({ panel, metric, onMetricChange, onBack, onShowList, onShowMap }) {
  const { t, i18n } = useTranslation();
  const data = useAllCommunities();
  const index = useInvertedIndex();
  const filters = useFilters();
  const filtered = useCommunitiesFiltered();
  const allTags = useTags();
  const allAudience = useAudience();
  const { filterComunities } = useCommunityActions();
  const { sections } = getStatsPanel(panel);
  const population = usePopulation();

  const charts = useMemo(() => {
    const result = {};
    for (const section of sections) {
      for (const { field } of section.charts) result[field] = buildChartStats({ data, index, filters, field });
    }
    return result;
  }, [data, index, filters, sections]);
  const summary = useMemo(
    () => buildStatsSummary(filtered, { provincesTotal: domainFor("provinces", filters).length }),
    [filtered, filters],
  );

  const labelFor = (field, value) => resolveFilterValueLabel(field, value, {
    t, locale: i18n.resolvedLanguage, allTags, allAudience, allCommunities: data,
  });
  const toggle = (field, value, selected = isValueSelected(filters, field, value)) => {
    filterComunities(field, selected ? `${bajaString}${(filters[field] ?? []).find((v) => String(v).toLowerCase() === String(value).toLowerCase())}` : String(value));
  };

  return (
    <section className="stats-view" aria-labelledby="stats-view-title">
      <header className="stats-header">
        <nav className="stats-crumbs" aria-label={t("stats.crumbsLabel")}>
          <button type="button" className="stats-crumb-back" onClick={onBack}>
            <i className="fas fa-arrow-left" aria-hidden="true" /> {t("stats.backToDirectory")}
          </button>
          <span className="stats-crumb-sep" aria-hidden="true">/</span>
          <span>{t("stats.title")}</span>
        </nav>
        <div className="stats-header-row">
          <div className="stats-header-main">
            <h2 id="stats-view-title" className="stats-title">{t("stats.title")}</h2>
            <p className="stats-lead">{t("stats.lead")}</p>
          </div>
          <MetricToggle metric={metric} onChange={onMetricChange} />
        </div>
      </header>

      <div className="stats-summary">
        <div className="stats-tile stats-tile--hero">
          <span className="stats-tile-label">{t("stats.summary.total")}</span>
          <span className="stats-tile-value">{summary.total}</span>
          <button type="button" className="stats-tile-action" onClick={onShowList} disabled={summary.total === 0}>
            {t("stats.summary.showList", { count: summary.total })} <i className="fas fa-arrow-right" aria-hidden="true" />
          </button>
        </div>
        <div className="stats-tile">
          <span className="stats-tile-label">{t("stats.summary.provinces")}</span>
          <span className="stats-tile-value">
            {summary.provinces} <small>{t("stats.summary.of", { total: summary.provincesTotal })}</small>
          </span>
        </div>
        <SummaryToggle
          label={t("stats.summary.withAgenda")}
          part={summary.withAgenda}
          total={summary.total}
          selected={isValueSelected(filters, "eventPlatforms", "ote")}
          onToggle={() => toggle("eventPlatforms", "ote")}
        />
        <SummaryToggle
          label={t("stats.summary.withContact")}
          part={summary.withContact}
          total={summary.total}
          selected={isValueSelected(filters, "directContact", "true")}
          onToggle={() => toggle("directContact", "true")}
        />
      </div>

      {sections.map((section) => (
        <section key={section.id} className="stats-section" aria-labelledby={`stats-section-${section.id}`}>
          <h3 id={`stats-section-${section.id}`} className="stats-section-title">{t(`stats.sections.${section.id}.title`)}</h3>
          <p className="stats-section-lead">{t(`stats.sections.${section.id}.lead`)}</p>
          {section.territory ? (
            <StatsTerritory section={section} charts={charts} filters={filters} filtered={filtered}
              labelFor={labelFor} onToggle={toggle} metric={metric} locale={i18n.resolvedLanguage}
              population={population} onShowMap={onShowMap} />
          ) : (
            <div className="stats-grid">
              {section.charts.map(({ field, limit }) => (
                <StatsBarChart key={field} field={field} limit={limit} stats={charts[field]} labelFor={labelFor} onToggle={toggle}
                  metric={metric} locale={i18n.resolvedLanguage} />
              ))}
            </div>
          )}
        </section>
      ))}

      <footer className="stats-footer">
        <h3 className="stats-footer-title">{t("stats.method.title")}</h3>
        <ul>
          <li>{t("stats.method.crossfilter")}</li>
          <li>{t("stats.method.share")}</li>
          <li>{t("stats.method.missing")}</li>
          <li>{t("stats.method.locations")}</li>
          <li>{t("stats.method.perCapita")}</li>
          <li>{t("stats.method.ote")}</li>
        </ul>
      </footer>
    </section>
  );
}

/** Cifra clave que además es un filtro: pulsarla deja sólo esas comunidades. */
function SummaryToggle({ label, part, total, selected, onToggle }) {
  const { t } = useTranslation();
  return (
    <button type="button" className={`stats-tile stats-tile--toggle${selected ? " stats-tile--selected" : ""}`}
      aria-pressed={selected} onClick={onToggle}
      title={t(selected ? "stats.summary.removeFilter" : "stats.summary.addFilter")}>
      <span className="stats-tile-label">
        {selected && <i className="fas fa-check" aria-hidden="true" />} {label}
      </span>
      <span className="stats-tile-value">
        {part} <small>{t("stats.summary.percent", { percent: percentOf(part, total) })}</small>
      </span>
    </button>
  );
}

/**
 * Número o porcentaje. Un grupo de dos botones con `aria-pressed`, no un switch: las dos
 * opciones tienen nombre propio y ninguna es "apagado".
 */
function MetricToggle({ metric, onChange }) {
  const { t } = useTranslation();
  return (
    <div className="stats-metric" role="group" aria-label={t("stats.metric.label")}>
      <span className="stats-metric-label" aria-hidden="true">{t("stats.metric.label")}</span>
      {STATS_METRICS.map((option) => (
        <button key={option} type="button" aria-pressed={metric === option}
          className={`stats-metric-option${metric === option ? " stats-metric-option--active" : ""}`}
          onClick={() => onChange(option)}>
          {t(`stats.metric.${option}`)}
        </button>
      ))}
    </div>
  );
}
