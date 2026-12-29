import { useEffect, useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAllCommunities } from "../../stores/community.store.js";
import { useNewsStore } from "../../stores/news.store.js";
import { FollowPanel } from "../FollowPanel.jsx";
import { CommunityLogo } from "../CommunityLogo.jsx";
import { FeedPicker } from "../DirectoryGuideModal/FeedPicker.jsx";
import { buildFeedCalendarUrls } from "../../lib/eventCalendar.js";
import { resolveOteText } from "../../lib/oteText.js";
import { SPAIN_REGIONS, feedUrl, regionLabel } from "../../lib/spainRegions.js";
import { buildOteReaderUrl, eventDay, formatEventWhere } from "../CommunityModal/oteEvents.js";
import {
  collapseRecurringEvents,
  filterAgendaByRegion,
  groupAgendaByMonth,
  groupAgendaSources,
  isChangeLinkable,
  resolveAgendaPublishers,
  selectRecentChanges,
  selectUpcomingAgenda,
  summarizeActivity,
} from "../../lib/newsView.js";
import { ActivityLine } from "./ActivityLine.jsx";
import "../DirectoryGuideModal/DirectoryGuideModal.css";
import "./NewsView.css";

const OTE_ADOPTERS_URL = "https://opentechevents.org/#adopters";
/** La tira enseña lo de las últimas semanas; el resto, al desplegar. */
const STRIP_SIZE = 12;
const AGENDA_STEP = 25;
const SOURCES_PREVIEW = 8;
/** Tres filas del mosaico en la columna lateral. */
const PUBLISHERS_PREVIEW = 18;
/** Fechas de un evento recurrente que se enumeran antes del "+N". */
const OCCURRENCES_LISTED = 3;
const DESKTOP_QUERY = "(min-width: 1024px)";

const CHANGE_ICONS = {
  added: "fa-circle-plus",
  inactive: "fa-moon",
  merged: "fa-code-merge",
  reactivated: "fa-rotate-left",
  deleted: "fa-circle-minus",
};

function formatDay(value, locale) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Madrid" }).format(date);
}

/** Día y mes de una fecha OTE ("2027-01-26T19:00"), sin pasar por zonas horarias. */
function dayParts(value, locale) {
  const day = eventDay(value);
  if (!day) return null;
  const date = new Date(`${day}T00:00:00Z`);
  return {
    day: String(date.getUTCDate()),
    month: new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(date).replace(".", ""),
    monthKey: day.slice(0, 7),
    short: new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }).format(date),
    long: new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(date),
  };
}

function eventTime(value) {
  const match = typeof value === "string" ? value.match(/T(\d{2}:\d{2})/) : null;
  return match ? match[1] : null;
}

