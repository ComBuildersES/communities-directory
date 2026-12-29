import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAllCommunities } from "../../stores/community.store.js";
import { useNewsStore } from "../../stores/news.store.js";
import { FollowPanel } from "../FollowPanel.jsx";
import { CommunityLogo } from "../CommunityLogo.jsx";
import { FeedPicker } from "../DirectoryGuideModal/FeedPicker.jsx";
import { AddEventToCalendar, FollowAgendaMenu } from "../EventCalendar/EventCalendarMenus.jsx";
import { getOteFeedUrls } from "../../lib/communityUrls.js";
import { resolveOteText } from "../../lib/oteText.js";
import { SPAIN_REGIONS, feedUrl, regionLabel } from "../../lib/spainRegions.js";
import { eventDay, formatEventWhere } from "../CommunityModal/oteEvents.js";
import {
  AGENDA_KIND_BIG,
  KEY_DATES_ANCHOR,
  collapseRecurringEvents,
  collectKeyDates,
  filterAgendaByRegion,
  groupAgendaByMonth,
  groupSourcesByCommunity,
  isBigEvent,
  isChangeLinkable,
  resolveAgendaPublishers,
  selectRecentChanges,
  selectUpcomingAgenda,
  summarizeActivity,
  toOteEvent,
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
/** Hitos por grupo antes de "ver todas": un post enseña unas pocas, la página puede tener veinte. */
const KEY_DATES_PREVIEW = 6;
const DESKTOP_QUERY = "(min-width: 1024px)";

const CHANGE_ICONS = {
  added: "fa-circle-plus",
  inactive: "fa-moon",
  merged: "fa-code-merge",
  reactivated: "fa-rotate-left",
  deleted: "fa-circle-minus",
};

/*
  Grupos de fechas clave, con los colores de las infografías que se publican en redes: quien
  llega desde un post reconoce lo que acaba de ver.
*/
/*
  Orden por relevancia: lo que se puede hacer **ya** (CFP que cierra, CFP abierto) antes que
  lo que aún no ha empezado. En dos columnas, además, quedan emparejados los grupos largos
  (cierra / abierto) en la primera fila y los cortos (fin de entradas / abre) en la segunda:
  con "Abre CFP" junto a "Cierra CFP", uno o dos elementos al lado de seis dejaban un hueco.
*/
const KEY_DATE_GROUPS = [
  { type: "cfp-closes", icon: "fa-hourglass-end" },
  { type: "cfp-open", icon: "fa-microphone" },
  { type: "offer-closes", icon: "fa-ticket" },
  { type: "cfp-opens", icon: "fa-door-open" },
];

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

/** Día de un instante (un plazo con zona) en la zona del directorio, como `YYYY-MM-DD`. */
function instantDay(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

/** "4–6 mar", "27 feb" o "28 feb – 2 mar": las fechas del evento en una línea corta. */
function eventRange(event, locale) {
  const start = dayParts(event.startDate, locale);
  if (!start) return "";
  const end = dayParts(event.endDate, locale);
  if (!end || end.long === start.long) return start.short;
  if (end.monthKey === start.monthKey) return `${start.day}–${end.short}`;
  return `${start.short} – ${end.short}`;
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
  El nombre del evento abre la **ficha de quien lo anuncia**, colocada en ese evento: quien lee
  "Fechas clave" casi nunca conoce el evento, y lo primero es saber de qué va, en qué idioma y
  quién lo organiza. Eso lo responde la ficha con el mismo formato para todos; la web de cada
  conferencia, no. Y la ficha se abre encima de la vista: se cierra y se sigue donde se estaba.

  La web del evento queda como enlace propio con su icono de salida (`EventWebLink`). Sin
  comunidad en el directorio a la que llevar, el nombre lleva a la web, con el icono.
*/
function eventFocus(event) {
  return { id: event.id, url: event.url, name: event.name, startDate: event.startDate, feedUrl: event.source?.feedUrl };
}

function EventName({ event, locale, onOpenCommunity }) {
  const { t } = useTranslation();
  const name = resolveOteText(event, "name", locale);
  const lang = name.lang && name.lang.split("-")[0] !== locale ? name.lang : undefined;
  const owner = event.source?.communities?.[0];
  const identifier = communityIdentifier(owner);
  if (identifier && onOpenCommunity) {
    return (
      <button type="button" className="news-event-open" lang={lang}
        title={t("news.event.openFicha", { community: owner.name })}
        onClick={() => onOpenCommunity(identifier, { focusEvent: eventFocus(event) })}>
        {name.value}
      </button>
    );
  }
  return event.url
    ? <a href={event.url} target="_blank" rel="noopener noreferrer" lang={lang}>
        {name.value} <i className="fas fa-arrow-up-right-from-square news-external" aria-hidden="true" />
      </a>
    : <span lang={lang}>{name.value}</span>;
}

/** El logo también abre la ficha; fuera del orden de tabulación, porque el nombre ya lo hace. */
function EventLogo({ event, logoOf, onOpenCommunity, size }) {
  const owner = event.source?.communities?.[0];
  const identifier = communityIdentifier(owner);
  const logo = (
    <CommunityLogo name={owner?.name} src={logoOf(owner?.id)} decorative
      className={`news-logo news-logo--${size}`} placeholderClassName={`news-logo news-logo--${size} news-logo--initials`} loading="lazy" />
  );
  if (!identifier || !onOpenCommunity) return logo;
  return (
    <button type="button" className="news-logo-button" tabIndex={-1} aria-hidden="true"
      onClick={() => onOpenCommunity(identifier, { focusEvent: eventFocus(event) })}>
      {logo}
    </button>
  );
}

/** La web del evento, cuando el nombre lleva a la ficha. */
function EventWebLink({ event, onOpenCommunity }) {
  const { t } = useTranslation();
  if (!event.url || !communityIdentifier(event.source?.communities?.[0]) || !onOpenCommunity) return null;
  return (
    <a className="news-keydate-link news-event-web" href={event.url} target="_blank" rel="noopener noreferrer">
      {t("news.event.web")} <i className="fas fa-arrow-up-right-from-square" aria-hidden="true" />
    </a>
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

/** Logo + comunidad(es) + dominio del feed: la fuente, con el mismo peso que el nombre. */
function SourceLine({ event, logoOf, onOpenCommunity }) {
  const { t } = useTranslation();
  const { source } = event;
  return (
    <span className="news-event-source-text">
      <EventLogo event={event} logoOf={logoOf} onOpenCommunity={onOpenCommunity} size="xs" />
      <span>
        <span className="is-sr-only">{t("news.agenda.via")} </span>
        {/* La primera es a donde ya lleva el nombre: un segundo enlace a la misma ficha era un
            destino más sin nada que lo distinguiera. Las co-organizadoras sí enlazan. */}
        {source.communities.map((community, index) => (
          <span key={community.slug}>
            {index > 0 && ", "}
            {index === 0
              ? <span className="news-event-owner">{community.name}</span>
              : <CommunityLink community={community} onOpenCommunity={onOpenCommunity} />}
          </span>
        ))}
        {source.domain && <span className="news-event-domain"> · {source.domain}</span>}
      </span>
      <EventWebLink event={event} onOpenCommunity={onOpenCommunity} />
    </span>
  );
}

function AgendaRow({ event, locale, logoOf, onOpenCommunity }) {
  const { t } = useTranslation();
  const start = dayParts(event.startDate, locale);
  const end = dayParts(event.endDate, locale);
  const multiDay = end && end.long !== start?.long;
  const sameMonth = multiDay && end.monthKey === start?.monthKey;
  const time = eventTime(event.startDate);
  const where = formatEventWhere(event, { onlineLabel: t("news.agenda.online") });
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
        <p className="news-event-name"><EventName event={event} locale={locale} onOpenCommunity={onOpenCommunity} /></p>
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
        <div className="news-event-source">
          <SourceLine event={event} logoOf={logoOf} onOpenCommunity={onOpenCommunity} />
        </div>
      </div>
      {/* Lo habitual es apuntarse la fecha: añadir **este** evento, en su esquina. Suscribirse a
          la agenda entera vive en "Fuentes", una vez por comunidad. */}
      <AddEventToCalendar event={toOteEvent(event)} locale={locale} className="news-event-add" />
    </li>
  );
}

function KeyDateRow({ item, locale, logoOf, onOpenCommunity }) {
  const { t } = useTranslation();
  const { event } = item;
  const day = item.at ? dayParts(instantDay(item.at), locale) : dayParts(event.startDate, locale);
  const where = formatEventWhere(event, { onlineLabel: t("news.agenda.online") });
  const owner = event.source.communities[0];
  // La fecha del evento en su propia línea: mezclada con el lugar se perdía al final de un
  // texto que envuelve, y es lo segundo que se busca después del plazo.
  const detail = [item.type === "offer-closes" && item.name ? item.name : null, where].filter(Boolean).join(" · ");
  return (
    <li className="news-keydate">
      {day && (
        <time className={`news-keydate-date news-keydate-date--${item.type}`} dateTime={item.at ?? eventDay(event.startDate)}
          aria-label={item.at ? day.long : t("news.keyDates.eventOn", { dates: eventRange(event, locale) })}>
          <span className="news-event-day">{day.day}</span>
          <span className="news-event-month">{day.month}</span>
        </time>
      )}
      <EventLogo event={event} logoOf={logoOf} onOpenCommunity={onOpenCommunity} size="sm" />
      <div className="news-keydate-body">
        <p className="news-event-name"><EventName event={event} locale={locale} onOpenCommunity={onOpenCommunity} /></p>
        <p className="news-keydate-when">
          <i className="fas fa-calendar-day" aria-hidden="true" /> {t("news.keyDates.eventOn", { dates: eventRange(event, locale) })}
        </p>
        {detail && <p className="news-event-facts">{detail}</p>}
        {/* Lo que sale del directorio, junto y con su icono de salida. */}
        <p className="news-keydate-links">
          {item.url && (
            <a className="news-keydate-link" href={item.url} target="_blank" rel="noopener noreferrer">
              {t(`news.keyDates.action.${item.type}`)} <i className="fas fa-arrow-up-right-from-square" aria-hidden="true" />
            </a>
          )}
          {item.url !== event.url && <EventWebLink event={event} onOpenCommunity={onOpenCommunity} />}
          {/* La comunidad no se repite a la vista: la dicen el logo y casi siempre el propio
              nombre del evento ("DevBcn 2027" / DevBcn), y la ficha a la que lleva el nombre. */}
          {owner && <span className="is-sr-only">{t("news.agenda.via")} {owner.name}</span>}
        </p>
      </div>
      <AddEventToCalendar event={toOteEvent(event)} locale={locale} className="news-event-add" />
    </li>
  );
}

function KeyDateGroup({ group, items, locale, logoOf, onOpenCommunity }) {
  const { t } = useTranslation();
  const [showAll, setShowAll] = useState(false);
  if (items.length === 0) return null;
  const visible = showAll ? items : items.slice(0, KEY_DATES_PREVIEW);
  return (
    <div className={`news-keydate-group news-keydate-group--${group.type}`}>
      <h4 className="news-keydate-title">
        <i className={`fas ${group.icon}`} aria-hidden="true" /> {t(`news.keyDates.group.${group.type}`)}
        <span className="news-keydate-hint">{t(`news.keyDates.hint.${group.type}`)}</span>
      </h4>
      <ul className="news-keydates">
        {visible.map((item) => (
          <KeyDateRow key={`${item.type}-${item.event.id}-${item.at ?? ""}-${item.name ?? ""}`} item={item} locale={locale} logoOf={logoOf} onOpenCommunity={onOpenCommunity} />
        ))}
      </ul>
      {items.length > KEY_DATES_PREVIEW && (
        <button type="button" className="button is-small is-light news-more" aria-expanded={showAll} onClick={() => setShowAll((value) => !value)}>
          {showAll ? t("news.showLess") : t("news.keyDates.all", { count: items.length })}
        </button>
      )}
    </div>
  );
}

/**
 * Vista de Novedades (#605), en `?view=news`. Reúne lo que cambia: el directorio, las agendas
 * de las comunidades y los canales para enterarse. No es un calendario: los eventos se recogen
 * de los feeds que publican las propias comunidades, y lo primero que se ofrece de cada uno es
 * apuntarlo en tu calendario o seguir su fuente.
 *
 * Dos franjas: arriba la tira de lo último en el directorio; debajo, la columna ancha con las
 * fechas clave (`#fechas-clave`, el destino de los posts en redes) y la agenda, y al lado
 * fuentes, agendas en abierto y canales. Las columnas son bloques independientes y no filas de
 * un grid: así ninguna deja un hueco por la altura de la otra.
 */
export function NewsView({ onOpenCommunity, onBack, agendaKind = null, onAgendaKindChange }) {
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
  const scrolledToAnchor = useRef(false);

  useEffect(() => { fetchNews(); }, [fetchNews]);

  // "Ahora" fijo mientras la vista está abierta: si cambiara en cada render, la lista se
  // reordenaría sola mientras alguien la lee.
  const now = useMemo(() => new Date(), [status]); // eslint-disable-line react-hooks/exhaustive-deps

  // Logos, tipos y feeds salen del store: los JSON de novedades traen el id de la comunidad, y
  // duplicar ahí esos datos sería otro sitio que mantener.
  const byId = useMemo(() => new Map(communities.map((community) => [community.id, community])), [communities]);
  const logoOf = (id) => (Number.isInteger(id) ? byId.get(id)?.thumbnailUrl ?? null : null);
  const typeById = useMemo(() => new Map(communities.map((community) => [community.id, community.communityType])), [communities]);
  const feedsByCommunityId = useMemo(
    () => new Map(communities.map((community) => [community.id, [...new Set(getOteFeedUrls(community.urls))]])),
    [communities]
  );

  const activity = useMemo(() => summarizeActivity({ directory, agenda, now }), [directory, agenda, now]);
  const upcoming = useMemo(() => selectUpcomingAgenda(agenda, { now }), [agenda, now]);
  const byKind = useMemo(
    () => (agendaKind === AGENDA_KIND_BIG ? upcoming.filter((event) => isBigEvent(event, typeById)) : upcoming),
    [upcoming, agendaKind, typeById]
  );
  const visibleAgenda = useMemo(() => filterAgendaByRegion(byKind, regionId || null), [byKind, regionId]);
  const agendaRows = useMemo(() => collapseRecurringEvents(visibleAgenda), [visibleAgenda]);
  const months = useMemo(() => groupAgendaByMonth(agendaRows.slice(0, agendaLimit)), [agendaRows, agendaLimit]);
  const keyDates = useMemo(() => collectKeyDates(visibleAgenda, { now }), [visibleAgenda, now]);
  const sources = useMemo(() => groupSourcesByCommunity(visibleAgenda, { feedsByCommunityId }), [visibleAgenda, feedsByCommunityId]);
  const changes = useMemo(() => selectRecentChanges(directory, { limit: Infinity }), [directory]);
  const publishers = useMemo(() => resolveAgendaPublishers(communities, { locale }), [communities, locale]);

  const regions = useMemo(() => SPAIN_REGIONS
    .map((region) => ({
      id: region.id,
      label: regionLabel(region.id, locale),
      count: byKind.filter((event) => event.regionIds?.includes(region.id)).length,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, locale)), [byKind, locale]);

  const isLoading = status !== "ready";
  const hasAgenda = !isLoading && !agendaFailed;
  const keyDateCount = keyDates.dated.length + keyDates.undated.length;
  const sourcesRef = useRef(null);

  /*
    `#fechas-clave` es el enlace de los posts en redes. El navegador no salta solo: la sección
    no existe hasta que llegan los datos. Se salta una vez, cuando ya está pintada.
  */
  useEffect(() => {
    if (scrolledToAnchor.current || isLoading) return;
    if (window.location.hash !== `#${KEY_DATES_ANCHOR}`) return;
    scrolledToAnchor.current = true;
    requestAnimationFrame(() => document.getElementById(KEY_DATES_ANCHOR)?.scrollIntoView({ block: "start" }));
  }, [isLoading]);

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

  const visibleChanges = showAllChanges ? changes : changes.slice(0, STRIP_SIZE);
  const visibleSources = showAllSources ? sources : sources.slice(0, SOURCES_PREVIEW);
  const visiblePublishers = showAllPublishers ? publishers : publishers.slice(0, PUBLISHERS_PREVIEW);

  const filters = hasAgenda && upcoming.length > 0 && (
    <div className="news-agenda-filters">
      <div className="news-kind" role="group" aria-label={t("news.agenda.kindLabel")}>
        {[null, AGENDA_KIND_BIG].map((kind) => (
          <button key={kind ?? "all"} type="button" aria-pressed={agendaKind === kind}
            className={`news-kind-option${agendaKind === kind ? " is-active" : ""}`}
            onClick={() => { onAgendaKindChange?.(kind); setAgendaLimit(AGENDA_STEP); }}>
            {t(kind ? "news.agenda.kindBig" : "news.agenda.kindAll")}
          </button>
        ))}
      </div>
      <div className="news-agenda-filter">
        <label htmlFor={regionSelectId} className="is-sr-only">{t("news.agenda.where")}</label>
        <i className="fas fa-location-dot" aria-hidden="true" />
        <select id={regionSelectId} value={regionId} onChange={(event) => { setRegionId(event.target.value); setAgendaLimit(AGENDA_STEP); }}>
          <option value="">{t("news.agenda.everywhere", { count: byKind.length })}</option>
          {regions.map((region) => (
            <option key={region.id} value={region.id} disabled={region.count === 0}>{region.label} ({region.count})</option>
          ))}
        </select>
      </div>
    </div>
  );

  const jumpLinks = [
    { href: `#${KEY_DATES_ANCHOR}`, icon: "fa-hourglass-half", label: t("news.jump.keyDates"), count: keyDateCount },
    { href: "#news-agenda", icon: "fa-calendar-days", label: t("news.jump.agenda"), count: agendaRows.length },
    {
      href: "#news-sources", icon: "fa-calendar-plus", label: t("news.jump.sources"), count: sources.length,
      // En móvil "Fuentes" va plegado: saltar a un bloque cerrado no enseña nada.
      onClick: () => { if (sourcesRef.current) sourcesRef.current.open = true; },
    },
    { href: "#news-channels", icon: "fa-rss", label: t("news.jump.channels"), count: 0 },
  ];

  return (
    <section className="news-view" aria-labelledby="news-view-title">
      <header className="news-header">
        <div className="news-header-main">
          {/* La salida, a la vista y sin gastar una fila: el buscador no está en esta vista y el
              logo de la cabecera no dice que lleve al listado. */}
          {onBack && (
            <nav className="news-crumbs" aria-label={t("news.crumbsLabel")}>
              <button type="button" className="news-crumb-back" onClick={onBack}>
                <i className="fas fa-arrow-left" aria-hidden="true" /> {t("news.crumbDirectory")}
              </button>
              <span className="news-crumb-sep" aria-hidden="true">/</span>
              <span aria-current="page">{t("news.title")}</span>
            </nav>
          )}
          <div className="news-title-row">
            <h2 id="news-view-title" className="news-title">{t("news.title")}</h2>
            {!isLoading && (
              <ActivityLine activity={activity} now={now} className="news-activity"
                links={{ newCommunities: "#news-changes-title", events: "#news-agenda-title" }} />
            )}
          </div>
          <p className="news-lead">{t("news.lead")}</p>
        </div>
        {/* Qué hay en la página antes de bajar, y un sitio visible para el enlace de las
            infografías (#fechas-clave). */}
        <nav className="news-jump" aria-label={t("news.jump.label")}>
          {jumpLinks.map((link) => (
            <a key={link.href} className="news-jump-link" href={link.href} onClick={link.onClick}>
              <i className={`fas ${link.icon}`} aria-hidden="true" /> {link.label}
              {link.count > 0 && <span className="news-count">{link.count}</span>}
            </a>
          ))}
        </nav>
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
        <div className="news-main">
          <section id={KEY_DATES_ANCHOR} className="news-section news-keydates-section" aria-labelledby="news-keydates-title">
            <div className="news-section-head">
              <h3 id="news-keydates-title" className="news-section-title">
                {t("news.keyDates.title")} {keyDateCount > 0 && <span className="news-count">{keyDateCount}</span>}
              </h3>
              {filters}
            </div>
            <p className="news-section-lead">{t("news.keyDates.lead")}</p>
            {isLoading && <p className="news-muted">{t("news.loading")}</p>}
            {!isLoading && agendaFailed && <p className="news-muted">{t("news.agenda.unavailable")}</p>}
            {hasAgenda && keyDateCount === 0 && <p className="news-muted">{t("news.keyDates.empty")}</p>}
            {hasAgenda && keyDateCount > 0 && (
              <div className="news-keydate-groups">
                {KEY_DATE_GROUPS.map((group) => (
                  <KeyDateGroup key={group.type} group={group} locale={locale} logoOf={logoOf} onOpenCommunity={onOpenCommunity}
                    items={group.type === "cfp-open" ? keyDates.undated : keyDates.dated.filter((item) => item.type === group.type)} />
                ))}
              </div>
            )}
          </section>

          <section id="news-agenda" className="news-section news-agenda" aria-labelledby="news-agenda-title">
            <div className="news-section-head">
              <h3 id="news-agenda-title" className="news-section-title">{t("news.agenda.title")}</h3>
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
        </div>

        <aside className="news-aside">
          {hasAgenda && sources.length > 0 && (
            // Plegado en móvil: ahí va después de toda la agenda, y abierto empujaba los canales.
            <details id="news-sources" ref={sourcesRef} className="news-section news-sources" open={isDesktop} key={isDesktop ? "desktop" : "mobile"}>
              <summary className="news-section-title">
                {t("news.sources.title")} <span className="news-count">{sources.length}</span>
              </summary>
              <p className="news-section-lead">{t("news.sources.lead")}</p>
              <ul className="news-source-list">
                {visibleSources.map(({ community, count, recommended, others }) => (
                  <li key={community.slug ?? community.id} className="news-source">
                    <CommunityLogo name={community.name} src={logoOf(community.id)} decorative
                      className="news-logo news-logo--sm" placeholderClassName="news-logo news-logo--sm news-logo--initials" loading="lazy" />
                    <span className="news-source-text">
                      <CommunityLink community={community} onOpenCommunity={onOpenCommunity} />
                      <span className="news-source-meta">
                        {t("news.sources.events", { count })} · {recommended.domain}
                        {others.length > 0 && ` · ${t("news.sources.alsoOn", { domains: others.map((feed) => feed.domain).join(", ") })}`}
                      </span>
                    </span>
                    <FollowAgendaMenu feedUrl={recommended.feedUrl} communityName={community.name} locale={locale}
                      className="news-source-follow" label={t("news.sources.subscribe")}
                      extra={others.length > 0 ? (
                        <p className="news-source-note">
                          {t("news.sources.duplicates", { domain: recommended.domain, others: others.map((feed) => feed.domain).join(", ") })}
                        </p>
                      ) : null} />
                  </li>
                ))}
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

          <section id="news-channels" className="news-section news-channels" aria-labelledby="news-channels-title">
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
