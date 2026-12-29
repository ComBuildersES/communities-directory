import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { bajaString } from "../../constants";
import { useCommunityActions } from "../../stores/community.store.js";
import { useSidebarActions } from "../../stores/sidebar.store.js";
import { DEFAULT_DIRECTORY_FILTERS, getActiveFilterEntries } from "../../lib/directoryActiveFilters.js";
import { isValueSelected, percentOf } from "../../lib/statsView.js";

/**
 * Índice de secciones. `rail`: lista vertical dentro del raíl (escritorio). `strip`: chips en
 * una franja fija arriba (móvil), con desplazamiento horizontal.
 */
export function StatsSectionIndex({ sections, active, onGo, variant = "rail" }) {
  const { t } = useTranslation();
  const navRef = useRef(null);
  // En la franja, el chip activo tiene que verse: sin esto, "Estado y ámbito" queda fuera por
  // la derecha justo cuando se está leyendo. Se desplaza la franja, nunca la página.
  useEffect(() => {
    const nav = navRef.current;
    if (variant !== "strip" || !nav || nav.scrollWidth <= nav.clientWidth) return;
    const item = nav.querySelector(".stats-index-item--active");
    if (!item) return;
    const left = item.offsetLeft - (nav.clientWidth - item.offsetWidth) / 2;
    nav.scrollTo({ left: Math.max(0, left), behavior: "auto" });
  }, [active, variant]);
  return (
    <nav ref={navRef} className={`stats-index stats-index--${variant}`} aria-label={t("stats.rail.index")}>
      <ul>
        {sections.map((id) => (
          <li key={id}>
            <button type="button" className={`stats-index-item${active === id ? " stats-index-item--active" : ""}`}
              aria-current={active === id ? "true" : undefined} onClick={() => onGo(id)}>
              {t(`stats.sections.${id}.title`)}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Raíl fijo: lo que se está mirando, a la vista mientras se recorren las gráficas. Pulsar una
 * barra cambia este número al instante, así que ya no hace falta volver arriba para ver qué ha
 * pasado. En móvil el raíl va arriba sin fijar, y lo fijo es una barra al pie (`stats-dock`).
 */
export function StatsRail({ summary, reference, filters, labelFor, sections, activeSection, onGoToSection, onShowList, onToggle, onShareImage, compare = null }) {
  const { t } = useTranslation();
  const { filterComunities, setFilters } = useCommunityActions();
  const groups = getActiveFilterEntries(filters, true);
  const chips = groups.flatMap(([key, values]) => values.map((value) => ({ key, value })));
  const categoryOf = (key) => (key === "openTo" ? t("openTo.title") : t(`resultsBar.filterLabel.${key}`, { defaultValue: key }));
  const remove = ({ key, value }) => {
    if (value === null) setFilters({ ...filters, status: DEFAULT_DIRECTORY_FILTERS.status });
    else filterComunities(key, bajaString + value);
  };
  const clear = () => setFilters(DEFAULT_DIRECTORY_FILTERS);
  const { setSidebarVisibility } = useSidebarActions();
  // Los filtros del directorio viven en la barra de arriba, y desde abajo del panel no se ven:
  // el botón abre ese mismo panel y, en escritorio, sube hasta él (en móvil es un diálogo).
  const openFilters = () => {
    setSidebarVisibility(true);
    if (window.matchMedia?.("(max-width: 700px)").matches) return;
    requestAnimationFrame(() => {
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      // El panel se abre bajo la barra de resultados, arriba del todo.
      window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
      document.getElementById("directory-filters")?.focus({ preventScroll: true });
    });
  };
  const filtersButton = () => (
    <button type="button" className="stats-rail-filters" onClick={openFilters} aria-controls="directory-filters">
      <i className="fas fa-sliders" aria-hidden="true" /> {t("stats.rail.moreFilters")}
    </button>
  );
  const ofBase = reference
    ? t("stats.rail.ofBase", { total: reference.total, percent: percentOf(summary.total, reference.total) })
    : t("stats.rail.base");

  const showList = (short = false) => (
    <button type="button" className="stats-rail-show" onClick={onShowList} disabled={summary.total === 0}>
      {t(short ? "stats.rail.showShort" : "stats.summary.showList", { count: summary.total })} <i className="fas fa-arrow-right" aria-hidden="true" />
    </button>
  );

  return (
    <>
      <aside className="stats-rail" aria-label={t("stats.rail.label")}>
        <div className="stats-rail-total" role="status" aria-live="polite" aria-atomic="true">
          <span className="stats-rail-caption">{t("stats.rail.current")}</span>
          <span className="stats-rail-number">{summary.total}</span>
          <span className="stats-rail-base">{ofBase}</span>
        </div>
        {showList()}
        {onShareImage && (
          <button type="button" className="stats-rail-share" onClick={onShareImage} disabled={summary.total === 0}>
            <i className="fas fa-image" aria-hidden="true" /> {t("stats.share.open")}
          </button>
        )}

        <div className="stats-rail-block">
          <div className="stats-rail-block-head">
            <span className="stats-rail-caption">{t("stats.rail.filters")}</span>
            {chips.length > 0 && (
              <button type="button" className="stats-rail-clear" onClick={clear}>{t("stats.rail.clear")}</button>
            )}
          </div>
          {filtersButton()}
          {chips.length === 0 ? (
            <p className="stats-rail-empty">{t("stats.rail.noFilters")}</p>
          ) : (
            <ul className="stats-rail-chips">
              {chips.map((chip) => {
                const label = labelFor(chip.key, chip.value);
                return (
                  <li key={`${chip.key}-${chip.value}`} className="stats-rail-chip">
                    <span className="stats-rail-chip-text" title={`${categoryOf(chip.key)}: ${label}`}>
                      <span className="stats-rail-chip-category">{categoryOf(chip.key)}:</span> {label}
                    </span>
                    <button type="button" onClick={() => remove(chip)} aria-label={t("resultsBar.removeFilter", { label })}>
                      <i className="fas fa-times" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {compare}

        <div className="stats-rail-block">
          <span className="stats-rail-caption">{t("stats.rail.keyFigures")}</span>
          <ul className="stats-rail-kpis">
            <Kpi label={t("stats.summary.withAgenda")} part={summary.withAgenda} total={summary.total}
              reference={reference && percentOf(reference.withAgenda, reference.total)}
              selected={isValueSelected(filters, "eventPlatforms", "ote")} onToggle={() => onToggle("eventPlatforms", "ote")} />
            <Kpi label={t("stats.summary.withContact")} part={summary.withContact} total={summary.total}
              reference={reference && percentOf(reference.withContact, reference.total)}
              selected={isValueSelected(filters, "directContact", "true")} onToggle={() => onToggle("directContact", "true")} />
            <li className="stats-kpi">
              <span className="stats-kpi-label">{t("stats.summary.provinces")}</span>
              <span className="stats-kpi-value">
                {summary.provinces} <small>{t("stats.summary.of", { total: summary.provincesTotal })}</small>
              </span>
            </li>
          </ul>
        </div>

        <StatsSectionIndex sections={sections} active={activeSection} onGo={onGoToSection} variant="rail" />
      </aside>

      <div className="stats-dock">
        <span className="stats-dock-total">
          <strong>{summary.total}</strong>{" "}
          {/* En móvil el botón "Filtros" ya está fijo arriba, en el buscador: aquí sólo cabe la cifra. */}
          <span>{reference ? t("stats.rail.ofBaseShort", { total: reference.total }) : t("stats.rail.base")}</span>
        </span>
        {chips.length > 0 && (
          <button type="button" className="stats-rail-clear" onClick={clear}>
            {t("stats.rail.clearCount", { count: chips.length })}
          </button>
        )}
        {showList(true)}
      </div>
    </>
  );
}

/** Cifra clave que además es un filtro, con la de la base al lado si hay más filtros. */
function Kpi({ label, part, total, reference, selected, onToggle }) {
  const { t } = useTranslation();
  return (
    <li>
      <button type="button" className={`stats-kpi stats-kpi--toggle${selected ? " stats-kpi--selected" : ""}`}
        aria-pressed={selected} onClick={onToggle}
        title={t(selected ? "stats.summary.removeFilter" : "stats.summary.addFilter")}>
        <span className="stats-kpi-label">
          {selected && <i className="fas fa-check" aria-hidden="true" />} {label}
        </span>
        <span className="stats-kpi-value">
          {part} <small>{t("stats.summary.percent", { percent: percentOf(part, total) })}</small>
          {reference != null && <small className="stats-kpi-ref"> · {t("stats.rail.basePercent", { percent: reference })}</small>}
        </span>
      </button>
    </li>
  );
}