function monthLabel(key, locale) {
  if (!/^\d{4}-\d{2}$/.test(key)) return "";
  const label = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${key}-01T00:00:00Z`));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function useIsDesktop() {
  const [matches, setMatches] = useState(() => typeof window !== "undefined" && Boolean(window.matchMedia?.(DESKTOP_QUERY).matches));
  useEffect(() => {
    const query = window.matchMedia?.(DESKTOP_QUERY);
    if (!query) return undefined;
    const onChange = () => setMatches(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return matches;
}

function communityIdentifier(community) {
  if (community?.slug) return community.slug;
  return Number.isInteger(community?.id) ? String(community.id) : null;
}

function CommunityLink({ community, onOpenCommunity, className = "news-community-link", children }) {
  const identifier = communityIdentifier(community);
  if (!identifier) return <span className={className}>{children ?? community?.name}</span>;
  return (
    <button type="button" className={className} onClick={() => onOpenCommunity(identifier)}>
      {children ?? community.name}
    </button>
  );
}

/*
  Seguir una fuente directamente: es la acción principal de la agenda, por delante de la
  agregada. RSS en el panel (copiar la URL) y el calendario como enlaces: lo convierte OTE, y
  sólo se visita al pulsar (nada se carga al pintar la vista).

  `iconOnly`: el atajo de cada evento. El botón con texto vive en el bloque de fuentes, que es
  donde se ofrece una vez por fuente en vez de en cada evento.
*/
function SourceFollow({ source, locale, iconOnly = false }) {
  const { t } = useTranslation();
  const urls = buildFeedCalendarUrls(source.feedUrl, { locale });
  if (!urls) return null;
  const who = source.communities[0]?.name ?? source.domain;
  const reader = buildOteReaderUrl(source.feedUrl);
  return (
    <FollowPanel
      className="news-source-follow"
      buttonClassName={iconOnly ? "news-follow-icon" : "button is-small news-follow-btn"}
      buttonText={iconOnly ? null : t("news.follow")}
      buttonLabel={t("news.source.followAria", { source: who })}
      buttonTitle={t("news.source.followTitle")}
      title={t("news.source.panelTitle", { source: who })}
      options={[{ key: "rss", label: t("news.source.rss"), hint: t("news.source.rssHint", { domain: source.domain }), url: urls.rss }]}>
      <p className="follow-panel-note">{t("news.source.calendar")}</p>
      <p className="news-source-calendar">
        <a href={urls.webcal}>{t("news.source.webcal")}</a>
        <a href={urls.google} target="_blank" rel="noopener noreferrer">Google Calendar</a>
        {reader && <a href={reader} target="_blank" rel="noopener noreferrer">{t("news.source.reader")}</a>}
      </p>
    </FollowPanel>
  );
}

function ChangeCard({ change, locale, logoOf, onOpenCommunity }) {
  const { t } = useTranslation();
  const linkable = isChangeLinkable(change);
  const community = change.community ?? {};
  const detail = change.type === "merged" && change.mergedInto
    ? t("news.changes.mergedInto", { target: change.mergedInto.name })
    : change.type === "deleted" && change.removalReason
      ? t("news.changes.reason", { reason: change.removalReason })
      : null;
  const body = (
    <>
      {/* Una baja ya no tiene ficha ni logo publicado: iniciales en gris. */}
      <CommunityLogo name={community.name} src={change.type === "deleted" ? null : logoOf(community.id)} decorative
        className="news-logo news-logo--md" placeholderClassName="news-logo news-logo--md news-logo--initials" loading="lazy" />
      <span className="news-change-text">
        <span className={`news-change-tag news-change-tag--${change.type}`}>
          <i className={`fas ${CHANGE_ICONS[change.type] ?? "fa-circle"}`} aria-hidden="true" />
          {t(`news.changes.tag.${change.type}`)}
        </span>
        <span className="news-change-name">{community.name}</span>
        {detail && <span className="news-change-detail">{detail}</span>}
        <time className="news-change-date" dateTime={change.date}>{formatDay(change.date, locale)}</time>
      </span>
    </>
  );
  return (
    <li className={`news-change-card news-change-card--${change.type}`}>
      {linkable
        ? <CommunityLink community={community} onOpenCommunity={onOpenCommunity} className="news-change-button">{body}</CommunityLink>
        : <span className="news-change-button news-change-button--static">{body}</span>}
    </li>
  );
}

function AgendaRow({ event, locale, logoOf, onOpenCommunity }) {
  const { t } = useTranslation();
  const name = resolveOteText(event, "name", locale);
  const nameLang = name.lang && name.lang.split("-")[0] !== locale ? name.lang : undefined;
  const start = dayParts(event.startDate, locale);
  const end = dayParts(event.endDate, locale);
  const multiDay = end && end.long !== start?.long;
  const sameMonth = multiDay && end.monthKey === start?.monthKey;
  const time = eventTime(event.startDate);
  const where = formatEventWhere(event, { onlineLabel: t("news.agenda.online") });
  const { source } = event;
  const owner = source.communities[0];
  const more = event.occurrences.slice(1);
  const listed = more.slice(0, OCCURRENCES_LISTED).map((occurrence) => dayParts(occurrence.startDate, locale)?.short).filter(Boolean);
  const hidden = more.length - listed.length;

  const facts = [];
  // Un rango que cruza de mes no cabe en el bloque de fecha: se dice entero en la línea.
  if (multiDay && !sameMonth) facts.push(t("news.agenda.until", { date: end.short }));
  if (time) facts.push(time);
  if (where) facts.push(where);

  return (
    <li className="news-event">
      {start && (
        <time className="news-event-date" dateTime={eventDay(event.startDate)}
          aria-label={multiDay ? `${start.long} – ${end.long}` : start.long}>
          <span className={`news-event-day${sameMonth ? " news-event-day--range" : ""}`}>{sameMonth ? `${start.day}–${end.day}` : start.day}</span>
          <span className="news-event-month">{start.month}</span>
        </time>
      )}
      <div className="news-event-body">
        <p className="news-event-name" lang={nameLang}>
          {event.url
            ? <a href={event.url} target="_blank" rel="noopener noreferrer">{name.value}</a>
            : name.value}
        </p>
        <p className="news-event-facts">
          {facts.join(" · ")}
          {(event.status === "tentative" || event.status === "postponed") && (
            <> · <span className="news-event-note">{t(`communityModal.oteEvents.dateNote.${event.status}`)}</span></>
          )}
          {more.length > 0 && (
            <span className="news-event-repeats">
              <i className="fas fa-repeat" aria-hidden="true" />{" "}
              {t("news.agenda.also", { dates: listed.join(", ") })}
              {hidden > 0 && ` ${t("news.agenda.andMore", { count: hidden })}`}
            </span>
          )}
        </p>
        {event.cfp && (
          <p className="news-event-cfp">
            <i className="fas fa-microphone" aria-hidden="true" />{" "}
            <a href={event.cfp.url} target="_blank" rel="noopener noreferrer">
              {event.cfp.state === "open"
                ? t("news.agenda.cfpOpen", { date: formatDay(event.cfp.at, locale) })
                : event.cfp.state === "opens"
                  ? t("news.agenda.cfpOpens", { date: formatDay(event.cfp.at, locale) })
                  : t("news.agenda.cfpUndated")}
            </a>
          </p>
        )}
        {/* La fuente, con el mismo tamaño que el nombre: es el sitio donde seguir el evento. */}
        <div className="news-event-source">
          <CommunityLogo name={owner?.name} src={logoOf(owner?.id)} decorative
            className="news-logo news-logo--xs" placeholderClassName="news-logo news-logo--xs news-logo--initials" loading="lazy" />
          <span className="news-event-source-text">
            <span className="is-sr-only">{t("news.agenda.via")} </span>
            {source.communities.map((community, index) => (
              <span key={community.slug}>
                {index > 0 && ", "}
                <CommunityLink community={community} onOpenCommunity={onOpenCommunity} />
              </span>
            ))}
            {source.domain && <span className="news-event-domain"> · {source.domain}</span>}
          </span>
          <SourceFollow source={source} locale={locale} iconOnly />
        </div>
      </div>
    </li>
  );
}

/**
 * Vista de Novedades (#605), en `?view=news`. Reúne lo que cambia: el directorio, las agendas
 * de las comunidades y los canales para enterarse. No es un calendario: los eventos se recogen
 * de los feeds que publican las propias comunidades, y lo primero que se ofrece de cada uno es
 * seguir su fuente.
 *
 * Dos franjas: arriba la tira de lo último en el directorio (con logos: es lo más visual y lo
 * que hace notar movimiento); debajo, la agenda en la columna ancha y, al lado, fuentes,
 * agendas en abierto y canales. Las columnas son bloques independientes y no filas de un grid:
 * así ninguna deja un hueco por la altura de la otra.
 */
export function NewsView({ onOpenCommunity, onBack }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage === "en" ? "en" : "es";
  const regionSelectId = useId();
  const isDesktop = useIsDesktop();
  const status = useNewsStore((state) => state.status);
  const directory = useNewsStore((state) => state.directory);
  const agenda = useNewsStore((state) => state.agenda);
  const directoryFailed = useNewsStore((state) => state.directoryFailed);
  const agendaFailed = useNewsStore((state) => state.agendaFailed);
  const fetchNews = useNewsStore((state) => state.fetchNews);
  const communities = useAllCommunities();
  const [showAllChanges, setShowAllChanges] = useState(false);
  const [agendaLimit, setAgendaLimit] = useState(AGENDA_STEP);
  const [regionId, setRegionId] = useState("");
  const [showAllSources, setShowAllSources] = useState(false);
  const [showAllPublishers, setShowAllPublishers] = useState(false);

  useEffect(() => { fetchNews(); }, [fetchNews]);

  // "Ahora" fijo mientras la vista está abierta: si cambiara en cada render, la lista se
  // reordenaría sola mientras alguien la lee.
  const now = useMemo(() => new Date(), [status]); // eslint-disable-line react-hooks/exhaustive-deps

  // Los logos salen del store (ya resueltos contra BASE_URL): los JSON de novedades traen el
  // id de la comunidad, y duplicar ahí la imagen sería otro sitio que mantener.
  const logoById = useMemo(() => new Map(communities.map((community) => [community.id, community.thumbnailUrl])), [communities]);
  const logoOf = (id) => (Number.isInteger(id) ? logoById.get(id) ?? null : null);

  const activity = useMemo(() => summarizeActivity({ directory, agenda, now }), [directory, agenda, now]);
  const upcoming = useMemo(() => selectUpcomingAgenda(agenda, { now }), [agenda, now]);
  const visibleAgenda = useMemo(() => filterAgendaByRegion(upcoming, regionId || null), [upcoming, regionId]);
  const agendaRows = useMemo(() => collapseRecurringEvents(visibleAgenda), [visibleAgenda]);
  const months = useMemo(() => groupAgendaByMonth(agendaRows.slice(0, agendaLimit)), [agendaRows, agendaLimit]);
  const sources = useMemo(() => groupAgendaSources(visibleAgenda), [visibleAgenda]);
  const changes = useMemo(() => selectRecentChanges(directory, { limit: Infinity }), [directory]);
  const publishers = useMemo(() => resolveAgendaPublishers(communities, { locale }), [communities, locale]);

  const regions = useMemo(() => SPAIN_REGIONS
    .map((region) => ({
      id: region.id,
      label: regionLabel(region.id, locale),
      count: upcoming.filter((event) => event.regionIds?.includes(region.id)).length,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, locale)), [upcoming, locale]);

  const regionScope = regionId ? { region: regionId } : {};
  const aggregatedOptions = [
    {
      key: "agenda",
      label: regionId ? t("news.agenda.aggregatedRegion", { region: regionLabel(regionId, locale) }) : t("news.agenda.aggregated"),
      hint: t("news.agenda.aggregatedHint"),
      url: feedUrl(locale, { section: "agenda", ...regionScope }),
    },
    {
      key: "cfp",
      label: t("news.agenda.aggregatedCfp"),
      hint: t("news.agenda.aggregatedCfpHint"),
      url: feedUrl(locale, { section: "cfp", ...regionScope }),
    },
  ];

  const isLoading = status !== "ready";
  const hasAgenda = !isLoading && !agendaFailed;
  const visibleChanges = showAllChanges ? changes : changes.slice(0, STRIP_SIZE);
  const visibleSources = showAllSources ? sources : sources.slice(0, SOURCES_PREVIEW);
  const visiblePublishers = showAllPublishers ? publishers : publishers.slice(0, PUBLISHERS_PREVIEW);

  return (
    <section className="news-view" aria-labelledby="news-view-title">
      <header className="news-header">
        {/* La salida, a la vista: el buscador de arriba sigue ahí, pero no dice que lleve al
            listado, y el logo de la cabecera tampoco. */}
        {onBack && (
          <button type="button" className="news-back" onClick={onBack}>
            <i className="fas fa-arrow-left" aria-hidden="true" /> {t("news.backToDirectory")}
          </button>
        )}
        <h2 id="news-view-title" className="news-title">{t("news.title")}</h2>
        <p className="news-lead">{t("news.lead")}</p>
        {!isLoading && (
          <ActivityLine activity={activity} now={now} className="news-activity"
            links={{ newCommunities: "#news-changes-title", events: "#news-agenda-title" }} />
        )}
      </header>

      <section className="news-section news-strip" aria-labelledby="news-changes-title">
        <div className="news-section-head">
          <div>
            <h3 id="news-changes-title" className="news-section-title">{t("news.changes.title")}</h3>
            <p className="news-section-lead">{t("news.changes.lead")}</p>
          </div>
          <div className="news-section-actions">
            {changes.length > STRIP_SIZE && (
              <button type="button" className="button is-small is-light" aria-expanded={showAllChanges}
                onClick={() => setShowAllChanges((value) => !value)}>
                {showAllChanges ? t("news.showLess") : t("news.changes.showAll", { count: changes.length })}
              </button>
            )}
            <FollowPanel
              className="news-section-follow"
              buttonClassName="button is-small news-follow-btn"
              buttonText={t("news.follow")}
              buttonLabel={t("news.changes.followAria")}
              buttonTitle={t("follow.buttonTitle")}
              title={t("news.changes.followTitle")}
              options={[{ key: "all", label: t("news.changes.feed"), hint: t("news.changes.feedHint"), url: feedUrl(locale) }]} />
          </div>
        </div>
        {isLoading && <p className="news-muted">{t("news.loading")}</p>}
        {!isLoading && directoryFailed && <p className="news-muted">{t("news.changes.unavailable")}</p>}
        {!isLoading && !directoryFailed && changes.length === 0 && <p className="news-muted">{t("news.changes.empty")}</p>}
        {changes.length > 0 && (
          <ul className={`news-changes${showAllChanges ? " news-changes--all" : ""}`}>
            {visibleChanges.map((change) => (
              <ChangeCard key={change.id} change={change} locale={locale} logoOf={logoOf} onOpenCommunity={onOpenCommunity} />
            ))}
          </ul>
        )}
      </section>

      <div className="news-columns">
        <section className="news-section news-agenda" aria-labelledby="news-agenda-title">
          <div className="news-section-head">
            <h3 id="news-agenda-title" className="news-section-title">{t("news.agenda.title")}</h3>
            {hasAgenda && upcoming.length > 0 && (
              <div className="news-agenda-filter">
                <label htmlFor={regionSelectId} className="is-sr-only">{t("news.agenda.where")}</label>
                <i className="fas fa-location-dot" aria-hidden="true" />
                <select id={regionSelectId} value={regionId} onChange={(event) => { setRegionId(event.target.value); setAgendaLimit(AGENDA_STEP); }}>
                  <option value="">{t("news.agenda.everywhere", { count: upcoming.length })}</option>
                  {regions.map((region) => (
                    <option key={region.id} value={region.id} disabled={region.count === 0}>{region.label} ({region.count})</option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <p className="news-section-lead">{t("news.agenda.lead")}</p>

          {isLoading && <p className="news-muted">{t("news.loading")}</p>}
          {!isLoading && agendaFailed && <p className="news-muted">{t("news.agenda.unavailable")}</p>}
          {hasAgenda && agendaRows.length === 0 && (
            <p className="news-muted">{regionId ? t("news.agenda.emptyRegion") : t("news.agenda.empty")}</p>
          )}
          {months.map((month) => (
            <div key={month.key} className="news-month">
              <h4 className="news-month-title">{monthLabel(month.key, locale)}</h4>
              <ul className="news-events">
                {month.events.map((event) => (
                  <AgendaRow key={event.id} event={event} locale={locale} logoOf={logoOf} onOpenCommunity={onOpenCommunity} />
                ))}
              </ul>
            </div>
          ))}
          {agendaRows.length > agendaLimit && (
            <button type="button" className="button is-small is-light news-more" onClick={() => setAgendaLimit((limit) => limit + AGENDA_STEP)}>
              {t("news.more")}
            </button>
          )}

          {/* La agregada, en segundo plano: lo fiable es seguir cada fuente. */}
          {hasAgenda && (
            <div className="news-aggregated">
              <p>{t("news.agenda.aggregatedLead")}</p>
              <FollowPanel
                className="news-section-follow"
                buttonClassName="button is-small is-light news-follow-btn"
                buttonText={t("news.agenda.aggregatedButton")}
                buttonLabel={t("news.agenda.aggregatedButton")}
                buttonTitle={t("follow.buttonTitle")}
                title={t("news.agenda.aggregatedTitle")}
                options={aggregatedOptions} />
            </div>
          )}
        </section>

        <aside className="news-aside">
          {hasAgenda && sources.length > 0 && (
            // Plegado en móvil: ahí va después de toda la agenda, y abierto empujaba los canales.
            <details className="news-section news-sources" open={isDesktop} key={isDesktop ? "desktop" : "mobile"}>
              <summary className="news-section-title">
                {t("news.sources.title")} <span className="news-count">{sources.length}</span>
              </summary>
              <p className="news-section-lead">{t("news.sources.lead")}</p>
              <ul className="news-source-list">
                {visibleSources.map((source) => {
                  const owner = source.communities[0];
                  return (
                    <li key={source.feedUrl} className="news-source">
                      <CommunityLogo name={owner?.name} src={logoOf(owner?.id)} decorative
                        className="news-logo news-logo--sm" placeholderClassName="news-logo news-logo--sm news-logo--initials" loading="lazy" />
                      <span className="news-source-text">
                        <CommunityLink community={owner} onOpenCommunity={onOpenCommunity} />
                        <span className="news-source-meta">
                          {source.domain} · {t("news.sources.events", { count: source.count })}
                        </span>
                      </span>
                      <SourceFollow source={source} locale={locale} />
                    </li>
                  );
                })}
              </ul>
              {sources.length > SOURCES_PREVIEW && (
                <button type="button" className="button is-small is-light news-more" aria-expanded={showAllSources}
                  onClick={() => setShowAllSources((value) => !value)}>
                  {showAllSources ? t("news.showLess") : t("news.sources.all", { count: sources.length })}
                </button>
              )}
            </details>
          )}

          <section className="news-section news-publishers-block" aria-labelledby="news-publishers-title">
            <h3 id="news-publishers-title" className="news-section-title">
              {t("news.publishers.title")} <span className="news-count">{publishers.length}</span>
            </h3>
            <p className="news-section-lead">
              {t("news.publishers.lead", { count: publishers.length })}{" "}
              <a href={OTE_ADOPTERS_URL} target="_blank" rel="noopener noreferrer">{t("news.publishers.adopters")}</a>
            </p>
            {publishers.length > 0 && (
              <ul className="news-mosaic">
                {visiblePublishers.map((publisher) => (
                  <li key={publisher.id ?? publisher.name}>
                    <CommunityLink community={{ id: publisher.id, name: publisher.name }} onOpenCommunity={onOpenCommunity} className="news-mosaic-item">
                      <CommunityLogo name={publisher.name} src={logoOf(publisher.id)}
                        className="news-logo news-logo--lg" placeholderClassName="news-logo news-logo--lg news-logo--initials" loading="lazy" />
                      <span className="news-mosaic-tooltip" aria-hidden="true">{publisher.name}</span>
                    </CommunityLink>
                  </li>
                ))}
              </ul>
            )}
            {publishers.length > PUBLISHERS_PREVIEW && (
              <button type="button" className="button is-small is-light news-more" aria-expanded={showAllPublishers}
                onClick={() => setShowAllPublishers((value) => !value)}>
                {showAllPublishers ? t("news.publishers.less") : t("news.publishers.all", { count: publishers.length })}
              </button>
            )}
            <p className="news-section-note">{t("news.publishers.yours")}</p>
          </section>

          <section className="news-section news-channels" aria-labelledby="news-channels-title">
            <h3 id="news-channels-title" className="news-section-title">{t("news.channels.title")}</h3>
            <p className="news-section-lead">{t("news.channels.lead")}</p>
            <h4 className="news-channel-title"><i className="fas fa-rss" aria-hidden="true" /> {t("news.channels.rss")}</h4>
            <FeedPicker />
            <h4 className="news-channel-title"><i className="fas fa-hourglass-half" aria-hidden="true" /> {t("news.channels.soonTitle")}</h4>
            <p className="news-muted">{t("news.channels.soon")}</p>
          </section>
        </aside>
      </div>
    </section>
  );
}
