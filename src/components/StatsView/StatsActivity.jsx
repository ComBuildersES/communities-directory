import { useContext, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { searchFaceted } from "../../data/searchFaceted.js";
import { buildAgendaByMonth, buildDirectoryHistory, DIRECTORY_HISTORY_START } from "../../lib/directoryHistory.js";
import { assessSample, hasReferenceGap, referenceFilters } from "../../lib/statsView.js";
import { useCommunityActions } from "../../stores/community.store.js";
import { useNewsStore } from "../../stores/news.store.js";
import { describePeak } from "../../lib/statsInsights.js";
import { StatsColumns } from "./StatsColumns.jsx";
import { StatsContext } from "./statsContext.js";

/** Los mismos dos JSON que la vista de Novedades, con el mismo store: se piden una vez. */
function useNewsData() {
  const status = useNewsStore((state) => state.status);
  const directory = useNewsStore((state) => state.directory);
  const agenda = useNewsStore((state) => state.agenda);
  const fetchNews = useNewsStore((state) => state.fetchNews);
  useEffect(() => { fetchNews(); }, [fetchNews]);
  return { loading: status !== "ready", directory, agenda };
}

/** Filtros sin el de estado; `null` si no queda ninguno (entonces cuenta todo, bajas incluidas). */
function withoutStatus(filters = {}) {
  const rest = Object.fromEntries(Object.entries(filters).filter(([key, values]) => key !== "status" && values?.length));
  return Object.keys(rest).length ? rest : null;
}

const upperFirst = (text) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

const formatDayUtc = (value, locale, options = { day: "numeric", month: "short" }) =>
  new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(new Date(`${value}T12:00:00Z`));

/**
 * Cómo cambia el directorio: altas (y vueltas a activa) frente a salidas (inactivas, fusiones y
 * bajas), por semana desde el corte. Barras divergentes: lo que entra a la derecha, lo que sale a
 * la izquierda, sobre el mismo eje.
 */
export function StatsHistory({ data, index, filters, locale }) {
  const { t } = useTranslation();
  const { setFilters } = useCommunityActions();
  const { onShowList } = useContext(StatsContext);
  const { loading, directory } = useNewsData();
  const rest = useMemo(() => withoutStatus(filters), [filters]);
  const ids = useMemo(
    () => (rest ? new Set(searchFaceted(data, index, rest).map((community) => community.id)) : null),
    [rest, data, index],
  );
  const since = directory?.historySince ?? DIRECTORY_HISTORY_START;
  const history = useMemo(
    () => buildDirectoryHistory(directory?.events ?? [], { since, ids }),
    [directory, since, ids],
  );

  if (loading) return <p className="stats-panel-note">{t("stats.history.loading")}</p>;
  if (!directory) return <p className="stats-panel-note">{t("stats.history.unavailable")}</p>;

  const known = new Set(data.map((community) => community.id));
  const listIds = history.addedIds.filter((id) => known.has(id));
  const showAdded = () => {
    // Lista por id y sin estado: un alta que ya pasó a inactiva sigue siendo un alta.
    setFilters({ ...(rest ?? {}), status: [], id: listIds.map(String) });
    onShowList?.();
  };
  const { totals } = history;
  const periodLabel = (start) => (history.granularity === "week"
    ? t("stats.history.week", { day: formatDayUtc(start, locale) })
    : formatDayUtc(start, locale, { month: "short", year: "numeric" }));
  // Bajo la columna sólo cabe lo corto: "5 nov" por semana, "nov 26" por mes.
  const periodShort = (start) => (history.granularity === "week"
    ? formatDayUtc(start, locale)
    : formatDayUtc(start, locale, { month: "short", year: "2-digit" }));
  const net = new Intl.NumberFormat(locale, { signDisplay: "exceptZero" }).format(totals.net);

  return (
    <div className="stats-grid stats-grid--single">
      <section className="stats-chart" aria-labelledby="stats-history-title">
        <h4 id="stats-history-title" className="stats-chart-title">{t(`stats.history.title_${history.granularity}`)}</h4>
        <p className="stats-chart-hint">{t("stats.history.since", { date: formatDayUtc(since, locale, { day: "numeric", month: "long", year: "numeric" }) })}</p>
        <p className="stats-history-summary">
          <span className="stats-history-key stats-history-key--in">
            {t("stats.history.in", { added: totals.added ?? 0, reactivated: totals.reactivated ?? 0 })}
          </span>
          <span className="stats-history-key stats-history-key--out">
            {t("stats.history.out", { inactive: totals.inactive ?? 0, merged: totals.merged ?? 0, deleted: totals.deleted ?? 0 })}
          </span>
          <span className="stats-history-net">{t("stats.history.net", { net })}</span>
        </p>
        <StatsColumns ariaLabel={t(`stats.history.title_${history.granularity}`)} max={history.max}
          labelEvery={Math.ceil(history.periods.length / 8)}
          rows={history.periods.map((period) => ({
            key: period.start,
            label: periodShort(period.start),
            up: period.in,
            down: period.out,
            title: t("stats.history.periodTitle", {
              period: periodLabel(period.start),
              added: period.byType.added ?? 0, reactivated: period.byType.reactivated ?? 0,
              inactive: period.byType.inactive ?? 0, merged: period.byType.merged ?? 0, deleted: period.byType.deleted ?? 0,
            }),
          }))} />
        {listIds.length > 0 && (
          <button type="button" className="stats-sample-action" onClick={showAdded}>
            {t("stats.history.showAdded", { count: listIds.length })}
          </button>
        )}
        <p className="stats-chart-notes">
          {t("stats.history.note")}
          {history.deletedExcluded > 0 && <> {t("stats.history.deletedExcluded", { count: history.deletedExcluded })}</>}
        </p>
      </section>
    </div>
  );
}

/** Eventos anunciados por mes en los próximos 12, de las comunidades que cumplen los filtros. */
export function StatsAgenda({ data, index, filters, locale }) {
  const { t } = useTranslation();
  const { loading, agenda } = useNewsData();
  const ids = useMemo(() => new Set(searchFaceted(data, index, filters).map((community) => community.id)), [data, index, filters]);
  const showReference = hasReferenceGap(filters);
  const referenceIds = useMemo(
    () => (showReference ? new Set(searchFaceted(data, index, referenceFilters(filters)).map((community) => community.id)) : null),
    [showReference, data, index, filters],
  );
  const result = useMemo(() => buildAgendaByMonth(agenda, { ids, referenceIds }), [agenda, ids, referenceIds]);

  if (loading) return <p className="stats-panel-note">{t("stats.history.loading")}</p>;
  if (!agenda) return <p className="stats-panel-note">{t("stats.agendaMonths.unavailable")}</p>;

  const monthName = (month) => new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-15T12:00:00Z`));
  const scale = showReference ? result.max : Math.max(1, ...result.rows.map((row) => row.count));
  // Bajo la columna sólo el mes ("ene 27" se pisaba con "feb" en el móvil); el año va en el título.
  const monthShort = (month) => new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" })
    .format(new Date(`${month}-15T12:00:00Z`)).replace(".", "");
  const peak = assessSample({ known: result.total, total: result.total }).level === "ok" ? describePeak(result.rows, { labelOf: (row) => monthName(row.month), locale }) : null;

  return (
    <div className="stats-grid stats-grid--single">
      <section className="stats-chart" aria-labelledby="stats-agenda-title">
        <h4 id="stats-agenda-title" className="stats-chart-title">{t("stats.agendaMonths.title")}</h4>
        {peak && <p className="stats-chart-insight">{upperFirst(t(`stats.agendaMonths.${peak.key}`, peak.values))}</p>}
        <p className="stats-chart-hint">{t("stats.agendaMonths.hint", { count: result.total })}</p>
        <StatsColumns ariaLabel={t("stats.agendaMonths.title")} max={scale}
          rows={result.rows.map((row) => ({
            key: row.month,
            label: monthShort(row.month),
            up: row.count,
            ghost: showReference ? row.referenceCount : null,
            title: t("stats.agendaMonths.monthTitle", { month: monthName(row.month), count: row.count, online: row.online, reference: row.referenceCount }),
          }))} />
        <p className="stats-chart-notes">{t("stats.agendaMonths.note")}</p>
      </section>
    </div>
  );
}
