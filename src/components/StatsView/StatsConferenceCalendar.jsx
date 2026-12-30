import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  buildMonthlyEditions,
  CONFERENCE_CALENDAR_PATH,
  conferenceIdsFor,
  clashesByProvince,
  findClashes,
  holidaysNear,
  nextMidMonth,
} from "../../lib/conferenceCalendar.js";
import { provinceLabel, regionIdForProvince } from "../../lib/spainRegions.js";
import { assessSample, hasReferenceGap } from "../../lib/statsView.js";
import { describePeak } from "../../lib/statsInsights.js";
import { buildIneCodeIndex } from "../../lib/population.js";
import { buildClashMapClasses } from "./statsMapColors.js";
import { SampleGuard } from "./SampleGuard.jsx";
import { StatsColumns } from "./StatsColumns.jsx";

// ArcGIS pesa: sólo se descarga cuando alguien abre la pestaña.
const StatsMap = lazy(() => import("./StatsMap.jsx").then((m) => ({ default: m.StatsMap })));

/**
 * En una ventana de días casi nunca hay más de dos conferencias por provincia. Con la escala
 * normal (el máximo al 7 % del ancho) un «1» salía enorme y tapaba la provincia: la escala se
 * mide contra 8 como mínimo.
 */
const CLASH_SIZE_REFERENCE = 8;

const CALENDAR_URL = `${import.meta.env.BASE_URL}${CONFERENCE_CALENDAR_PATH}`;
const WINDOWS = [7, 14];

/** El calendario lo genera el build diario; sin él (build sin red), la sección lo dice. */
function useConferenceCalendar() {
  const [state, setState] = useState({ status: "loading", calendar: null });
  useEffect(() => {
    let cancelled = false;
    fetch(CALENDAR_URL)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((calendar) => { if (!cancelled) setState({ status: "ready", calendar }); })
      .catch(() => { if (!cancelled) setState({ status: "error", calendar: null }); });
    return () => { cancelled = true; };
  }, []);
  return state;
}

function addDaysIso(day, days) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * "¿Cuándo organizo mi conferencia?": conferencias por mes (competencia), cierres de CFP y una
 * fecha concreta contra lo anunciado, lo de hace un año y los festivos.
 */
