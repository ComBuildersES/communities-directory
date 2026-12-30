import { useCallback, useEffect, useMemo, useState } from "react";
import { searchFaceted } from "../../data/searchFaceted.js";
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
import { DEFAULT_DIRECTORY_FILTERS, getActiveFilterEntries, resolveFilterValueLabel } from "../../lib/directoryActiveFilters.js";
import { buildChartStats, buildStatsSummary, domainFor, getStatsPanel, hasReferenceGap, isValueSelected, referenceFilters, SAMPLE_THRESHOLDS, STATS_METRICS, STATS_PANELS, withoutFilter } from "../../lib/statsView.js";
import { buildTopicSpecialization } from "../../lib/topicSpecialization.js";
import { StatsBarChart } from "./StatsBarChart.jsx";
import { StatsContext } from "./statsContext.js";
import { StatsConferenceCalendar } from "./StatsConferenceCalendar.jsx";
import { StatsCoverage, StatsCoverageByZone } from "./StatsCoverage.jsx";
import { StatsTopicGaps } from "./StatsTopicGaps.jsx";
import { StatsTopicMatrix } from "./StatsTopicMatrix.jsx";
import { StatsRail, StatsSectionIndex } from "./StatsRail.jsx";
import { StatsShareImage } from "./StatsShareImage.jsx";
import { StatsAgenda, StatsHistory } from "./StatsActivity.jsx";
import { useActiveSection } from "./useActiveSection.js";
import { StatsSegmentedBar } from "./StatsSegmentedBar.jsx";
import { StatsCompareChart, StatsComparePicker } from "./StatsCompare.jsx";
import { buildCompareChart, buildGroups, isCompareChartVisible, isComparing } from "../../lib/statsCompare.js";
import { StatsTerritory } from "./StatsTerritory.jsx";
import { StatsCompareMaps } from "./StatsCompareMaps.jsx";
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

