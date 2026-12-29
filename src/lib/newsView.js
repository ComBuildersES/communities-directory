/**
 * Vista de Novedades (#605): lo que cambia en el directorio, las agendas de las comunidades y
 * los canales para enterarse. Todo puro; los datos llegan de `feeds/events.json` y
 * `feeds/agenda.json`, generados en el build (`scripts/generate-feeds.js`).
 *
 * Se llama "Novedades" y no "Eventos" a propósito: el directorio no da de alta eventos, da de
 * alta comunidades. La agenda es una agregación de los feeds que publican ellas, y la fuente
 * tiene que pesar al menos lo mismo que nuestra vista de conjunto.
 */

import { isUpcomingEvent } from "../components/CommunityModal/oteEvents.js";
import { getOteFeedUrls } from "./communityUrls.js";

export const NEWS_VIEW = "news";
/** Zona en la que se decide qué día es "hoy" y qué es "esta semana". */
export const DIRECTORY_TIME_ZONE = "Europe/Madrid";
export const WEEK_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** `YYYY-MM-DD` de una fecha en la zona del directorio. */
export function dayInDirectoryZone(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: DIRECTORY_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function toTime(value) {
  const time = value ? new Date(value).getTime() : NaN;
  return Number.isNaN(time) ? null : time;
}

/**
 * Lo que sigue por venir de `agenda.json`. Se vuelve a filtrar en el navegador porque el
 * fichero es una foto del último build (hasta un día atrás): un evento de ayer no puede salir
 * como próximo. La decisión es la misma que la del build y la de la ficha (`isUpcomingEvent`).
 *
 * Un CFP con plazo vencido desde el build se quita del evento, por lo mismo que la ficha oculta
 * los cerrados: un "envía tu propuesta" que lleva a un plazo vencido hace perder el tiempo.
 */
export function selectUpcomingAgenda(agenda, { now = new Date() } = {}) {
  const events = Array.isArray(agenda?.events) ? agenda.events : [];
  const today = dayInDirectoryZone(now);
  return events
    .filter((event) => isUpcomingEvent(event, today))
    .map((event) => {
      const at = toTime(event.cfp?.at);
      const expired = event.cfp?.state === "open" && at !== null && at < now.getTime();
      return expired ? { ...event, cfp: null } : event;
    });
}

/** Eventos de la agenda en una comunidad autónoma, o todos sin zona. */
export function filterAgendaByRegion(events = [], regionId = null) {
  if (!regionId) return events;
  return events.filter((event) => Array.isArray(event.regionIds) && event.regionIds.includes(regionId));
}

/**
 * La línea de actividad: "Actualizado hace 3 h · 2 comunidades nuevas y 5 eventos esta
 * semana". Es lo que hace notar que el directorio se mueve.
 *
 * - `updatedAt`: lo más reciente entre el último hecho del directorio y la última lectura de
 *   las agendas (el build diario). Las dos cosas son "actualizado"; la segunda es la que pasa
 *   todos los días.
 * - `newCommunities`: altas de los últimos 7 días.
 * - `eventsThisWeek`: eventos que **empiezan** en los próximos 7 días (o ya en curso). "Esta
 *   semana" se lee como "lo que pasa", no "lo que se ha anunciado": la fecha de aparición en
 *   la agenda depende de cuándo se leyó el feed, no de nada que haya hecho la comunidad.
 */
export function summarizeActivity({ directory = null, agenda = null, now = new Date() } = {}) {
  const nowTime = now.getTime();
  const weekAgo = nowTime - WEEK_DAYS * DAY_MS;
  const changes = Array.isArray(directory?.events) ? directory.events : [];

  const candidates = [toTime(directory?.updated), toTime(agenda?.generatedAt)].filter((time) => time !== null);
  const updatedAt = candidates.length > 0 ? new Date(Math.max(...candidates)) : null;

  const newCommunities = changes.filter((change) => {
    const time = toTime(change.date);
    return change.type === "added" && time !== null && time >= weekAgo && time <= nowTime;
  }).length;

  // `selectUpcomingAgenda` ya quita lo terminado; queda lo que empieza antes de una semana.
  const weekEnd = dayInDirectoryZone(new Date(nowTime + WEEK_DAYS * DAY_MS));
  const eventsThisWeek = selectUpcomingAgenda(agenda, { now }).filter((event) => {
    const start = typeof event.startDate === "string" ? event.startDate.slice(0, 10) : null;
    return Boolean(start) && start <= weekEnd;
  }).length;

  return { updatedAt, newCommunities, eventsThisWeek };
}

/** "hace 3 h", "hace 2 días"… en el idioma de lectura. `null` si no hay fecha. */
export function formatRelativeTime(date, { now = new Date(), locale = "es" } = {}) {
  const time = date instanceof Date ? date.getTime() : toTime(date);
  if (time === null) return null;
  const seconds = Math.round((time - now.getTime()) / 1000);
  const format = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "short" });
  const steps = [
    ["minute", 60],
    ["hour", 3600],
    ["day", 86400],
    ["week", 604800],
    ["month", 2592000],
    ["year", 31536000],
  ];
  const absolute = Math.abs(seconds);
  if (absolute < 60) return format.format(0, "minute");
  let unit = steps[0];
  for (const step of steps) if (absolute >= step[1]) unit = step;
  return format.format(Math.round(seconds / unit[1]), unit[0]);
}

