import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { bajaString } from "../constants";
import { COMMUNITY_SORT } from "../lib/communityCardQuality.js";
import { COMMUNITY_LANGUAGE_OPTIONS } from "../lib/communityLanguages.js";
import { availableOpenToOptions } from "../lib/communityOpenTo.js";
import { COMMUNITY_TYPE_OPTIONS, EVENT_FORMAT_OPTIONS } from "../lib/communitySubmission.js";
import { FILTER_MATCH_KEYS } from "../lib/directoryActiveFilters.js";
import { searchTopics, withTopicSelection } from "../lib/topicExplorer.js";
import { useCommunityActions } from "../stores/community.store.js";
import { CopyMemberFilterLink } from "./CopyMemberFilterLink.jsx";
import { InfoTooltip } from "./OpenToOptions.jsx";

const SORT_LABEL_KEYS = {
  [COMMUNITY_SORT.UP_TO_DATE]: "resultsBar.sort.upToDate",
  [COMMUNITY_SORT.RECENT]: "resultsBar.sort.recent",
};
const STATUS_OPTIONS = ["active", "inactive", "unknown"];

function CatalogControls({ facet, query, setQuery, selected, filters, portalTarget }) {
  const { t } = useTranslation();
  const { setFilters } = useCommunityActions();
  const isAudience = facet === "targetAudience";
  const prefix = isAudience ? "topicExplorer.audience" : "topicExplorer";
  const mode = filters[FILTER_MATCH_KEYS[facet]]?.includes("all") ? "all" : "any";
  return (
    <div className="mobile-filter-catalog-controls">
      <input type="search" className="input" value={query} onChange={(event) => setQuery(event.target.value)}
        aria-label={t(`${prefix}.searchLabel`)} placeholder={t(`${prefix}.searchLabel`)} />
      {selected.length > 1 && (
        <div className="mobile-filter-match">
          <label>
            <span>{t(`${prefix}.combine`)}</span>
            <span className="select is-small">
              <select value={mode} onChange={(event) => setFilters(
                withTopicSelection(filters, selected, event.target.value, isAudience ? "audience" : "topics")
              )}>
                <option value="any">{t(`${prefix}.any`)}</option>
                <option value="all">{t(`${prefix}.all`)}</option>
              </select>
            </span>
          </label>
          <InfoTooltip className="mobile-filter-icon" label={t(`${prefix}.modeHelpLabel`)}
            text={t(`${prefix}.modeHelp`)} portalTarget={portalTarget} />
        </div>
      )}
    </div>
  );
}

function FacetOptions({ section, filters, labelFor, portalTarget }) {
  const { t } = useTranslation();
  const { filterComunities } = useCommunityActions();
  const [query, setQuery] = useState("");
  const { key, label, catalog } = section;
  const selected = filters[key] ?? [];
  // Mantener el orden al marcar evita que una fila cambie de sitio bajo el dedo.
  const [selectedOnEntry] = useState(() => new Set(selected));
  const options = [...new Set([...(section.values ?? []), ...selected])];
  const term = query.trim();
  const displayed = catalog && term
    ? searchTopics(catalog, term).map((item) => item.id)
    : options.sort((a, b) => Number(selectedOnEntry.has(b)) - Number(selectedOnEntry.has(a)));
  return (
    <>
      {catalog && <CatalogControls facet={key} {...{ query, setQuery, selected, filters, portalTarget }} />}
      <ul className="mobile-filter-options" aria-label={label}>
        {displayed.map((value) => {
          const option = labelFor(key, value);
          const checked = selected.includes(value);
          return (
            <li className="mobile-filter-option" key={value}>
              <label>
                <input type="checkbox" checked={checked}
                  onChange={() => filterComunities(key, checked ? bajaString + value : value)} />
                <span>{option}</span>
              </label>
              {(key === "communityType" || key === "openTo") && (
                <InfoTooltip className="mobile-filter-icon" label={t("openTo.info", { option })}
                  text={t(key === "openTo" ? `openTo.descriptions.${value}` : `sidebar.communityTypeDescriptions.${value}`)}
                  portalTarget={portalTarget} />
              )}
              {key === "cbMembers" && checked && (
                <CopyMemberFilterLink className="mobile-filter-icon" {...{ value, filters }} />
              )}
            </li>
          );
        })}
      </ul>
      {catalog && displayed.length === 0 && (
        <p className="mobile-filter-empty" role="status">
          {t(key === "tags" ? "topicExplorer.noTopics" : "topicExplorer.audience.noTopics")}
        </p>
      )}
    </>
  );
}

