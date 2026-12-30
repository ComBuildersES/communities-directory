import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { bajaString } from "../../constants";
import { useCommunityActions } from "../../stores/community.store.js";
import { useSidebarActions } from "../../stores/sidebar.store.js";
import { DEFAULT_DIRECTORY_FILTERS, getActiveFilterEntries } from "../../lib/directoryActiveFilters.js";
import { percentOf, SAMPLE_THRESHOLDS } from "../../lib/statsView.js";
import { TagSearch } from "../TagSearch/TagSearch.jsx";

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
  // Sin resultados no se pinta ninguna sección: un índice que no lleva a ninguna parte sobra.
  if (!sections.length) return null;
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
 * Raíl fijo, por orden de uso: lo que se está mirando (total y «Ver»), el índice de secciones,
 * los filtros (chips, el buscador del directorio y «Más filtros») y, plegadas, las herramientas
 * (número o porcentaje, comparar grupos, compartir como imagen). Antes el índice iba al final, por
 * debajo del borde de la pantalla, detrás de herramientas que se usan una vez; y las cifras clave
 * repetían lo que ya dicen sus gráficas.
 *
 * En móvil el raíl va arriba sin fijar (sin índice: va en la franja de chips), y lo fijo es una
 * barra al pie (`stats-dock`) con el total, «Filtros» y «Ver».
 */
export function StatsRail({ summary, reference, filters, labelFor, sections, activeSection, onGoToSection, onShowList, onShareImage, metricToggle = null, compare = null, comparing = false }) {
  // El raíl es fijo: lo que el desplegable de búsqueda deje por debajo de la ventana no se alcanza
  // con el scroll de la página. Se limita al hueco que queda bajo el campo.
  const fitSearchDropdown = (event) => {
    const slot = event.currentTarget;
    const room = window.innerHeight - slot.getBoundingClientRect().bottom - 16;
    slot.style.setProperty("--stats-rail-dropdown-max", `${Math.max(200, Math.round(room))}px`);
  };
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
  // El panel de filtros se abre encima (modal): no mueve el contenido ni sube la página.
  const openFilters = () => setSidebarVisibility(true);

  const showList = (short = false) => (
    <button type="button" className="stats-rail-show" onClick={onShowList} disabled={summary.total === 0}>
      {t(short ? "stats.rail.showShort" : "stats.summary.showList", { count: summary.total })} <i className="fas fa-arrow-right" aria-hidden="true" />
    </button>
  );

  return (
    <>
      <aside className="stats-rail" aria-label={t("stats.rail.label")}>
        <StatsSectionIndex sections={sections} active={activeSection} onGo={onGoToSection} variant="rail" />

        <div className="stats-rail-block">
          <div className="stats-rail-block-head">
            <span className="stats-rail-caption">{t("stats.rail.filters")}</span>
            {chips.length > 0 && (
              <button type="button" className="stats-rail-clear" onClick={clear}>{t("stats.rail.clear")}</button>
            )}
          </div>
          {/* El resultado, junto a los filtros que lo producen: «con esto salen 36». Una línea, y la
              lista como enlace: mientras se exploran las gráficas no es la acción principal. */}
          <div className="stats-rail-result" role="status" aria-live="polite" aria-atomic="true">
            <p>
              <strong className="stats-rail-number">{summary.total}</strong>{" "}
              {reference
                ? t("stats.rail.resultOf", { count: summary.total, total: reference.total, percent: percentOf(summary.total, reference.total) })
                : t("stats.rail.result", { count: summary.total })}
            </p>
            {summary.total > 0 && (
              <button type="button" className="stats-rail-result-link" onClick={onShowList}>
                {t("stats.rail.showList")} <i className="fas fa-arrow-right" aria-hidden="true" />
              </button>
            )}
            {/* Con tan pocas, las gráficas describen esas comunidades, no un reparto. Es un dato
                sobre la cifra, no un error: va junto a ella, en gris, y no empuja el panel. */}
            {summary.total > 0 && summary.total < SAMPLE_THRESHOLDS.insufficient && (
              <p className="stats-rail-note">{t("stats.rail.few", { count: summary.total })}</p>
            )}
          </div>
          {chips.length > 0 && (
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
          {/* El buscador del directorio, aquí: filtra el panel y no saca de él. */}
          <div className="stats-rail-search" onFocus={fitSearchDropdown}>
            <TagSearch variant="rail" />
          </div>
          <button type="button" className="stats-rail-filters" onClick={openFilters} aria-controls="directory-filters">
            <i className="fas fa-sliders" aria-hidden="true" /> {t("stats.rail.moreFilters")}
          </button>
          {chips.length === 0 && <p className="stats-rail-empty">{t("stats.rail.noFilters")}</p>}
        </div>

        {/* Plegadas: se usan una vez. Comparando se abren solas, porque entonces son lo importante. */}
        <details className="stats-rail-tools" open={comparing || undefined}>
          <summary className="stats-rail-caption">{t("stats.rail.tools")}</summary>
          <div className="stats-rail-tools-body">
            {metricToggle}
            {compare}
            {onShareImage && (
              <button type="button" className="stats-rail-share" onClick={onShareImage} disabled={summary.total === 0}>
                <i className="fas fa-image" aria-hidden="true" /> {t("stats.share.open")}
              </button>
            )}
          </div>
        </details>
      </aside>

      <div className="stats-dock">
        <span className="stats-dock-total">
          <strong>{summary.total}</strong>{" "}
          <span>{reference ? t("stats.rail.ofBaseShort", { total: reference.total }) : t("stats.rail.result", { count: summary.total })}</span>
        </span>
        {/* Sin el buscador fijo de arriba, los filtros se abren desde aquí. */}
        <button type="button" className="stats-dock-filters" onClick={openFilters} aria-controls="directory-filters" aria-haspopup="dialog">
          <i className="fas fa-sliders" aria-hidden="true" /> {chips.length > 0 ? t("stats.rail.filtersCount", { count: chips.length }) : t("stats.rail.filters")}
        </button>
        {showList(true)}
      </div>
    </>
  );
}