export function StatsView({ panel, onPanelChange, metric, onMetricChange, split = null, onSplitChange = () => {}, views = {}, onViewChange = null, onBack, onShowList, onShowMap }) {
  const { t, i18n } = useTranslation();
  const data = useAllCommunities();
  const index = useInvertedIndex();
  const filters = useFilters();
  const filtered = useCommunitiesFiltered();
  const allTags = useTags();
  const allAudience = useAudience();
  const { filterComunities, setFilters } = useCommunityActions();
  const { sections } = getStatsPanel(panel);
  const population = usePopulation();

  const charts = useMemo(() => {
    const result = {};
    for (const section of sections) {
      for (const { field } of section.charts) result[field] = buildChartStats({ data, index, filters, field });
    }
    return result;
  }, [data, index, filters, sections]);
  // Familias para el selector de la especialización (mapa): con los demás filtros, sin el suyo.
  const familyOptions = useMemo(
    () => buildChartStats({ data, index, filters, field: "tagFamilies" }).rows.filter((row) => row.value !== "none" && row.count > 0),
    [data, index, filters],
  );
  // Comparar grupos (`?split=`): cada grupo, los filtros actuales con un valor de la dimensión
  // partida (src/lib/statsCompare.js). Con un solo valor todavía no se compara.
  const comparing = isComparing(split);
  const grouping = useMemo(() => buildGroups({ data, index, filters, split }), [data, index, filters, split]);
  const compareCharts = useMemo(() => {
    if (!comparing) return {};
    const result = {};
    for (const section of sections) {
      for (const { field } of section.charts) {
        if (isCompareChartVisible(field, split)) result[field] = buildCompareChart({ data, index, filters, split, field, groups: grouping.groups });
      }
    }
    return result;
  }, [comparing, sections, split, data, index, filters, grouping]);
  // Lo que la imagen necesita al comparar, estable entre renders (si no, rehace la imagen en cada uno).
  const shareCompare = useMemo(() => (comparing
    ? { split, charts: compareCharts, groups: grouping.groups, overlap: grouping.overlap, generalistsExcluded: grouping.generalistsExcluded, referenceTotal: grouping.referenceTotal }
    : null), [comparing, split, compareCharts, grouping]);
  const showGroup = (group) => {
    // Sin las generalistas, el grupo no es un filtro del directorio: se abre por ids.
    setFilters(grouping.generalistsExcluded > 0 ? { ...group.filters, id: group.ids.map(String) } : group.filters);
    onShowList?.();
  };
  const provinceDomain = useMemo(() => domainFor("provinces", filters), [filters]);
  const selectedProvinces = useMemo(() => new Set((filters.provinces ?? []).map((v) => String(v).toLowerCase())), [filters.provinces]);
  const summary = useMemo(() => buildStatsSummary(filtered, { provinceDomain }), [filtered, provinceDomain]);
  // Especialización (mapa del territorio): sólo con una familia de temática filtrada, y contada
  // sin los filtros de provincia y familia (src/lib/topicSpecialization.js).
  const specialization = useMemo(() => {
    const families = filters.tagFamilies ?? [];
    if (!families.length) return null;
    const base = searchFaceted(data, index, withoutFilter(withoutFilter(filters, "provinces"), "tagFamilies"));
    return { families, ...buildTopicSpecialization(base, { families, domain: provinceDomain }) };
  }, [data, index, filters, provinceDomain]);
  // La base con la que se compara: sin más filtros que el estado (o la lista de favoritas).
  const hasGap = hasReferenceGap(filters);
  const referenceSummary = useMemo(
    () => (hasGap ? buildStatsSummary(searchFaceted(data, index, referenceFilters(filters)), { provinceDomain }) : null),
    [hasGap, data, index, filters, provinceDomain],
  );
  const sectionIds = useMemo(() => sections.map((section) => section.id), [sections]);
  const [activeSection, goToSection] = useActiveSection(sectionIds);

  const labelFor = (field, value) => resolveFilterValueLabel(field, value, {
    t, locale: i18n.resolvedLanguage, allTags, allAudience, allCommunities: data,
  });
  const toggle = (field, value, selected = isValueSelected(filters, field, value)) => {
    filterComunities(field, selected ? `${bajaString}${(filters[field] ?? []).find((v) => String(v).toLowerCase() === String(value).toLowerCase())}` : String(value));
  };

  const locale = i18n.resolvedLanguage;
  const [shareOpen, setShareOpen] = useState(false);
  // Lectura del mapa del territorio: vive aquí y no en la sección para que la imagen abra con la
  // que se está mirando (y se conserve al cambiar de pestaña).
  const [mapMeasure, setMapMeasure] = useState("count");
  // Desde un aviso de "poco declarado": a la pestaña que dice qué falta y dónde, con los mismos
  // filtros.
  const onCompleteData = useCallback(() => {
    onPanelChange("maintain");
    document.getElementById("stats-view-title")?.scrollIntoView({ block: "start" });
  }, [onPanelChange]);
  const smallSelection = summary.total < SAMPLE_THRESHOLDS.insufficient;
  const statsContext = useMemo(
    () => ({ onCompleteData: panel === "maintain" ? null : onCompleteData, smallSelection, onShowList, views, onViewChange }),
    [panel, onCompleteData, smallSelection, onShowList, views, onViewChange],
  );
  const shared = { data, index, filters, labelFor, onToggle: toggle, locale, population };
  const groupLabel = (value) => labelFor(split.field, value);
  const renderCompare = (section) => {
    const fields = section.charts.filter(({ field }) => compareCharts[field]);
    if (!fields.length) return <p className="stats-panel-note">{t("stats.compare.sectionSplit")}</p>;
    // En el territorio, además, un mapa pequeño por grupo (mapa 6), si se parte por otra cosa.
    const maps = section.kind === "territory" && compareCharts.provinces && population;
    return (
      <>
      {maps && (
        <StatsCompareMaps chart={compareCharts.provinces} groupLabel={groupLabel} population={population} locale={locale}
          selectedProvinces={selectedProvinces} onToggle={toggle} />
      )}
      <div className="stats-grid">
        {fields.map(({ field, limit }) => (
          <StatsCompareChart key={field} field={field} limit={limit ?? 8} chart={compareCharts[field]} labelFor={labelFor}
            groupLabel={groupLabel} onToggle={toggle} locale={locale} />
        ))}
      </div>
      </>
    );
  };
  const renderSection = (section) => {
    if (comparing) {
      if (!section.kind || section.kind === "territory") return renderCompare(section);
      // Lo demás (calendario, historial, cobertura…) todavía no se parte en grupos: se dice.
      return (
        <>
          <p className="stats-panel-note stats-compare-skip">{t("stats.compare.sectionNotSplit")}</p>
          {renderPlain(section)}
        </>
      );
    }
    return renderPlain(section);
  };
  const renderPlain = (section) => {
    switch (section.kind) {
      case "territory":
        return (
          <StatsTerritory section={section} charts={charts} filters={filters} filtered={filtered}
            labelFor={labelFor} onToggle={toggle} metric={metric} locale={locale}
            population={population} specialization={specialization} familyOptions={familyOptions} measure={mapMeasure} onMeasure={setMapMeasure} onShowMap={onShowMap} />
        );
      case "gaps": return <StatsTopicGaps {...shared} />;
      case "matrix": return <StatsTopicMatrix {...shared} />;
      case "calendar": return <StatsConferenceCalendar {...shared} />;
      case "coverage": return <StatsCoverage {...shared} />;
      case "history": return <StatsHistory {...shared} />;
      case "agenda": return <StatsAgenda {...shared} />;
      case "coverageByZone": return <StatsCoverageByZone {...shared} />;
      default:
        return (
          <div className="stats-grid">
            {section.charts.map(({ field, limit, kind }) => {
              const ChartComponent = kind === "segments" ? StatsSegmentedBar : StatsBarChart;
              return (
                <ChartComponent key={field} field={field} limit={limit} stats={charts[field]} labelFor={labelFor}
                  onToggle={toggle} metric={metric} locale={locale} />
              );
            })}
          </div>
        );
    }
  };

  return (
    <StatsContext.Provider value={statsContext}>
    <section className="stats-view" aria-labelledby="stats-view-title">
      {/* Una sola línea: volver, título y pestañas. Con migas encima y pestañas debajo eran tres
          franjas antes de la primera gráfica. */}
      <header className="stats-header">
        <div className="stats-header-main">
          <button type="button" className="stats-crumb-back" onClick={onBack}>
            <i className="fas fa-arrow-left" aria-hidden="true" /> {t("stats.backToDirectory")}
          </button>
          <span className="stats-crumb-sep" aria-hidden="true">/</span>
            <h2 id="stats-view-title" className="stats-title">
              {t("stats.title")}
              {/* Cómo se usa, a un toque: en párrafo ocupaba dos líneas antes de ninguna gráfica. */}
              <span className="stats-help">
                <button type="button" className="stats-help-button" aria-describedby="stats-help-text" aria-label={t("stats.helpLabel")}
                  onKeyDown={(event) => { if (event.key === "Escape") event.currentTarget.blur(); }}>
                  <i className="fas fa-circle-info" aria-hidden="true" />
                </button>
                <span id="stats-help-text" role="tooltip" className="stats-help-tooltip">{t("stats.help")}</span>
              </span>
            </h2>
        </div>
        <PanelTabs panel={panel} onChange={onPanelChange} />
      </header>
      <p className="stats-panel-lead">{t(`stats.panels.${getStatsPanel(panel).id}.lead`)}</p>

      <StatsSectionIndex sections={summary.total === 0 ? [] : sectionIds} active={activeSection} onGo={goToSection} variant="strip" />

      <div className="stats-layout">
        <StatsRail summary={summary} reference={referenceSummary} filters={filters} labelFor={labelFor}
          sections={summary.total === 0 ? [] : sectionIds} activeSection={activeSection} onGoToSection={goToSection}
          onShowList={onShowList} onShareImage={() => setShareOpen(true)} comparing={comparing}
          metricToggle={<MetricToggle metric={comparing ? "share" : metric} onChange={onMetricChange} disabled={comparing} />}
          compare={(
            <StatsComparePicker data={data} index={index} filters={filters} split={split} labelFor={labelFor}
              onChange={onSplitChange} groups={comparing ? grouping.groups : []} overlap={grouping.overlap}
              generalistsExcluded={grouping.generalistsExcluded} referenceTotal={grouping.referenceTotal} onShowGroup={showGroup} />
          )} />

        <div className="stats-content">
          {summary.total === 0 ? (
            <StatsEmpty filters={filters} labelFor={labelFor} />
          ) : sections.map((section) => (
            <section key={section.id} id={`stats-section-${section.id}`} className="stats-section"
              aria-labelledby={`stats-section-${section.id}-title`}>
              <h3 id={`stats-section-${section.id}-title`} className="stats-section-title">{t(`stats.sections.${section.id}.title`)}</h3>
              <p className="stats-section-lead">{t(`stats.sections.${section.id}.lead`)}</p>
              {renderSection(section)}
            </section>
          ))}

          <footer className="stats-footer">
            <h3 className="stats-footer-title">{t("stats.method.title")}</h3>
            <ul>
              <li>{t("stats.method.crossfilter")}</li>
              <li>{t("stats.method.reference")}</li>
              <li>{t("stats.method.share")}</li>
              <li>{t("stats.method.missing")}</li>
              <li>{t("stats.method.locations")}</li>
              <li>{t("stats.method.perCapita")}</li>
              <li>{t("stats.method.ote")}</li>
            </ul>
          </footer>
        </div>
      </div>
      <StatsShareImage open={shareOpen} onClose={() => setShareOpen(false)} panel={getStatsPanel(panel).id} metric={metric}
        filters={filters} charts={charts} summary={summary} reference={referenceSummary} labelFor={labelFor} locale={locale} population={population} specialization={specialization} communities={filtered} initialMapMeasure={mapMeasure} views={views}
        compare={shareCompare} data={data} index={index} />
    </section>
    </StatsContext.Provider>
  );
}

