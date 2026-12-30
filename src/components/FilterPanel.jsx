import { useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { InfoTooltip, OpenToFilters } from "./OpenToOptions.jsx";
import { Switch } from "./Switch";
import { useSideBarVisible, useSidebarActions } from "../stores/sidebar.store.js";
import { COMMUNITY_LANGUAGE_OPTIONS } from "../lib/communityLanguages.js";
import { useAllCommunities, useFilters } from "../stores/community.store.js";
import { getActiveFilterEntries } from "../lib/directoryActiveFilters.js";

export function FilterToggle({ className, mobile = false }) {
  const { t } = useTranslation();
  const filters = useFilters();
  const communities = useAllCommunities();
  const isVisible = useSideBarVisible();
  const { toggleSidebar } = useSidebarActions();
  const count = getActiveFilterEntries(filters, communities.length > 0)
    .reduce((sum, [, values]) => sum + values.length, 0);

  return (
    <button type="button" className={`button is-small ${isVisible ? "is-primary" : "is-light"} ${className}`}
      onClick={toggleSidebar} aria-expanded={isVisible} aria-controls="directory-filters"
      aria-haspopup={mobile ? "dialog" : undefined}>
      <span className="icon"><i className="fas fa-sliders" aria-hidden="true" /></span>
      <span>{t("resultsBar.filters")}{count > 0 && ` · ${count}`}</span>
    </button>
  );
}

export function FilterPanel({ children, actions, renderMobile, standalone = false }) {
  const { t } = useTranslation();
  const isVisible = useSideBarVisible();

  const { setSidebarVisibility } = useSidebarActions();
  const panelRef = useRef(null);
  const closeRef = useRef(null);
  const close = () => setSidebarVisibility(false);
  const portalTarget = () => panelRef.current;

  useLayoutEffect(() => {
    const panel = panelRef.current;
    const compact = window.matchMedia("(max-width: 700px)");
    const previousOverflow = document.documentElement.style.overflowY;
    const viewport = window.visualViewport;
    const syncViewport = () => {
      if (!compact.matches || !viewport) return;
      const bottom = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      panel.style.setProperty("--filter-viewport-height", `${viewport.height}px`);
      panel.style.setProperty("--filter-viewport-bottom", `${bottom}px`);
    };
    let lockedScroll = false;
    const closePanel = () => {
      if (panel.open) panel.close();
      if (lockedScroll) document.documentElement.style.overflowY = previousOverflow;
      lockedScroll = false;
    };
    const sync = () => {
      closePanel();
      if (!isVisible) return;
      // Sin la barra de resultados (estadísticas) se abre encima, también en escritorio: en línea
      // empujaba el panel hacia abajo y obligaba a subir hasta él.
      if (compact.matches || standalone) {
        syncViewport();
        panel.showModal();
        closeRef.current?.focus({ preventScroll: true });
        document.documentElement.style.overflowY = "hidden";
        lockedScroll = true;
      } else {
        panel.show();
      }
    };
    sync();
    compact.addEventListener("change", sync);
    if (isVisible) {
      viewport?.addEventListener("resize", syncViewport);
      viewport?.addEventListener("scroll", syncViewport);
    }
    return () => {
      closePanel();
      compact.removeEventListener("change", sync);
      viewport?.removeEventListener("resize", syncViewport);
      viewport?.removeEventListener("scroll", syncViewport);
    };
  }, [isVisible, standalone]);

  return (
    <dialog ref={panelRef} id="directory-filters" className={`filter-panel${isVisible ? " filter-panel--open" : ""}${standalone ? " filter-panel--standalone" : ""}`} tabIndex={-1}
      aria-label={t("resultsBar.filters")}
      onCancel={(event) => { event.preventDefault(); close(); }}
      onClick={(event) => { if (standalone && event.target === event.currentTarget) close(); }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && event.currentTarget.querySelector('[role="tooltip"]')) event.preventDefault();
      }}
    >
      <div className="filter-panel-heading">
        <h2>{t("resultsBar.filters")}</h2>
        <div className="filter-panel-actions">
          {actions}
          <button ref={closeRef} type="button" className="button is-light" onClick={close}>
            {t("resultsBar.closeFilters", { defaultValue: t("resultsBar.hideFilters") })}
          </button>
        </div>
      </div>
      {isVisible && renderMobile?.({ close, portalTarget })}
      {children}
      <div className="filter-panel-inner">
        <div className="filter-group">
          <div className="filter-group-label filter-group-label--with-info">
            <span>{t("sidebar.communityType")}</span>
            <InfoTooltip portalTarget={portalTarget} label={t("sidebar.communityTypeHelp")} text={t("sidebar.communityTypeNote")} />
          </div>
          <div className="filter-group-items">
            {["tech-meetup", "conference", "hackathon", "collaborative-group", "mutual-aid", "hacklab", "umbrella-org", "meta-community"].map((type) => (
              <div className="option-item community-type-option is-size-7" key={type}>
                <p>{t(`communityType.${type}`)}</p>
                <InfoTooltip portalTarget={portalTarget}
                  label={t("openTo.info", { option: t(`communityType.${type}`) })}
                  text={t(`sidebar.communityTypeDescriptions.${type}`)}
                />
                <Switch name="communityType" value={type} />
              </div>
            ))}
          </div>
        </div>

        <div className="filter-group-divider" />

        <div className="filter-group">
          <p className="filter-group-label">{t("sidebar.eventFormat")}</p>
          <div className="filter-group-items">
            <div className="option-item is-size-7"><p>{t("eventFormat.hybrid")}</p><Switch name="eventFormat" value="hybrid" /></div>
            <div className="option-item is-size-7"><p>{t("eventFormat.online")}</p><Switch name="eventFormat" value="online" /></div>
            <div className="option-item is-size-7"><p>{t("eventFormat.in-person")}</p><Switch name="eventFormat" value="in-person" /></div>
            <div className="option-item is-size-7"><p>{t("eventFormat.unknown")}</p><Switch name="eventFormat" value="unknown" /></div>
          </div>
        </div>

        <div className="filter-group-divider" />

        <div className="filter-group">
          <p className="filter-group-label">{t("sidebar.status")}</p>
          <div className="filter-group-items">
            <div className="option-item is-size-7"><p>{t("status.active")}</p><Switch name="status" value="active" /></div>
            <div className="option-item is-size-7"><p>{t("status.inactive")}</p><Switch name="status" value="inactive" /></div>
            <div className="option-item is-size-7"><p>{t("status.unknown")}</p><Switch name="status" value="unknown" /></div>
          </div>
        </div>

        <div className="filter-group-divider" />

        <div className="filter-group">
          <p className="filter-group-label">{t("openTo.title")}</p>
          <OpenToFilters portalTarget={portalTarget} />
        </div>
        <div className="filter-group-divider" />
        <div className="filter-group">
          <p className="filter-group-label">{t("sidebar.langs")}</p>
          <div className="filter-group-items">
            {COMMUNITY_LANGUAGE_OPTIONS.map((code) => (
              <div key={code} className="option-item is-size-7">
                <p>{t(`language.${code}`)}</p>
                <Switch name="langs" value={code} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </dialog>
  );
}
