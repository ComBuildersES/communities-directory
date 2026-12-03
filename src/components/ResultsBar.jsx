import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  useFilters,
  useNumberOfCommunities,
  useNumberOFOnSiteCommunities,
  useAllCommunities,
  useTags,
  useAudience,
  useCommunityActions,
  useChildrenByParentId,
} from "../stores/community.store.js";
import { useSidebarActions, useSideBarVisible } from "../stores/sidebar.store.js";
import { ViewToggleButton } from "./ViewToggleButton.jsx";
import { bajaString } from "../constants";
import { COMMUNITY_LANGUAGE_OPTIONS } from "../lib/communityLanguages.js";
import { COMMUNITY_SORT } from "../lib/communityCardQuality.js";

const FILTER_LABEL_KEYS = {
  openTo: "openTo.title",
  status: "resultsBar.filterLabel.status",
  eventFormat: "resultsBar.filterLabel.eventFormat",
  geographicScope: "resultsBar.filterLabel.geographicScope",
  communityType: "resultsBar.filterLabel.communityType",
  langs: "resultsBar.filterLabel.langs",
  tags: "resultsBar.filterLabel.tags",
  tagMatch: "topicExplorer.modeLabel",
  targetAudience: "resultsBar.filterLabel.targetAudience",
  audienceMatch: "topicExplorer.audience.modeLabel",
  name: "resultsBar.filterLabel.name",
  nameQuery: "resultsBar.filterLabel.nameQuery",
  parentId: "resultsBar.filterLabel.parentId",
  humanValidated: "resultsBar.filterLabel.humanValidated",
  cbMembers: "resultsBar.filterLabel.cbMembers",
};

export function ResultsBar({ view, toggleView, communitySort, onSortChange }) {
  const { t } = useTranslation();
  const filters = useFilters();
  const allCommunities = useAllCommunities();
  const total = allCommunities.length;
  const count = useNumberOfCommunities();
  const countOnSite = useNumberOFOnSiteCommunities();
  const allTags = useTags();
  const allAudience = useAudience();
  const { filterComunities } = useCommunityActions();
  const childrenByParentId = useChildrenByParentId();
  const { toggleSidebar } = useSidebarActions();
  const isVisible = useSideBarVisible();

  const tagsMap = useMemo(
    () => Object.fromEntries(allTags.map((t) => [t.id, t.label])),
    [allTags]
  );

  const audienceMap = useMemo(
    () => Object.fromEntries(allAudience.map((a) => [a.id, a.label])),
    [allAudience]
  );
  const languagesMap = useMemo(
    () => Object.fromEntries(
      COMMUNITY_LANGUAGE_OPTIONS.map((code) => [code, t(`language.${code}`, { defaultValue: code.toUpperCase() })])
    ),
    [t]
  );

  const parentIdNameMap = useMemo(
    () => Object.fromEntries(allCommunities.filter((c) => childrenByParentId.has(c.id)).map((c) => [String(c.id), c.name])),
    [allCommunities, childrenByParentId]
  );

  const chips = Object.entries(filters).filter(([key]) =>
    (key !== 'tagMatch' || filters.tags?.length > 0) && (key !== 'audienceMatch' || filters.targetAudience?.length > 0)
  ).flatMap(([key, values]) =>
    values.map((value) => ({
      key,
      value,
      label:
        key === 'tagMatch'
          ? t('topicExplorer.all')
          : key === 'audienceMatch'
          ? t('topicExplorer.audience.all')
          : key === "openTo"
          ? t(`openTo.labels.${value}`, { defaultValue: value })
          : key === "langs"
          ? (languagesMap[value] || value.toUpperCase())
          : key === "tags"
            ? (tagsMap[value] || value)
            : key === "targetAudience"
              ? (audienceMap[value] || value)
              : key === "status" || key === "eventFormat" || key === "communityType" || key === "geographicScope"
                ? t(`${key}.${value}`, { defaultValue: value })
                : key === "humanValidated"
                  // El chip no lleva recuento: el del sidebar cuenta el dataset entero, y
                  // aquí al lado ya está el número de resultados del filtro aplicado.
                  ? t(value === "true" ? "review.chipReviewed" : "review.chipPending")
                  : key === "parentId"
                    ? (parentIdNameMap[value] || value)
                    : key === "cbMembers"
                      ? `@${value}`
                      : value,
      category: key === "parentId" ? null : (FILTER_LABEL_KEYS[key] ? t(FILTER_LABEL_KEYS[key]) : key),
    }))
  );

  const displayCount = view === "map" ? countOnSite : count;
  const suffix =
    view === "map" ? t("resultsBar.suffixMap") : t("resultsBar.suffixList");
  const showTotal = chips.length > 0 && total !== displayCount;

  return (
    <div className="results-bar">
      <div className="results-summary" tabIndex={-1}>
        <span className="results-count" role="status" aria-live="polite" aria-atomic="true">
          <strong>{displayCount}</strong>
          {showTotal && <span className="results-count-total"> {t("resultsBar.ofTotal", { total })}</span>}
          {" "}{suffix}
        </span>

        {chips.length > 0 && (
          <div className="results-chips">
            {chips.map(({ key, value, label, category }) => (
              <span key={`${key}-${value}`} className="results-chip">
                {category && <span className="results-chip-category">{category}:</span>}
                {label}
                <button
                  className="results-chip-remove"
                  onClick={() => filterComunities(key, bajaString + value)}
                  aria-label={t("resultsBar.removeFilter", { label })}
                >
                  <i className="fas fa-times"></i>
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="results-bar__controls">
        {view === "list" && (
          <label className="results-sort">
            <span>{t("resultsBar.sort.label")}</span>
            <span className="select is-small">
              <select value={communitySort} onChange={(event) => onSortChange(event.target.value)}>
                <option value={COMMUNITY_SORT.UP_TO_DATE}>{t("resultsBar.sort.upToDate")}</option>
                <option value={COMMUNITY_SORT.RECENT}>{t("resultsBar.sort.recent")}</option>
              </select>
            </span>
          </label>
        )}
        <button
          type="button"
          className={`button is-small ${isVisible ? "is-primary" : "is-light"}`}
          onClick={toggleSidebar}
          title={isVisible ? t("resultsBar.hideFilters") : t("resultsBar.showFilters")}
        >
          <span className="icon"><i className="fas fa-sliders"></i></span>
          <span>{t("resultsBar.filters")}</span>
        </button>
        <ViewToggleButton view={view} toggleView={toggleView} />
      </div>
    </div>
  );
}