export function MobileFilterPanel({
  view, communitySort, onSortChange, displayCount, filters, groups, allTags, allAudience,
  allCommunities, labelFor, clearFacet, close, portalTarget,
}) {
  const { t } = useTranslation();
  const [sectionKey, setSectionKey] = useState(null);
  const bodyRef = useRef(null);
  const headingRef = useRef(null);
  const menuRefs = useRef(new Map());
  const returnTo = useRef(null);

  const sections = [
    ...(view === "list" ? [{ key: "sort", label: t("resultsBar.sort.label") }] : []),
    { key: "tags", label: t("topicExplorer.tabs.topics"), catalog: allTags, values: allTags.map(({ id }) => id) },
    { key: "targetAudience", label: t("topicExplorer.tabs.audience"), catalog: allAudience, values: allAudience.map(({ id }) => id) },
    { key: "communityType", label: t("mobileFilters.communityType"), values: COMMUNITY_TYPE_OPTIONS },
    { key: "eventFormat", label: t("mobileFilters.eventFormat"), values: EVENT_FORMAT_OPTIONS },
    { key: "status", label: t("resultsBar.filterLabel.status"), values: STATUS_OPTIONS },
    { key: "langs", label: t("sidebar.langs"), values: COMMUNITY_LANGUAGE_OPTIONS },
    { key: "openTo", label: t("openTo.title"), values: availableOpenToOptions(allCommunities) },
  ];
  for (const group of groups) {
    if (!sections.some(({ key }) => key === group.key)) {
      sections.push({
        ...group,
        label: group.category || t("mobileFilters.parentCommunity"),
        values: [],
      });
    }
  }
  const section = sections.find(({ key }) => key === sectionKey);
  const visibleSection = section?.key;
  const sort = communitySort ?? COMMUNITY_SORT.UP_TO_DATE;
  const sectionValues = filters[visibleSection] ?? [];
  const canClear = visibleSection === "status"
    ? sectionValues.length !== 1 || sectionValues[0] !== "active"
    : sectionValues.length > 0;
  const back = () => setSectionKey(null);
  useLayoutEffect(() => {
    bodyRef.current.scrollTop = 0;
    if (visibleSection) headingRef.current?.focus({ preventScroll: true });
    else if (returnTo.current) {
      const row = menuRefs.current.get(returnTo.current);
      (row ?? bodyRef.current.querySelector("button"))?.focus();
      returnTo.current = null;
    }
  }, [visibleSection]);

  const summaryFor = (key) => {
    if (key === "sort") return t(SORT_LABEL_KEYS[sort]);
    const values = filters[key] ?? [];
    if (values.length > 1) {
      const selectionKey = key === "tags" ? "topicExplorer.selected" : "mobileFilters.selected";
      return t(selectionKey, { count: values.length });
    }
    if (values.length === 1) return labelFor(key, values[0]);
    return t(key === "status" ? "resultsBar.anyStatus" : "mobileFilters.unselected");
  };

  return (
    <div className="mobile-filter-panel" onKeyDown={(event) => {
      if (event.key === "Escape" && section && !portalTarget()?.querySelector('[role="tooltip"]')) {
        event.preventDefault();
        back();
      }
    }}>
      {section && (
        <div className="mobile-filter-category">
          <button type="button" className="mobile-filter-back" onClick={back} aria-label={t("mobileFilters.back")}>
            <i className="fas fa-arrow-left" aria-hidden="true" />
            {t("resultsBar.filters")}
          </button>
          <h3 ref={headingRef} tabIndex={-1}>{section.label}</h3>
          {section.key === "communityType" && (
            <InfoTooltip className="mobile-filter-icon" label={t("sidebar.communityTypeHelp")}
              text={t("sidebar.communityTypeNote")} portalTarget={portalTarget} />
          )}
          {canClear && (
            <button type="button" className="mobile-filter-clear"
              aria-label={section.key === "status" ? t("mobileFilters.resetStatus")
                : t("mobileFilters.clearFacet", { facet: section.label.toLocaleLowerCase() })}
              onClick={(event) => clearFacet(section.key, event.currentTarget)}>
              {t("mobileFilters.clear")}
            </button>
          )}
        </div>
      )}
      <div ref={bodyRef} className="mobile-filter-scroll">
        {section?.key === "sort" && (
          <ul className="mobile-filter-options" aria-label={section.label}>
            {Object.entries(SORT_LABEL_KEYS).map(([value, labelKey]) => (
              <li className="mobile-filter-option" key={value}>
                <label>
                  <input type="radio" name="mobile-directory-sort" checked={sort === value}
                    onChange={() => onSortChange(value)} />
                  <span>{t(labelKey)}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        {section && section.key !== "sort" && (
          <FacetOptions key={section.key} {...{ section, filters, labelFor, portalTarget }} />
        )}
        {!section && (
          <ul className="mobile-filter-menu">
            {sections.map(({ key, label }) => (
              <li key={key}>
                <button type="button" ref={(node) => {
                  if (node) menuRefs.current.set(key, node);
                  else menuRefs.current.delete(key);
                }} className="mobile-filter-menu-row" onClick={() => {
                  returnTo.current = key;
                  setSectionKey(key);
                }}>
                  <span>{label}</span>
                  <span className={`mobile-filter-summary${filters[key]?.length ? " has-selection" : ""}`}>
                    {summaryFor(key)}
                  </span>
                  <i className="fas fa-chevron-right" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <footer className="mobile-filter-footer">
        <button type="button" className="button is-link" onClick={close}>
          {t(view === "map" ? "mobileFilters.showMap" : view === "stats" ? "mobileFilters.showStats" : "topicExplorer.apply", { count: displayCount })}
        </button>
      </footer>
    </div>
  );
}
