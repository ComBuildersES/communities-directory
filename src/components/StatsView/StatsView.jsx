import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { buildChartStats, buildStatsSummary, domainFor, getStatsPanel, hasReferenceGap, isValueSelected, referenceFilters, SAMPLE_THRESHOLDS, STATS_METRICS, STATS_PANELS, visibleSectionCharts, withoutFilter } from "../../lib/statsView.js";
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
import { StatsCompareChart, StatsComparePicker, StatsCompareSummary } from "./StatsCompare.jsx";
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
  const [compareOpen, setCompareOpen] = useState(false);
  const [expandedSections, setExpandedSections] = useState(() => new Set());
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
            population={population} specialization={specialization} familyOptions={familyOptions} measure={mapMeasure} onMeasure={setMapMeasure} />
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
          <SectionCharts section={section} filters={filters} expanded={expandedSections.has(section.id)}
            onExpand={(open) => setExpandedSections((current) => {
              const next = new Set(current);
              if (open) next.add(section.id); else next.delete(section.id);
              return next;
            })}
            render={({ field, limit, kind }) => {
              const ChartComponent = kind === "segments" ? StatsSegmentedBar : StatsBarChart;
              return (
                <ChartComponent key={field} field={field} limit={limit} stats={charts[field]} labelFor={labelFor}
                  onToggle={toggle} metric={metric} locale={locale} />
              );
            }} />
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
              {/* Cómo se leen las cifras, a un toque y al principio: al pie, siete párrafos que casi
                  nadie alcanzaba. */}
              <button type="button" className="stats-help-button" popoverTarget="stats-method"
                aria-label={t("stats.method.title")} title={t("stats.method.title")}>
                <i className="fas fa-circle-info" aria-hidden="true" />
              </button>
            </h2>
        </div>
        <PanelTabs panel={panel} onChange={onPanelChange} />
      </header>
      <div id="stats-method" popover="auto" className="stats-method">
        <h3>{t("stats.method.title")}</h3>
        <ul>
          {METHOD_ITEMS.map((key) => (
            <li key={key}><strong>{t(`stats.method.${key}.lead`)}</strong> {t(`stats.method.${key}.text`)}</li>
          ))}
        </ul>
        <button type="button" className="button is-small is-light" popoverTarget="stats-method" popoverTargetAction="hide">
          {t("stats.method.close")}
        </button>
      </div>
      <p className="stats-panel-lead">{t(`stats.panels.${getStatsPanel(panel).id}.lead`)}</p>

      <StatsSectionIndex sections={summary.total === 0 ? [] : sectionIds} active={activeSection} onGo={goToSection} variant="strip" />

      <div className="stats-layout">
        <StatsRail summary={summary} reference={referenceSummary} filters={filters} labelFor={labelFor}
          sections={summary.total === 0 ? [] : sectionIds} activeSection={activeSection} onGoToSection={goToSection}
          onShowList={onShowList} onShowMap={onShowMap} />

        <div className="stats-content">
          {summary.total > 0 && (
            <StatsToolbar comparing={comparing} hasSplit={Boolean(split)} compareOpen={compareOpen}
              onOpenCompare={() => setCompareOpen(true)} onCloseCompare={() => setCompareOpen(false)}
              metricToggle={<MetricToggle metric={comparing ? "share" : metric} onChange={onMetricChange} disabled={comparing} />}
              onShareImage={() => setShareOpen(true)}
              summary={split && (
                <StatsCompareSummary split={split} groups={comparing ? grouping.groups : []} labelFor={labelFor}
                  referenceTotal={grouping.referenceTotal} overlap={grouping.overlap} generalistsExcluded={grouping.generalistsExcluded}
                  onShowGroup={showGroup} onStop={() => onSplitChange(null)}
                  onRemove={(value) => {
                    const next = split.values.filter((entry) => entry !== value);
                    onSplitChange(next.length ? { field: split.field, values: next } : null);
                  }} />
              )}>
              <StatsComparePicker data={data} index={index} filters={filters} split={split} labelFor={labelFor}
                onChange={onSplitChange} groups={comparing ? grouping.groups : []} overlap={grouping.overlap}
                generalistsExcluded={grouping.generalistsExcluded} referenceTotal={grouping.referenceTotal} onShowGroup={showGroup}
                inDialog onDone={() => setCompareOpen(false)} />
            </StatsToolbar>
          )}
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

const METHOD_ITEMS = ["filter", "crossfilter", "reference", "share", "missing"];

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
/**
 * Herramientas de las gráficas, en una fila encima de ellas: número o porcentaje, comparar grupos
 * y crear infografía. El selector de grupos se abre en un diálogo modal; mientras se compara, bajo
 * la barra queda sólo una línea con los grupos. Desplegado en la página empujaba el mapa.
 */
function StatsToolbar({ metricToggle, comparing, hasSplit, compareOpen, onOpenCompare, onCloseCompare, onShareImage, summary, children }) {
  const { t } = useTranslation();
  const dialogRef = useRef(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (compareOpen && !dialog.open) dialog.showModal();
    if (!compareOpen && dialog.open) dialog.close();
  }, [compareOpen]);
  return (
    <div className="stats-toolbar-wrap">
      <div className="stats-toolbar" role="toolbar" aria-label={t("stats.rail.tools")}>
        {metricToggle}
        <button type="button" className={`stats-toolbar-button${hasSplit ? " stats-toolbar-button--active" : ""}`}
          aria-haspopup="dialog" onClick={onOpenCompare}>
          <i className="fas fa-code-compare" aria-hidden="true" /> {t(comparing ? "stats.compare.edit" : "stats.compare.title")}
        </button>
        <button type="button" className="stats-toolbar-button stats-toolbar-share" onClick={onShareImage}>
          <i className="fas fa-image" aria-hidden="true" /> {t("stats.share.open")}
        </button>
      </div>
      {summary}
      <dialog ref={dialogRef} className="stats-compare-dialog" aria-label={t("stats.compare.title")}
        onClose={onCloseCompare}
        onClick={(event) => { if (event.target === event.currentTarget) onCloseCompare(); }}>
        {compareOpen && children}
      </dialog>
    </div>
  );
}

/**
 * Rejilla de gráficas de una sección; las secundarias, detrás de «Ver N gráficas más: …», que
 * nombra cuáles para que nadie tenga que abrirlo para saber qué hay.
 */
function SectionCharts({ section, filters, expanded, onExpand, render }) {
  const { t, i18n } = useTranslation();
  const { shown, hidden } = visibleSectionCharts(section, filters, expanded);
  const canCollapse = expanded && section.charts.some((chart) => chart.secondary);
  const names = new Intl.ListFormat(i18n.resolvedLanguage, { type: "conjunction" })
    .format(hidden.map(({ field }) => t(`stats.charts.${field}.title`)));
  return (
    <>
      <div className="stats-grid">{shown.map(render)}</div>
      {hidden.length > 0 && (
        <button type="button" className="stats-section-more" aria-expanded="false" onClick={() => onExpand(true)}>
          <i className="fas fa-chevron-down" aria-hidden="true" /> {t("stats.section.more", { count: hidden.length, names })}
        </button>
      )}
      {canCollapse && (
        <button type="button" className="stats-section-more" aria-expanded="true" onClick={() => onExpand(false)}>
          <i className="fas fa-chevron-up" aria-hidden="true" /> {t("stats.section.less")}
        </button>
      )}
    </>
  );
}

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
