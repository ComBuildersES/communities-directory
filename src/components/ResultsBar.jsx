import { useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  useFilters,
  useNumberOfCommunities,
  useNumberOFOnSiteCommunities,
  useAllCommunities,
  useTags,
  useAudience,
  useCommunityActions,
} from "../stores/community.store.js";
import { useSidebarActions } from "../stores/sidebar.store.js";
import { FilterPanel, FilterToggle } from "./FilterPanel.jsx";
import { ViewToggleButton } from "./ViewToggleButton.jsx";
import { bajaString } from "../constants";
import { CopyFilterLink, CopyMemberFilterLink } from "./CopyMemberFilterLink.jsx";
import { ExportOpmlButton } from "./ExportOpmlButton.jsx";
import { SearchFollowButton } from "./SearchFollowButton.jsx";
import { MobileFilterPanel } from "./MobileFilterPanel.jsx";
import { COMMUNITY_SORT } from "../lib/communityCardQuality.js";
import { DEFAULT_DIRECTORY_FILTERS, FILTER_MATCH_KEYS, getActiveFilterEntries } from "../lib/directoryActiveFilters.js";
import { resolveDerivedValueLabel } from "../lib/directoryStats.js";

const ENUM_FILTERS = ["status", "eventFormat", "communityType", "geographicScope"];

function SortControl({ communitySort, onSortChange }) {
  const { t } = useTranslation();
  return (
    <label className="results-sort results-sort--compact">
      <span>{t("resultsBar.sort.short", { defaultValue: t("resultsBar.sort.label") })}</span>
      <span className="select is-small">
        <select value={communitySort} onChange={(event) => onSortChange(event.target.value)}>
          <option value={COMMUNITY_SORT.UP_TO_DATE}>{t("resultsBar.sort.upToDate")}</option>
          <option value={COMMUNITY_SORT.RECENT}>{t("resultsBar.sort.recent")}</option>
        </select>
      </span>
    </label>
  );
}

function FilterGroup({ group, labelFor, removeValue, clearFacet, filters, inPanel }) {
  const { t } = useTranslation();
  const { key, values, category } = group;
  const matchKey = FILTER_MATCH_KEYS[key];
  const matchesAll = matchKey && filters[matchKey]?.includes("all");
  const grouped = values.length > 1 || matchesAll;
  const groupLabel = key === "tags" || key === "targetAudience" || key === "id"
    ? t(`resultsBar.groupLabel.${key}`, { defaultValue: category })
    : category;

  const renderChip = (valueKey, value, showCategory = false) => {
    const label = labelFor(valueKey, value);
    return (
      <span key={`${valueKey}-${value}`} className="results-chip">
        <span className="results-chip-text" title={label}>
          {showCategory && category && <span className="results-chip-category">{category}: </span>}
          {label}
        </span>
        {valueKey === "cbMembers" && (
          <CopyMemberFilterLink {...{ value, filters }} className="results-chip-action" />
        )}
        {valueKey === "id" && !grouped && (
          <CopyFilterLink filters={filters} className="results-chip-action" label={t("favorites.copyLink")} />
        )}
        {valueKey === "id" && !grouped && (
          <ExportOpmlButton ids={values} className="results-chip-action" />
        )}
        <button type="button" className="results-chip-action"
          onClick={(event) => removeValue(valueKey, value, event.currentTarget)}
          aria-label={t("resultsBar.removeFilter", { label })}>
          <i className="fas fa-times" aria-hidden="true" />
        </button>
      </span>
    );
  };

  if (!grouped) return renderChip(key, values[0], true);

  return (
    <details className="results-filter-group"
      onBlur={(event) => {
        if (!inPanel && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !event.currentTarget.open) return;
        event.preventDefault();
        event.currentTarget.open = false;
        event.currentTarget.querySelector("summary")?.focus({ preventScroll: true });
      }}
    >
      <summary className="results-chip">
        <span className="results-chip-text">{groupLabel} · {values.length}</span>
        <i className="fas fa-chevron-down" aria-hidden="true" />
      </summary>
      <div className="results-filter-group-content">
        <div className="results-filter-values">
          {values.map((value) => renderChip(key, value))}
          {matchesAll && renderChip(matchKey, "all")}
        </div>
        {/* El enlace es la copia de seguridad de la lista (src/lib/favoriteCommunities.js). */}
        {key === "id" && (
          <CopyFilterLink filters={filters} className="button is-small is-light" label={t("favorites.copyLink")}>
            <span>{t("favorites.copyLink")}</span>
          </CopyFilterLink>
        )}
        {key === "id" && (
          <ExportOpmlButton ids={values} className="button is-small is-light">
            <span>{t("favorites.exportOpml")}</span>
          </ExportOpmlButton>
        )}
        <button type="button" className="button is-small is-light"
          onClick={(event) => clearFacet(key, event.currentTarget)}>
          {t("resultsBar.clearGroup", { defaultValue: t("tagSearch.clearFilters") })}
        </button>
      </div>
    </details>
  );
}

