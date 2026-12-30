import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CommunitiesList } from "./components/CommunitiesList.jsx";
import { COMMUNITY_SORT, isCommunitySort } from "./lib/communityCardQuality.js";
import { Footer } from "./components/Footer.jsx";
import { Heading } from "./components/Heading.jsx";
import { InstallPromptBar } from "./components/InstallPromptBar.jsx";
import { CookieConsentBanner } from "./components/CookieConsent/CookieConsentBanner.jsx";
import { SupportFab } from "./components/SupportFab/SupportFab.jsx";
import { TagSearch } from "./components/TagSearch/TagSearch.jsx";
import { ResultsBar } from "./components/ResultsBar.jsx";
import { ParentFilterBanner } from "./components/ParentFilterBanner.jsx";
import {
  buildContributionPath,
  parseContributionRoute,
  parseDirectorySort,
  parseSelectedCommunityIdentifier,
  parseMapState,
  resolveCommunityFromIdentifier,
  buildDirectoryStatePath,
  FILTER_KEY_SHORT,
} from "./lib/communitySubmission";
import {
  useAllCommunities,
  useAudience,
  useCommunityActions,
  useFilters,
  useHasFreshData,
  useIsLoading,
  useIsRefreshingFreshData,
  useLastFreshAt,
  useTags,
  useCBMembersMap,
  useChildrenByParentId,
} from "./stores/community.store.js";
import { shouldRevalidateFreshData } from "./lib/freshness.js";
import { builderFilters } from "./lib/communityBuilders.js";
import { buildFavoritesFilters } from "./lib/favoriteCommunities.js";
import { useFavoritesStore } from "./stores/favorites.store.js";
import { useFeedAutodiscovery } from "./hooks/useFeedAutodiscovery.js";
import { AGENDA_KIND_PARAM, NEWS_VIEW, parseAgendaKind, parseDirectoryView } from "./lib/newsView.js";
import { formatStatsSplit, parseStatsSplit, STATS_SPLIT_PARAM } from "./lib/statsCompare.js";
import { formatChartViews, parseChartViews, setChartView, STATS_VIEW_PARAM } from "./lib/statsChartViews.js";
import { DEFAULT_STATS_METRIC, DEFAULT_STATS_PANEL, STATS_METRIC_PARAM, STATS_PANEL_PARAM, STATS_VIEW, parseStatsMetric, parseStatsPanel } from "./lib/statsView.js";

const Map = lazy(() => import("./components/Map/Map.jsx"));
const CommunityContribution = lazy(() =>
  import("./components/CommunityContribution/CommunityContribution.jsx").then((m) => ({ default: m.CommunityContribution }))
);
const StatsView = lazy(() =>
  import("./components/StatsView/StatsView.jsx").then((m) => ({ default: m.StatsView }))
);
const NewsView = lazy(() =>
  import("./components/NewsView/NewsView.jsx").then((m) => ({ default: m.NewsView }))
);
const CommunityModal = lazy(() =>
  import("./components/CommunityModal/CommunityModal.jsx").then((m) => ({ default: m.CommunityModal }))
);
const DIRECTORY_SORT_STORAGE_KEY = "community-directory-sort";

function getPreferredDirectorySort() {
  const linkedSort = parseDirectorySort();
  if (linkedSort) return linkedSort;

  try {
    const storedSort = window.localStorage.getItem(DIRECTORY_SORT_STORAGE_KEY);
    if (isCommunitySort(storedSort)) return storedSort;
  } catch {
    // El directorio sigue funcionando si el navegador bloquea el almacenamiento.
  }
  return COMMUNITY_SORT.UP_TO_DATE;
}

function dismissActiveInput() {
  if (typeof document === "undefined") return;

  const activeElement = document.activeElement;

  if (!(activeElement instanceof HTMLElement)) return;

  if (
    activeElement.tagName === "INPUT" ||
    activeElement.tagName === "TEXTAREA" ||
    activeElement.isContentEditable
  ) {
    activeElement.blur();
  }
}