/**
 * Ningún resultado: las gráficas no tienen nada que enseñar, así que su sitio lo ocupa esto, en
 * tono neutro (no es un error de quien filtra). Un botón por filtro para quitarlo: no se sabe en
 * qué orden se pusieron, así que «quitar el último» adivinaría. Y empezar de cero.
 */
function StatsEmpty({ filters, labelFor }) {
  const { t } = useTranslation();
  const { filterComunities, setFilters } = useCommunityActions();
  const chips = getActiveFilterEntries(filters, true)
    .flatMap(([key, values]) => values.map((value) => ({ key, value })))
    .filter(({ value }) => value !== null);
  return (
    <div className="stats-empty" role="status">
      <i className="fas fa-filter-circle-xmark" aria-hidden="true" />
      <h3>{t("stats.empty.title")}</h3>
      <p>{t("stats.empty.text")}</p>
      <div className="stats-empty-actions">
        {chips.map(({ key, value }) => (
          <button key={`${key}:${value}`} type="button" className="button is-small stats-empty-chip"
            onClick={() => filterComunities(key, bajaString + value)}
            aria-label={t("stats.empty.remove", { filter: labelFor(key, value) })}>
            {labelFor(key, value)} <i className="fas fa-xmark" aria-hidden="true" />
          </button>
        ))}
        <button type="button" className="button is-light is-small" onClick={() => setFilters(DEFAULT_DIRECTORY_FILTERS)}>
          {t("stats.empty.clear")}
        </button>
      </div>
    </div>
  );
}