/**
 * Fuentes de la agenda: un feed OTE por fila, con la comunidad que lo publica y cuántos
 * eventos trae. Es la lista de "seguir directamente", que va antes que la agregada.
 */
export function groupAgendaSources(events = []) {
  const sources = new Map();
  for (const event of events) {
    const feedUrl = event?.source?.feedUrl;
    if (!feedUrl) continue;
    const source = sources.get(feedUrl) ?? { feedUrl, domain: event.source.domain ?? null, communities: [], count: 0 };
    source.count += 1;
    for (const community of event.source.communities ?? []) {
      if (!source.communities.some((entry) => entry.slug === community.slug)) source.communities.push(community);
    }
    sources.set(feedUrl, source);
  }
  return [...sources.values()].sort((a, b) => b.count - a.count || String(a.communities[0]?.name ?? "").localeCompare(String(b.communities[0]?.name ?? "")));
}

/**
 * Quién publica su agenda: las comunidades vivas con algún feed OTE. Las fusionadas no: su
 * agenda, si la hay, es la de la comunidad en la que continúan. Las inactivas sí cuentan: una
 * asociación parada puede seguir publicando su conferencia anual.
 */
export function resolveAgendaPublishers(communities = [], { locale = "es" } = {}) {
  return (Array.isArray(communities) ? communities : [])
    .filter((community) => community?.status !== "merged" && getOteFeedUrls(community?.urls).length > 0)
    .map((community) => ({ id: community.id, name: String(community.name ?? "").replace(/\s+/g, " ").trim(), feeds: [...new Set(getOteFeedUrls(community.urls))] }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));
}

/**
 * Lo último en el directorio, del más reciente al más antiguo. `events.json` ya viene
 * ordenado, pero no se da por hecho: es un fichero que leen terceros y puede cambiar.
 */
export function selectRecentChanges(directory, { limit = 10 } = {}) {
  const changes = Array.isArray(directory?.events) ? [...directory.events] : [];
  changes.sort((a, b) => (toTime(b.date) ?? 0) - (toTime(a.date) ?? 0));
  return changes.slice(0, limit);
}

/** ¿Se puede abrir la ficha? Las bajas ya no tienen ficha a la que llevar. */
export function isChangeLinkable(change) {
  return change?.type !== "deleted" && Boolean(change?.community?.slug || Number.isInteger(change?.community?.id));
}

/**
 * Vista del directorio según la URL: `?view=map`, `?view=news` o la lista. La vista de
 * Novedades tiene que ser enlazable y compartible, igual que el mapa.
 */
export function parseDirectoryView(search = "") {
  const view = new URLSearchParams(search).get("view");
  return view === "map" || view === NEWS_VIEW ? view : "list";
}

function normalizedEventName(event) {
  return String(event?.name ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * Eventos recurrentes en una sola fila: mismo nombre **exacto** y misma fuente. El encuentro
 * mensual de una comunidad ocupaba seis filas para decir lo mismo seis veces.
 *
 * Exacto a propósito: "BilboStack 2027" y "Bilbostack 2027 — La Previa" son dos eventos, y
 * juntarlos escondería uno. La fila conserva el primero (es el que se pinta) y lleva todas
 * las fechas en `occurrences`, en orden. Un CFP de una sesión posterior no se pierde: la fila
 * toma el primero que haya.
 */
export function collapseRecurringEvents(events = []) {
  const groups = new Map();
  const rows = [];
  for (const event of events) {
    const key = `${event?.source?.feedUrl ?? ""}\u0000${normalizedEventName(event)}`;
    const existing = groups.get(key);
    if (existing) {
      existing.occurrences.push(event);
      if (!existing.cfp && event.cfp) existing.cfp = event.cfp;
      continue;
    }
    const row = { ...event, occurrences: [event] };
    groups.set(key, row);
    rows.push(row);
  }
  return rows;
}

/**
 * Filas de la agenda por mes de su primera fecha: `[{ key: "2027-01", events }]`, en orden.
 * Los encabezados por mes son lo que permite escanear una agenda larga.
 */
export function groupAgendaByMonth(events = []) {
  const months = [];
  for (const event of events) {
    const key = typeof event?.startDate === "string" ? event.startDate.slice(0, 7) : "";
    const last = months[months.length - 1];
    if (last && last.key === key) last.events.push(event);
    else months.push({ key, events: [event] });
  }
  return months;
}