export function ResultsBar({ view, toggleView, communitySort, onSortChange, onClearSearch, mapProvinceIds = null }) {
  const { t, i18n } = useTranslation();
  const filters = useFilters();
  const allCommunities = useAllCommunities();
  const count = useNumberOfCommunities();
  const countOnSite = useNumberOFOnSiteCommunities();
  const allTags = useTags();
  const allAudience = useAudience();
  const { filterComunities, setFilters } = useCommunityActions();
  const { setSidebarVisibility } = useSidebarActions();
  const summaryRef = useRef(null);
  const total = allCommunities.length;
  const groups = getActiveFilterEntries(filters, total > 0).map(([key, values]) => ({
    key, values, category: key === "openTo" ? t("openTo.title") : t(`resultsBar.filterLabel.${key}`, { defaultValue: key }),
  }));

  const labelFor = (key, value) => {
    if (value === null) return t("resultsBar.anyStatus", { defaultValue: t("resultsBar.filterLabel.status") });
    if (ENUM_FILTERS.includes(key)) return t(`${key}.${value}`, { defaultValue: value });
    const derivedLabel = resolveDerivedValueLabel(key, value, { t, locale: i18n.resolvedLanguage });
    if (derivedLabel !== null) return derivedLabel;
    switch (key) {
      case "tags": return allTags.find((tag) => tag.id === value)?.label ?? value;
      case "targetAudience": return allAudience.find((audience) => audience.id === value)?.label ?? value;
      case "openTo": return t(`openTo.labels.${value}`, { defaultValue: value });
      case "langs": return t(`language.${value}`, { defaultValue: value.toUpperCase() });
      case "humanValidated": return t(value === "true" ? "review.chipReviewed" : "review.chipPending");
      case "parentId": return allCommunities.find((community) => String(community.id) === value)?.name ?? value;
      case "cbMembers": return `@${value}`;
      case "id": return allCommunities.find((community) => String(community.id) === value)?.name ?? `#${value}`;
      case "tagMatch": return t("topicExplorer.all");
      case "audienceMatch": return t("topicExplorer.audience.all");
      default: return value;
    }
  };

  const recoverFocus = (control) => {
    const group = control.closest("details");
    const panel = control.closest("dialog");
    requestAnimationFrame(() => {
      if (control === document.activeElement || panel?.contains(document.activeElement)) return;
      const fallback = group?.isConnected ? group.querySelector("summary") : panel?.open ? panel : summaryRef.current;
      fallback?.focus({ preventScroll: true });
    });
  };

  const removeValue = (key, value, control) => {
    if (value === null) setFilters({ ...filters, status: DEFAULT_DIRECTORY_FILTERS.status });
    else filterComunities(key, bajaString + value);
    recoverFocus(control);
  };

  const clearFacet = (key, control) => {
    const nextFilters = { ...filters };
    if (key === "status") nextFilters.status = DEFAULT_DIRECTORY_FILTERS.status;
    else delete nextFilters[key];
    setFilters(nextFilters);
    recoverFocus(control);
  };

  const clearFilters = (event) => {
    recoverFocus(event.currentTarget);
    setFilters(DEFAULT_DIRECTORY_FILTERS);
    onClearSearch?.();
  };

  const clearButton = () => (
    <button type="button" className="button is-small is-light results-clear" onClick={clearFilters}>
      {t("resultsBar.clearFilters", { defaultValue: t("tagSearch.clearFilters") })}
    </button>
  );
  const renderGroup = (group, inPanel = false) => (
    <FilterGroup key={group.key} {...{ group, labelFor, removeValue, clearFacet, filters, inPanel }} />
  );
  const displayCount = view === "map" ? countOnSite : count;
  const suffix = view === "map" ? t("resultsBar.suffixMap") : t("resultsBar.suffixList");
  const showTotal = total !== displayCount && (groups.length > 0 || filters.status?.length > 0);
  const overflow = groups.slice(2).reduce((sum, group) => sum + group.values.length, 0);

  return (
    <>
      <div className="results-bar">
        <div className="results-toolbar">
          <div className="results-summary" ref={summaryRef} tabIndex={-1}>
            <span className="results-count" role="status" aria-live="polite" aria-atomic="true">
              <strong>{displayCount}</strong>
              {showTotal && <span className="results-count-total"> {t("resultsBar.ofTotal", { total })}</span>}
              {" "}{suffix}
            </span>
          </div>
          <div className="results-bar__controls">
            {view === "list" && <SortControl {...{ communitySort, onSortChange }} />}
            <SearchFollowButton filters={filters} mapProvinceIds={mapProvinceIds} />
            <FilterToggle className="results-filter-toggle" />
            <ViewToggleButton view={view} toggleView={toggleView} />
          </div>
        </div>
        {groups.length > 0 && (
          <div className="results-active">
            <div className="results-chips">
              {groups.slice(0, 2).map((group) => renderGroup(group))}
              {overflow > 0 && (
                <button type="button" className="button is-small is-light results-more"
                  aria-controls="directory-filters"
                  aria-label={t("resultsBar.moreFilters", { count: overflow, defaultValue: t("resultsBar.showFilters") })}
                  onClick={() => {
                    setSidebarVisibility(true);
                    requestAnimationFrame(() => document.getElementById("directory-filters")?.focus());
                  }}>+{overflow}</button>
              )}
            </div>
            {clearButton()}
          </div>
        )}
      </div>
      <FilterPanel actions={groups.length > 0 && clearButton()}
        renderMobile={({ close, portalTarget }) => (
          <MobileFilterPanel {...{
            view, communitySort, onSortChange, displayCount, filters, groups, allTags, allAudience,
            allCommunities, labelFor, clearFacet, close, portalTarget,
          }} />
        )}>
        {groups.length > 0 && (
          <div className="filter-panel-summary">
            <div className="filter-panel-active">
              <div className="results-filter-values">{groups.map((group) => renderGroup(group, true))}</div>
              {clearButton()}
            </div>
          </div>
        )}
      </FilterPanel>
    </>
  );
}