/**
 * Pestañas por persona (`?panel=`). Son el mismo motor con otras preguntas: los filtros se
 * conservan al cambiar, porque quien mira su provincia como organizadora quiere seguir en ella
 * al pasar a "Mantengo datos".
 */
function PanelTabs({ panel, onChange }) {
  const { t } = useTranslation();
  return (
    <div className="stats-tabs" role="tablist" aria-label={t("stats.panels.label")}>
      {STATS_PANELS.map(({ id }) => (
        <button key={id} type="button" role="tab" aria-selected={panel === id}
          className={`stats-tab${panel === id ? " stats-tab--active" : ""}`}
          onClick={() => onChange(id)}>
          <i className={`fas ${PANEL_ICONS[id]}`} aria-hidden="true" /> {t(`stats.panels.${id}.title`)}
        </button>
      ))}
    </div>
  );
}

const PANEL_ICONS = {
  explore: "fa-compass",
  organize: "fa-people-group",
  support: "fa-handshake",
  maintain: "fa-screwdriver-wrench",
};

/**
 * Número o porcentaje. Un grupo de dos botones con `aria-pressed`, no un switch: las dos
 * opciones tienen nombre propio y ninguna es "apagado".
 */
function MetricToggle({ metric, onChange, disabled = false }) {
  const { t } = useTranslation();
  return (
    <div className="stats-metric" role="group" aria-label={t("stats.metric.label")} title={disabled ? t("stats.compare.metricLocked") : undefined}>
      <span className="stats-metric-label" aria-hidden="true">{t("stats.metric.label")}</span>
      {STATS_METRICS.map((option) => (
        <button key={option} type="button" aria-pressed={metric === option} disabled={disabled}
          className={`stats-metric-option${metric === option ? " stats-metric-option--active" : ""}`}
          onClick={() => onChange(option)}>
          {t(`stats.metric.${option}`)}
        </button>
      ))}
    </div>
  );
}
