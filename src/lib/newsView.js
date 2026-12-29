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
 * Vista del directorio según la URL: `?view=map`, `?view=news`, `?view=stats` o la lista. La vista de
 * Novedades tiene que ser enlazable y compartible, igual que el mapa.
 */
export function parseDirectoryView(search = "") {
  const view = new URLSearchParams(search).get("view");
  return view === "map" || view === NEWS_VIEW || view === "stats" ? view : "list";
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

/**
 * El evento de `agenda.json` con la forma OTE que esperan las funciones de calendario de la
 * ficha (`eventCalendar.js`). En `agenda.json`, `cfp` es el estado ya resuelto por el build
 * (abierto, abre, sin fecha); el CFP tal cual lo publica el feed viaja en `cfpDetails`.
 */
export function toOteEvent(event) {
  if (!event) return null;
  const rest = { ...event };
  delete rest.cfpDetails;
  delete rest.source;
  delete rest.occurrences;
  return { ...rest, cfp: event.cfpDetails ?? null };
}

/** Tipos de comunidad cuyos eventos son "grandes eventos": lo que enseñan las infografías. */
export const BIG_EVENT_TYPES = ["conference", "hackathon"];
export const AGENDA_KIND_PARAM = "tipo";
export const AGENDA_KIND_BIG = "grandes";
export const KEY_DATES_ANCHOR = "fechas-clave";

/** `?tipo=grandes` → `"grandes"`; cualquier otra cosa, la agenda entera. */
export function parseAgendaKind(search = "") {
  return new URLSearchParams(search).get(AGENDA_KIND_PARAM) === AGENDA_KIND_BIG ? AGENDA_KIND_BIG : null;
}

/**
 * ¿Lo anuncia una comunidad de tipo conferencia o hackathon? Se mira el tipo de la comunidad
 * del directorio, no el del evento: OTE no clasifica así los eventos, y el tipo de comunidad
 * ya lo ha revisado alguien. Con varias comunidades basta una.
 */
export function isBigEvent(event, typeById = new Map()) {
  return (event?.source?.communities ?? []).some((community) => BIG_EVENT_TYPES.includes(typeById.get(community.id)));
}

function futureTime(value, nowTime) {
  const time = toTime(value);
  return time !== null && time >= nowTime ? time : null;
}

/**
 * Fechas clave de la agenda (#605): lo que hay que mirar **por su propia fecha**, no por la del
 * evento. El cierre del CFP de RootedCON es el 28 de diciembre aunque el evento sea en marzo; en
 * una lista ordenada por evento quedaba enterrado tres meses más abajo.
 *
 * - `cfp-closes`: cierre del CFP, si aún no ha pasado.
 * - `cfp-opens`: apertura, si aún no ha llegado (un CFP con las dos fechas da dos hitos).
 * - `cfp-open`: CFP abierto sin fecha de cierre; va aparte porque no tiene fecha que ordenar.
 * - `offer-closes`: fin de una tarifa de entrada (early bird…), si el feed la publica.
 *
 * Devuelve `{ dated, undated }`: los fechados, del más cercano al más lejano.
 */
export function collectKeyDates(events = [], { now = new Date() } = {}) {
  const nowTime = now.getTime();
  const dated = [];
  const undated = [];
  for (const event of events) {
    const cfp = event?.cfpDetails;
    const closes = cfp ? futureTime(cfp.closesAt, nowTime) : null;
    const opens = cfp ? futureTime(cfp.opensAt, nowTime) : null;
    if (opens !== null) dated.push({ type: "cfp-opens", at: new Date(opens).toISOString(), url: cfp.url, event });
    if (closes !== null) dated.push({ type: "cfp-closes", at: new Date(closes).toISOString(), url: cfp.url, event });
    // Sin fecha de cierre: sólo si el build lo dio por abierto (`resolveCfpState`).
    if (cfp && !cfp.closesAt && opens === null && event.cfp?.state === "undated") {
      undated.push({ type: "cfp-open", at: null, url: cfp.url, event });
    }
    for (const offer of Array.isArray(event?.offers) ? event.offers : []) {
      const offerCloses = futureTime(offer.closesAt, nowTime);
      if (offerCloses !== null) dated.push({ type: "offer-closes", at: new Date(offerCloses).toISOString(), url: offer.url ?? event.url, name: offer.name, event });
    }
  }
  dated.sort((a, b) => toTime(a.at) - toTime(b.at));
  return { dated, undated };
}

/**
 * Fuentes por **comunidad**, no por feed. Una comunidad con dos feeds (BilboStack en su web y
 * en eventos.wiki) salía dos veces, y quien se suscribía a los dos recibía el mismo evento dos
 * veces en su calendario.
 *
 * `feedsByCommunityId`: todos los feeds OTE de cada comunidad (de su ficha). Hacen falta
 * porque el build junta el mismo evento publicado en dos feeds y se queda con uno: el otro feed
 * puede no aportar ningún evento a la agenda y aun así existir.
 *
 * `recommended` es el feed que trae más eventos: el que se ofrece para seguir. Los demás van
 * como `others`, con el aviso de que suscribirse a varios duplica.
 */
export function groupSourcesByCommunity(events = [], { feedsByCommunityId = new Map() } = {}) {
  const groups = new Map();
  for (const event of events) {
    const owner = event?.source?.communities?.[0];
    const feedUrl = event?.source?.feedUrl;
    if (!owner || !feedUrl) continue;
    const key = owner.slug ?? String(owner.id);
    const group = groups.get(key) ?? { community: owner, count: 0, feeds: new Map() };
    group.count += 1;
    const feed = group.feeds.get(feedUrl) ?? { feedUrl, domain: event.source.domain ?? null, count: 0 };
    feed.count += 1;
    group.feeds.set(feedUrl, feed);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map((group) => {
      for (const feedUrl of feedsByCommunityId.get(group.community.id) ?? []) {
        if (!group.feeds.has(feedUrl)) group.feeds.set(feedUrl, { feedUrl, domain: hostOf(feedUrl), count: 0 });
      }
      const feeds = [...group.feeds.values()].sort((a, b) => b.count - a.count);
      return { community: group.community, count: group.count, recommended: feeds[0], others: feeds.slice(1) };
    })
    .sort((a, b) => b.count - a.count || String(a.community.name).localeCompare(String(b.community.name)));
}

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}