function App () {
  const { t, i18n } = useTranslation();
  const [view, setView] = useState(() => parseDirectoryView(window.location.search));
  // Filtro "Grandes eventos" de Novedades (`?tipo=grandes`): vive aquí porque es este efecto el
  // que reescribe la URL, y un parámetro que no conoce lo borraría.
  const [agendaKind, setAgendaKind] = useState(() => parseAgendaKind(window.location.search));
  // Panel de estadísticas por persona (`?panel=`). `p` no: ya es `parentId`.
  const [statsPanel, setStatsPanel] = useState(() => parseStatsPanel(window.location.search));
  // Número o porcentaje en las barras (`?metric=share`).
  const [statsMetric, setStatsMetric] = useState(() => parseStatsMetric(window.location.search));
  // Comparar grupos (`?split=pr:malaga,sevilla`), con las mismas claves cortas que los filtros.
  const [statsSplit, setStatsSplit] = useState(() => parseStatsSplit(window.location.search, { shortKeys: FILTER_KEY_SHORT }));
  // «Ver como» de cada gráfica (`?as=s:waffle,tf:lollipop`), sólo lo que no es la forma de siempre.
  const [statsViews, setStatsViews] = useState(() => parseChartViews(window.location.search, { shortKeys: FILTER_KEY_SHORT }));
  const changeStatsView = useCallback((field, view, kind) => setStatsViews((current) => setChartView(current, field, view, kind)), []);
  const [communitySort, setCommunitySort] = useState(getPreferredDirectorySort);
  const [mapFocusTarget, setMapFocusTarget] = useState(null);
  const [searchReset, setSearchReset] = useState(0);
  const [route, setRoute] = useState(() => parseContributionRoute());
  const [selectedCommunityIdentifier, setSelectedCommunityIdentifier] = useState(() => parseSelectedCommunityIdentifier());
  // El evento desde el que se abrió la ficha (Novedades): la ficha abre su sección de eventos
  // en él. Va atado a la ficha para la que se pidió: cualquier otra se abre como siempre.
  const [modalFocus, setModalFocus] = useState(null);
  // Provincias de los pins visibles en el mapa, para "Seguir esta búsqueda" (#350). Se guarda
  // como cadena: el mapa avisa en cada movimiento y un array nuevo re-renderizaría la app.
  const [mapProvinceKey, setMapProvinceKey] = useState("");
  const setMapProvinceIds = useCallback((ids) => setMapProvinceKey(ids.join(",")), []);
  const mapProvinceIds = useMemo(() => (mapProvinceKey ? mapProvinceKey.split(",") : []), [mapProvinceKey]);
  const [mapState, setMapState] = useState(() => parseMapState());
  const [contributionState, setContributionState] = useState({
    isDirty: false,
    issueOpened: false,
  });
  const [draftActions, setDraftActions] = useState({
    saveDraft: null,
    clearDraft: null,
  });
  const [pendingNavigation, setPendingNavigation] = useState(null);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine
  );
  const [modalScrollLockY, setModalScrollLockY] = useState(null);
  const { fetchCommunities, setFilters } = useCommunityActions();
  const communities = useAllCommunities();
  const allTags = useTags();
  const allAudience = useAudience();
  const filters = useFilters();
  const isLoading = useIsLoading();
  const cbMembersMap = useCBMembersMap();
  const childrenByParentId = useChildrenByParentId();
  const hasFreshData = useHasFreshData();
  const isRefreshingFreshData = useIsRefreshingFreshData();
  const lastFreshAt = useLastFreshAt();
  const routeRef = useRef(route);
  const freshnessRef = useRef({ hasFreshData: false, lastFreshAt: null });
  const contributionStateRef = useRef(contributionState);
  const pendingScrollRestoreRef = useRef(null);

  const tagsMap = useMemo(
    () => Object.fromEntries(allTags.map((tag) => [tag.id, tag.label])),
    [allTags]
  );

  const audienceMap = useMemo(
    () => Object.fromEntries(allAudience.map((audience) => [audience.id, audience.label])),
    [allAudience]
  );

  useEffect(() => {
    routeRef.current = route;
  }, [route]);

  useEffect(() => {
    freshnessRef.current = { hasFreshData, lastFreshAt };
  }, [hasFreshData, lastFreshAt]);

  useEffect(() => {
    contributionStateRef.current = contributionState;
  }, [contributionState]);

  useEffect(() => {
    fetchCommunities({ locale: i18n.resolvedLanguage });
  }, [fetchCommunities, i18n.resolvedLanguage]);

  useEffect(() => {
    document.documentElement.lang = i18n.resolvedLanguage || "es";
  }, [i18n.resolvedLanguage]);

  useEffect(() => {
    const syncOnlineStatus = () => setIsOnline(navigator.onLine);
    // Silenciosa y con throttle: ver src/lib/freshness.js. `freshnessRef` evita que el
    // efecto se vuelva a montar (y a suscribir) en cada revalidación.
    const refreshFreshData = () => {
      const { hasFreshData: currentHasFreshData, lastFreshAt: currentLastFreshAt } =
        freshnessRef.current;
      const shouldRefresh = shouldRevalidateFreshData({
        isOnline: navigator.onLine,
        isEditing: routeRef.current.mode === "edit",
        hasFreshData: currentHasFreshData,
        lastFreshAt: currentLastFreshAt,
      });
      if (!shouldRefresh) return;
      fetchCommunities({ preserveData: true, locale: i18n.resolvedLanguage });
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        refreshFreshData();
      }
    };

    window.addEventListener("online", syncOnlineStatus);
    window.addEventListener("online", refreshFreshData);
    window.addEventListener("offline", syncOnlineStatus);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("online", syncOnlineStatus);
      window.removeEventListener("online", refreshFreshData);
      window.removeEventListener("offline", syncOnlineStatus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [fetchCommunities]);

  useEffect(() => {
    const handlePopState = () => {
      const nextRoute = parseContributionRoute();
      const currentRoute = routeRef.current;
      const isLeavingContribution = currentRoute.mode !== "directory" && (
        nextRoute.mode !== currentRoute.mode ||
        nextRoute.identifier !== currentRoute.identifier
      );
      const shouldBlockNavigation = isLeavingContribution &&
        contributionStateRef.current.isDirty &&
        !contributionStateRef.current.issueOpened;

      if (shouldBlockNavigation) {
        const path = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        window.history.pushState({}, "", buildContributionPath({
          mode: currentRoute.mode,
          identifier: currentRoute.identifier,
        }));
        setPendingNavigation({ path });
        return;
      }

      setRoute(nextRoute);
      if (nextRoute.mode === "directory") setCommunitySort(getPreferredDirectorySort());
      setSelectedCommunityIdentifier(parseSelectedCommunityIdentifier());
      setView(parseDirectoryView(window.location.search));
      setAgendaKind(parseAgendaKind(window.location.search));
      setMapState(parseMapState());
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const toggleView = () => {
    setMapFocusTarget(null);
    setView((prev) => (prev === "map" || prev === STATS_VIEW ? "list" : "map"));
  };

  const goToMapLocation = (latLon) => {
    closeCommunityModal();
    setMapFocusTarget(latLon);
    setView("map");
  };

  const navigateTo = (path) => {
    window.history.pushState({}, "", path);
    setRoute(parseContributionRoute());
    setSelectedCommunityIdentifier(parseSelectedCommunityIdentifier());
    const linkedSort = parseDirectorySort();
    if (linkedSort) setCommunitySort(linkedSort);
  };

  const handleSortChange = (sortOrder) => {
    if (!isCommunitySort(sortOrder)) return;
    setCommunitySort(sortOrder);
    try {
      window.localStorage.setItem(DIRECTORY_SORT_STORAGE_KEY, sortOrder);
    } catch {
      // La selección de esta visita sigue reflejada en la URL.
    }
  };

  const navigateWithGuard = (path, options = {}) => {
    const shouldBlockNavigation = route.mode !== "directory" &&
      contributionState.isDirty &&
      !contributionState.issueOpened;

    if (shouldBlockNavigation) {
      setPendingNavigation({ path, options });
      return;
    }

    if (route.mode !== "directory") {
      draftActions.clearDraft?.();
    }

    if (options.resetView) {
      setView("list");
    }

    navigateTo(path);
  };

  const closeContributionForm = () => {
    navigateWithGuard(buildContributionPath({ mode: "directory" }));
  };

  const goToHome = () => {
    navigateWithGuard(buildContributionPath({ mode: "directory" }), { resetView: true });
  };

  const goToContribution = () => {
    navigateWithGuard(buildContributionPath({ mode: "new" }));
  };

  const continuePendingNavigation = ({ saveDraft } = {}) => {
    if (!pendingNavigation?.path) return;

    if (saveDraft) {
      draftActions.saveDraft?.();
    } else {
      draftActions.clearDraft?.();
    }

    const targetPath = pendingNavigation.path;
    const targetOptions = pendingNavigation.options ?? {};
    setPendingNavigation(null);
    if (targetOptions.resetView) {
      setView("list");
    }
    navigateTo(targetPath);
  };

  const communityToEdit = route.mode === "edit"
    ? resolveCommunityFromIdentifier(communities, route.identifier)
    : null;
  const selectedCommunity = route.mode === "directory"
    ? resolveCommunityFromIdentifier(communities, selectedCommunityIdentifier)
    : null;
  const showContributionView = route.mode !== "directory";
  /*
    Solo la edición espera a confirmar la última versión del directorio: una propuesta
    construida sobre datos viejos pisa cambios ajenos. La lectura no se bloquea nunca, así
    que volver a la pestaña ya no cierra la ficha que estabas leyendo.
  */
  const isStale = isOnline && (isRefreshingFreshData || !hasFreshData);
  const shouldBlockCommunityEdit = route.mode === "edit" && isStale;
  const freshDataFailed = isOnline && !isRefreshingFreshData && !hasFreshData;
  const isCommunityModalOpen = !showContributionView && Boolean(selectedCommunity);
  useFeedAutodiscovery({ filters, community: isCommunityModalOpen ? selectedCommunity : null });
  const effectiveModalScrollLockY = isCommunityModalOpen ? modalScrollLockY : null;
  const appShellClassName = [
    "app-shell",
    effectiveModalScrollLockY != null ? "app-shell--modal-open" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const appShellStyle = effectiveModalScrollLockY != null
    ? { "--modal-lock-scroll-y": `${effectiveModalScrollLockY}px` }
    : undefined;

  const openCommunityModal = (communityId, { focusEvent = null } = {}) => {
    dismissActiveInput();
    setModalFocus(focusEvent ? { identifier: String(communityId), event: focusEvent } : null);
    setModalScrollLockY(window.scrollY);
    const path = buildDirectoryStatePath({ filters, communityIdentifier: communityId, sortOrder: communitySort });
    window.history.pushState({}, "", path);
    setSelectedCommunityIdentifier(String(communityId));
  };

  // Salto de una ficha a otra con el modal ya abierto (fusiones: "continúa en MurciaTech").
  // No vuelve a fijar `modalScrollLockY`: con el modal abierto el scroll del documento está
  // bloqueado, así que window.scrollY es 0 y al cerrar devolvería a la persona al principio.
  const openRelatedCommunity = (communityId) => {
    const path = buildDirectoryStatePath({ filters, communityIdentifier: communityId, sortOrder: communitySort });
    window.history.pushState({}, "", path);
    setSelectedCommunityIdentifier(String(communityId));
  };

  const closeCommunityModal = () => {
    pendingScrollRestoreRef.current = modalScrollLockY ?? window.scrollY;
    const path = buildDirectoryStatePath({ filters, sortOrder: communitySort });
    window.history.pushState({}, "", path);
    setSelectedCommunityIdentifier(null);
    setModalScrollLockY(null);
  };

  // Callbacks estables y con comparación previa: con arrows inline y un objeto nuevo en cada
  // llamada, los efectos de CommunityContribution que los invocan se reejecutaban en cada
  // render y el formulario entraba en bucle ("Maximum update depth exceeded").
  const handleContributionDirtyChange = useCallback((isDirty) => {
    setContributionState((current) => (
      current.isDirty === isDirty ? current : { ...current, isDirty }
    ));
  }, []);

  const handleContributionIssueOpenedChange = useCallback((issueOpened) => {
    setContributionState((current) => (
      current.issueOpened === issueOpened ? current : { ...current, issueOpened }
    ));
  }, []);

  const handleDraftActionsChange = useCallback((actions) => {
    setDraftActions((current) => (
      current.saveDraft === actions.saveDraft && current.clearDraft === actions.clearDraft
        ? current
        : actions
    ));
  }, []);

  useEffect(() => {
    if (showContributionView) return;

    setContributionState({
      isDirty: false,
      issueOpened: false,
    });
    setDraftActions({
      saveDraft: null,
      clearDraft: null,
    });
    setPendingNavigation(null);
  }, [showContributionView]);

  useEffect(() => {
    if (!selectedCommunity) return;

    dismissActiveInput();
  }, [selectedCommunity]);

  useEffect(() => {
    if (showContributionView) return;
    if (!selectedCommunityIdentifier) return;
    if (isLoading || communities.length === 0) return;
    if (selectedCommunity) return;

    setSelectedCommunityIdentifier(null);
  }, [communities, isLoading, selectedCommunity, selectedCommunityIdentifier, showContributionView]);

  useEffect(() => {
    if (isCommunityModalOpen) {
      setModalScrollLockY((current) => current ?? window.scrollY);
      return;
    }

    setModalScrollLockY(null);
  }, [isCommunityModalOpen]);

  useLayoutEffect(() => {
    if (effectiveModalScrollLockY == null) {
      if (pendingScrollRestoreRef.current != null) {
        window.scrollTo(0, pendingScrollRestoreRef.current);
        pendingScrollRestoreRef.current = null;
      }
      return;
    }

    pendingScrollRestoreRef.current = effectiveModalScrollLockY;

    const originalBodyStyle = {
      overflow: document.body.style.overflow,
      paddingRight: document.body.style.paddingRight,
    };
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;

    document.body.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    return () => {
      document.body.style.overflow = originalBodyStyle.overflow;
      document.body.style.paddingRight = originalBodyStyle.paddingRight;
    };
  }, [effectiveModalScrollLockY]);

  useLayoutEffect(() => {
    if (route.mode === "directory") return;

    window.scrollTo(0, 0);
  }, [route.mode, route.identifier]);

  useEffect(() => {
    if (showContributionView) return;
    if (communities.length === 0) return;
    const path = buildDirectoryStatePath({
      filters,
      communityIdentifier: selectedCommunityIdentifier,
      sortOrder: communitySort,
    });
    const extraParams = [];
    if (view === NEWS_VIEW) {
      extraParams.push(`view=${NEWS_VIEW}`);
      if (agendaKind) extraParams.push(`${AGENDA_KIND_PARAM}=${agendaKind}`);
    }
    if (view === STATS_VIEW) {
      extraParams.push(`view=${STATS_VIEW}`);
      if (statsPanel !== DEFAULT_STATS_PANEL) extraParams.push(`${STATS_PANEL_PARAM}=${statsPanel}`);
      if (statsMetric !== DEFAULT_STATS_METRIC) extraParams.push(`${STATS_METRIC_PARAM}=${statsMetric}`);
      const split = formatStatsSplit(statsSplit, { shortKeys: FILTER_KEY_SHORT });
      if (split) extraParams.push(`${STATS_SPLIT_PARAM}=${split}`);
      const chartViews = formatChartViews(statsViews, { shortKeys: FILTER_KEY_SHORT });
      if (chartViews) extraParams.push(`${STATS_VIEW_PARAM}=${chartViews}`);
    }
    if (view === "map") {
      extraParams.push("view=map");
      if (mapState?.lat != null && mapState?.lon != null && mapState?.zoom != null) {
        const lat = Number(mapState.lat).toFixed(2);
        const lon = Number(mapState.lon).toFixed(2);
        const zoom = Math.round(mapState.zoom);
        extraParams.push(`m=${lat},${lon},${zoom}`);
      }
    }
    const sep = path.includes("?") ? "&" : "?";
    // El ancla (`#fechas-clave`) es el enlace que se comparte en redes: no se puede perder al
    // reescribir la URL.
    const hash = view === NEWS_VIEW ? window.location.hash : "";
    const fullPath = `${extraParams.length > 0 ? `${path}${sep}${extraParams.join("&")}` : path}${hash}`;
    window.history.replaceState({}, "", fullPath);
  }, [filters, view, selectedCommunityIdentifier, showContributionView, communities, mapState, communitySort, agendaKind, statsPanel, statsMetric, statsSplit, statsViews]);

  return (
    <>
      <div className={appShellClassName} style={appShellStyle}>
        {!showContributionView && <InstallPromptBar />}
        <Heading
          isContributionView={showContributionView}
          closeContributionForm={closeContributionForm}
          goToHome={goToHome}
          goToContribution={goToContribution}
          onShowList={() => { setMapFocusTarget(null); setView("list"); }}
          onShowMap={() => {
            setMapFocusTarget(null);
            setView("map");
          }}
          onShowNews={() => {
            setSelectedCommunityIdentifier(null);
            setMapFocusTarget(null);
            setView(NEWS_VIEW);
            window.scrollTo(0, 0);
          }}
          isNewsView={view === NEWS_VIEW}
          onShowStats={() => {
            setSelectedCommunityIdentifier(null);
            setMapFocusTarget(null);
            setView(STATS_VIEW);
            window.scrollTo(0, 0);
          }}
          isStatsView={view === STATS_VIEW}
          onSelectMember={(handle) => {
            setSelectedCommunityIdentifier(null);
            setMapFocusTarget(null);
            setView("list");
            setFilters(builderFilters(handle));
          }}
          onShowFavorites={() => {
            setSelectedCommunityIdentifier(null);
            setMapFocusTarget(null);
            setView("list");
            setFilters(buildFavoritesFilters(useFavoritesStore.getState().favoriteIds));
          }}
        />
        {/* En Novedades el buscador no filtra nada: "Directorio" en las migas es la salida. */}
        {/* En estadísticas el buscador va dentro del raíl del panel, junto a sus filtros. */}
        {!showContributionView && view !== NEWS_VIEW && view !== STATS_VIEW && <TagSearch searchReset={searchReset} onShowResults={() => {
          setMapFocusTarget(null);
          // En estadísticas, buscar filtra el panel: sacar de él a quien está explorando no es
          // lo que pide.
          if (view !== STATS_VIEW) setView("list");
        }} />}
        {!showContributionView && view !== NEWS_VIEW && (
          <ResultsBar view={view} toggleView={toggleView} communitySort={communitySort} onSortChange={handleSortChange}
            barHidden={view === STATS_VIEW}
            onClearSearch={() => setSearchReset((current) => current + 1)}
            mapProvinceIds={view === "map" ? mapProvinceIds : null} />
        )}
        {!showContributionView && view !== NEWS_VIEW && <ParentFilterBanner />}
        <div className="main">
          {showContributionView && !isLoading && !shouldBlockCommunityEdit && (
            <Suspense fallback={<p className="contribution-loading">{t("app.loadingForm")}</p>}>
              <CommunityContribution
                communities={communities}
                allTags={allTags}
                allAudience={allAudience}
                existingCommunity={communityToEdit}
                proposalDraft={route.proposalDraft}
                onDirtyChange={handleContributionDirtyChange}
                onIssueOpenedChange={handleContributionIssueOpenedChange}
                onSelectMember={handle => navigateWithGuard(buildDirectoryStatePath({ filters: builderFilters(handle) }))}
                onDraftActionsChange={handleDraftActionsChange}
              />
            </Suspense>
          )}
          {showContributionView && (isLoading || shouldBlockCommunityEdit) && (
            freshDataFailed && shouldBlockCommunityEdit ? (
              <section className="contribution-shell">
                <article className="message is-warning contribution-message">
                  <div className="message-body">
                    <p>{t("app.freshDataFailed")}</p>
                    <button
                      type="button"
                      className="button is-small"
                      onClick={() =>
                        fetchCommunities({ preserveData: true, locale: i18n.resolvedLanguage })
                      }
                    >
                      {t("app.retryFreshData")}
                    </button>
                  </div>
                </article>
              </section>
            ) : (
              <p className="contribution-loading">
                {shouldBlockCommunityEdit
                  ? t("app.syncingBeforeEdit")
                  : t("app.loadingForm")}
              </p>
            )
          )}
          {showContributionView && route.mode === "edit" && !isLoading && !shouldBlockCommunityEdit && !communityToEdit && (
            <section className="contribution-shell">
              <article className="message is-warning contribution-message">
                <div className="message-body">
                  {t("app.communityNotFound")}
                </div>
              </article>
            </section>
          )}
          {!showContributionView && view === "list" && (
            <CommunitiesList onOpenCommunity={openCommunityModal} sortOrder={communitySort} />
          )}
          {!showContributionView && view === NEWS_VIEW && (
            <Suspense fallback={<p className="contribution-loading">{t("news.loading")}</p>}>
              <NewsView onOpenCommunity={openCommunityModal} onBack={() => { setView("list"); window.scrollTo(0, 0); }} agendaKind={agendaKind} onAgendaKindChange={setAgendaKind} />
            </Suspense>
          )}
          {!showContributionView && view === STATS_VIEW && (
            <Suspense fallback={<p className="contribution-loading">{t("stats.loading")}</p>}>
              <StatsView panel={statsPanel} onPanelChange={setStatsPanel} metric={statsMetric} onMetricChange={setStatsMetric}
                split={statsSplit} onSplitChange={setStatsSplit} views={statsViews} onViewChange={changeStatsView}
                onBack={() => { setView("list"); window.scrollTo(0, 0); }}
                onShowList={() => { setView("list"); window.scrollTo(0, 0); }}
                onShowMap={() => { setMapFocusTarget(null); setView("map"); window.scrollTo(0, 0); }} />
            </Suspense>
          )}
          {!showContributionView && view === "map" && (
            <Suspense fallback={<div className="map-loading-skeleton" aria-label="Cargando mapa…" />}>
              <Map showListView={() => setView("list")} onOpenCommunity={openCommunityModal} initialFocus={mapFocusTarget} initialMapState={mapState} onMapStateChange={setMapState} onVisibleProvincesChange={setMapProvinceIds} />
            </Suspense>
          )}
        </div>
        {pendingNavigation && (
          <div className="navigation-guard-overlay">
            <div className="navigation-guard-modal" role="dialog" aria-modal="true" aria-label={t("app.unsavedChanges")}>
              <h3>{t("app.unsavedChanges")}</h3>
              <p>{t("app.unsavedChangesBody")}</p>
              <div className="navigation-guard-actions">
                <button type="button" className="button is-light" onClick={() => setPendingNavigation(null)}>
                  {t("app.keepEditing")}
                </button>
                <button
                  type="button"
                  className="button is-warning is-light"
                  onClick={() => continuePendingNavigation({ saveDraft: true })}
                >
                  {t("app.saveDraftAndExit")}
                </button>
                <button
                  type="button"
                  className="button is-danger"
                  onClick={() => continuePendingNavigation({ saveDraft: false })}
                >
                  {t("app.exitWithoutSaving")}
                </button>
              </div>
            </div>
          </div>
        )}
        <Footer />
      </div>
      {/* Fuera del contenedor del contenido: es fijo y no debe heredar su scroll. */}
      <CookieConsentBanner />
      <SupportFab onAddCommunity={goToContribution} />
      {!showContributionView && selectedCommunity && (
        <Suspense fallback={null}>
          <CommunityModal
            community={selectedCommunity}
            tagsMap={tagsMap}
            audienceMap={audienceMap}
            cbHandles={cbMembersMap.get(selectedCommunity.id) || []}
            childCount={childrenByParentId.get(selectedCommunity.id) ?? 0}
            onClose={closeCommunityModal}
            onGoToMap={goToMapLocation}
            onOpenCommunity={openRelatedCommunity}
            focusEvent={modalFocus?.identifier === selectedCommunityIdentifier ? modalFocus.event : null}
          />
        </Suspense>
      )}
    </>
  );
}

export default App;