export function StatsConferenceCalendar({ data, index, filters, labelFor, onToggle, locale, population = null }) {
  const { t } = useTranslation();
  const { status, calendar } = useConferenceCalendar();
  const today = calendar?.window?.today ?? new Date().toISOString().slice(0, 10);
  const [day, setDay] = useState(() => addDaysIso(new Date().toISOString().slice(0, 10), 180));
  const [windowDays, setWindowDays] = useState(7);

  const ids = useMemo(() => conferenceIdsFor({ data, index, filters }), [data, index, filters]);
  const showReference = hasReferenceGap(filters, "communityType");
  const referenceIds = useMemo(
    () => (showReference ? conferenceIdsFor({ data, index, filters, reference: true }) : null),
    [showReference, data, index, filters],
  );
  const editions = useMemo(() => calendar?.editions ?? [], [calendar]);
  const months = useMemo(() => buildMonthlyEditions(editions, ids, { referenceIds }), [editions, ids, referenceIds]);
  const clashes = useMemo(() => findClashes(editions, day, { days: windowDays, ids, today }), [editions, day, windowDays, ids, today]);
  const regions = useMemo(() => [...new Set([
    ...(filters.regions ?? []),
    ...(filters.provinces ?? []).map(regionIdForProvince).filter(Boolean),
  ])], [filters.regions, filters.provinces]);
  const nearHolidays = useMemo(
    () => holidaysNear(calendar?.holidays, day, { days: windowDays, regions }),
    [calendar, day, windowDays, regions],
  );

  // Mapa de la fecha: dónde cae lo anunciado y lo de hace un año (círculo = cuántas).
  const clashMap = useMemo(() => clashesByProvince(clashes), [clashes]);
  const clashCounts = useMemo(() => new Map([...clashMap.byProvince].map(([provinceId, entry]) => [provinceId, entry.announced.length + entry.lastYear.length])), [clashMap]);
  const { classes: clashClasses, classOf: clashClassOf } = useMemo(() => buildClashMapClasses({
    byProvince: clashMap.byProvince,
    labels: { announced: t("stats.calendar.map.announced"), lastYear: t("stats.calendar.map.lastYear"), none: t("stats.calendar.map.none") },
  }), [clashMap, t]);
  const ineIndex = useMemo(() => buildIneCodeIndex(population), [population]);
  const selectedProvinces = useMemo(() => new Set((filters.provinces ?? []).map((v) => String(v).toLowerCase())), [filters.provinces]);

  if (status === "loading") return <p className="stats-panel-note">{t("stats.calendar.loading")}</p>;
  if (status === "error") return <p className="stats-panel-note">{t("stats.calendar.unavailable")}</p>;

  const monthName = (month) => new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2000, month - 1, 15)));
  const formatDay = (value) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T12:00:00Z`));
  const scale = Math.max(1, ...months.map((row) => Math.max(row.count, row.referenceCount)));
  const cfpScale = Math.max(1, ...months.map((row) => row.cfpCloses));
  const mine = editions.filter((edition) => edition.communityIds.some((id) => ids.has(id)));
  const withCfp = mine.filter((edition) => edition.cfp?.closes).length;
  const { coverage = {} } = calendar;
  const pick = (month) => setDay(nextMidMonth(month, today));
  const currentMonth = Number(day.slice(5, 7));

  const monthShort = (month) => new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2000, month - 1, 15))).replace(".", "");
  const monthRows = (valueOf, scaleOf, { ghost = false, label } = {}) => (
    <StatsColumns max={scaleOf} ariaLabel={label}
      rows={months.map((row) => ({
        key: row.month,
        label: monthShort(row.month),
        up: valueOf(row),
        ghost: ghost && showReference ? row.referenceCount : null,
        selected: row.month === currentMonth,
        onClick: () => pick(row.month),
        title: t("stats.calendar.monthTitle", { month: monthName(row.month), held: row.held, announced: row.announced, cfp: row.cfpCloses }),
      }))} />
  );
  const peakLine = (prefix, valueOf) => {
    const peak = describePeak(months, { countOf: valueOf, labelOf: (row) => monthName(row.month), locale });
    return peak && <p className="stats-chart-insight">{t(`stats.calendar.${prefix}_${peak.key}`, peak.values)}</p>;
  };

  const editionItem = (edition) => {
    const where = edition.online ? t("stats.calendar.online") : edition.provinceIds.map((id) => provinceLabel(id, locale)).join(", ");
    const when = edition.start === edition.end ? formatDay(edition.start) : `${formatDay(edition.start)} – ${formatDay(edition.end)}`;
    return (
      <li key={`${edition.name}-${edition.start}`} className={`stats-clash${showReference && edition.matches ? " stats-clash--match" : ""}`}>
        <span className="stats-clash-name">{edition.name}</span>
        <span className="stats-clash-meta">
          {when}{where ? ` · ${where}` : ""}
          {showReference && edition.matches && <span className="stats-clash-badge">{t("stats.calendar.sameFilters")}</span>}
        </span>
      </li>
    );
  };

  const yearNotes = nearHolidays.years.filter((entry) => entry.status !== "published");
  const describeClash = (provinceId) => {
    const entry = clashMap.byProvince.get(provinceId);
    const lines = [provinceLabel(provinceId, locale)];
    if (!entry) return `${lines[0]}\n${t("stats.calendar.map.none")}`;
    for (const edition of entry.announced) lines.push(t("stats.calendar.map.tooltipAnnounced", { name: edition.name, day: formatDay(edition.start) }));
    for (const edition of entry.lastYear) lines.push(t("stats.calendar.map.tooltipLastYear", { name: edition.name, day: formatDay(edition.start) }));
    return lines.join("\n");
  };

  return (
    <>
      <div className="stats-grid">
        <section className="stats-chart" aria-labelledby="stats-calendar-months">
          <h4 id="stats-calendar-months" className="stats-chart-title">{t("stats.calendar.monthsTitle")}</h4>
          {assessSample({ known: mine.length, total: mine.length }).level === "ok" && peakLine("months", (row) => row.count)}
          <p className="stats-chart-hint">{t("stats.calendar.monthsHint")}</p>
          <SampleGuard assessment={assessSample({ known: mine.length, total: mine.length })}>
            {monthRows((row) => row.count, scale, { ghost: true, label: t("stats.calendar.monthsTitle") })}
          </SampleGuard>
          <p className="stats-chart-notes">
            {t("stats.calendar.coverage", { loaded: coverage.loaded ?? 0, conferences: coverage.conferences ?? 0, from: formatDay(calendar.window.from) })}
          </p>
        </section>
        <section className="stats-chart" aria-labelledby="stats-calendar-cfp">
          <h4 id="stats-calendar-cfp" className="stats-chart-title">{t("stats.calendar.cfpTitle")}</h4>
          {assessSample({ known: withCfp, total: mine.length }).level === "ok" && peakLine("cfp", (row) => row.cfpCloses)}
          <p className="stats-chart-hint">{t("stats.calendar.cfpHint")}</p>
          <SampleGuard assessment={assessSample({ known: withCfp, total: mine.length })}>
            {monthRows((row) => row.cfpCloses, cfpScale, { label: t("stats.calendar.cfpTitle") })}
          </SampleGuard>
          <p className="stats-chart-notes">{t("stats.calendar.cfpCoverage", { count: withCfp })}</p>
        </section>
      </div>

      <section className="stats-chart stats-chart--wide stats-date-check" aria-labelledby="stats-calendar-check">
        <div className="stats-chart-head">
          <h4 id="stats-calendar-check" className="stats-chart-title">{t("stats.calendar.checkTitle")}</h4>
          <div className="stats-date-controls">
            <label className="stats-select">
              <span>{t("stats.calendar.dateLabel")}</span>
              <input type="date" className="input is-small" value={day} onChange={(event) => setDay(event.target.value)} />
            </label>
            <label className="stats-select">
              <span>{t("stats.calendar.windowLabel")}</span>
              <span className="select is-small">
                <select value={windowDays} onChange={(event) => setWindowDays(Number(event.target.value))}>
                  {WINDOWS.map((value) => <option key={value} value={value}>{t("stats.calendar.window", { count: value })}</option>)}
                </select>
              </span>
            </label>
          </div>
        </div>
        <p className="stats-chart-hint">{t("stats.calendar.checkHint")}</p>

        <div className="stats-date-columns">
          <div>
            <h5 className="stats-date-heading">{t("stats.calendar.announced", { count: clashes.announced.length })}</h5>
            {clashes.announced.length ? <ul className="stats-clashes">{clashes.announced.map(editionItem)}</ul>
              : <p className="stats-chart-empty">{t("stats.calendar.noneAnnounced")}</p>}
          </div>
          <div>
            <h5 className="stats-date-heading">{t("stats.calendar.lastYear", { count: clashes.lastYear.length })}</h5>
            {clashes.lastYear.length ? <ul className="stats-clashes">{clashes.lastYear.map(editionItem)}</ul>
              : <p className="stats-chart-empty">{t("stats.calendar.noneLastYear")}</p>}
          </div>
          <div>
            <h5 className="stats-date-heading">{t("stats.calendar.holidays", { count: nearHolidays.items.length })}</h5>
            {nearHolidays.items.length > 0 && (
              <ul className="stats-clashes">
                {nearHolidays.items.map((holiday) => (
                  <li key={`${holiday.date}-${holiday.name}`} className="stats-clash">
                    <span className="stats-clash-name">{holiday.name}</span>
                    <span className="stats-clash-meta">
                      {formatDay(holiday.date)} · {holiday.regions === null
                        ? t("stats.calendar.national")
                        : holiday.regions.map((region) => labelFor("regions", region)).join(", ")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {nearHolidays.items.length === 0 && yearNotes.every((entry) => entry.status !== "missing") && (
              <p className="stats-chart-empty">{t("stats.calendar.noHolidays")}</p>
            )}
            {yearNotes.map((entry) => (
              <p key={entry.year} className="stats-calendar-warning">
                <i className="fas fa-triangle-exclamation" aria-hidden="true" />{" "}
                {t(`stats.calendar.holidays_${entry.status}`, { year: entry.year })}
              </p>
            ))}
            <p className="stats-chart-notes">
              {t(regions.length ? "stats.calendar.holidaysScopeZone" : "stats.calendar.holidaysScopeAll")}{" "}
              {t("stats.calendar.holidaysNoLocal")}{" "}
              <a href={calendar.holidays?.source?.url} target="_blank" rel="noopener noreferrer">{calendar.holidays?.source?.name}</a>.
            </p>
          </div>
        </div>

        {population && (clashes.announced.length > 0 || clashes.lastYear.length > 0) && (
          <figure className="stats-map-figure stats-clash-map">
            <h5 className="stats-date-heading">{t("stats.calendar.map.title")}</h5>
            <Suspense fallback={<div className="stats-map stats-map--loading" />}>
              <StatsMap counts={clashCounts} rates={null} colorClasses={clashClasses} classOf={clashClassOf}
                legendTitle={t("stats.calendar.map.legend")} countTitle={t("stats.calendar.map.legendCount")}
                sizeMax={Math.max(CLASH_SIZE_REFERENCE, ...clashCounts.values())}
                selected={selectedProvinces} ineIndex={ineIndex} describe={describeClash} locale={locale}
                onToggleProvince={(provinceId) => onToggle("provinces", provinceId)} />
            </Suspense>
            <figcaption>
              <p className="stats-map-note">{t("stats.calendar.map.note")}</p>
              {clashMap.unplaced > 0 && <p className="stats-map-note">{t("stats.calendar.map.unplaced", { count: clashMap.unplaced })}</p>}
            </figcaption>
          </figure>
        )}
      </section>
    </>
  );
}
