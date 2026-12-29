/**
 * Agenda agregada (#350): próximos eventos y CFP abiertos de las comunidades que publican
 * feed OTE, para los feeds `feeds/<locale>/agenda/…` y `feeds/<locale>/cfp/…`.
 *
 * El directorio **no guarda eventos** (#57, #349): los lee del feed de cada comunidad en el
 * build, igual que la ficha los lee al abrirse. Lo que se publica es una foto del día; por eso
 * `deploy.yml` reconstruye a diario aunque nadie haga push: un evento caduca solo.
 *
 * Todo es puro. Qué evento está por venir, qué CFP sigue abierto y cuándo un evento
 * "cancelled" se descarta lo deciden las mismas funciones que la ficha (`oteEvents.js`), para
 * que la agenda y la ficha no se contradigan.
 */

import { parseOteDate, resolveCfpState } from '../../src/components/CommunityModal/oteEvents.js';
import { inferProvinceIdFromText } from '../../src/lib/provinceNormalization.js';

function text(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** Día local del evento (`2026-04-13`), sin pasar por zonas horarias. */
export function eventDay(value) {
  const match = typeof value === 'string' ? value.match(/^(\d{4}-\d{2}-\d{2})/) : null;
  return match ? match[1] : null;
}

/**
 * Sigue en la agenda si aún no ha terminado: un congreso de tres días que empezó ayer es
 * justo el que alguien quiere ver hoy. Se compara por **día local del evento**, la precisión
 * que declaran los feeds; `today` llega como `YYYY-MM-DD` en la zona del directorio.
 */
export function isUpcomingEvent(event, today) {
  if (!event || event.status === 'cancelled' || !text(event.name)) return false;
  const last = eventDay(event.endDate) ?? eventDay(event.startDate);
  return Boolean(last) && last >= today;
}

/** Claves con las que el mismo evento aparece en dos feeds (eventos.wiki y el de la conferencia). */
export function eventKeys(event) {
  const keys = [];
  if (text(event?.id)) keys.push(`id:${event.id.trim()}`);
  for (const same of Array.isArray(event?.sameAs) ? event.sameAs : []) if (text(same)) keys.push(`id:${same.trim()}`);
  const url = text(event?.url);
  const day = eventDay(event?.startDate);
  if (url && day) keys.push(`url:${url.replace(/\/+$/, '')}@${day}`);
  return keys;
}

/**
 * Provincias del evento: las de su dirección si es presencial, y si no la declara (online,
 * o un feed sin dirección), las sedes de la comunidad que lo publica. Un evento online de un
 * meetup de Sevilla le interesa a quien sigue Sevilla.
 */
export function eventProvinceIds(event, communityProvinceIds = []) {
  const address = event?.location?.address ?? {};
  const candidates = [address.locality, address.region, event?.location?.venue].map(text).filter(Boolean);
  const fromEvent = [];
  for (const candidate of candidates) {
    const id = inferProvinceIdFromText(candidate);
    if (id && !fromEvent.includes(id)) fromEvent.push(id);
    if (fromEvent.length > 0) break;
  }
  if (fromEvent.length > 0) return fromEvent;
  if (event?.attendanceMode === 'in-person' && candidates.length > 0) return []; // presencial fuera de España
  return [...communityProvinceIds];
}

/**
 * Próximos eventos de todos los feeds, sin repetir, del más cercano al más lejano.
 *
 * `sources`: `[{ community, provinceIds, feedUrl, feed }]`, un elemento por feed que cargó.
 * Un evento que publican dos feeds (la agenda de la organización y la de la edición) sale una
 * vez, con todas las comunidades que lo anuncian.
 */
/** Palabras comparables de un nombre: sin acentos, mayúsculas ni signos. */
export function eventNameTokens(name) {
  return String(name ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/**
 * Mismo evento publicado por dos feeds que no se enlazan entre sí: eventos.wiki y el de la
 * conferencia traen ids, URLs y hasta nombres distintos ("GenAI Summit EU 2027" y "GenAI
 * Summit 2027"). Lo que coincide es el día de inicio y que **todas las palabras** de un
 * nombre estén en el otro. Hacen falta al menos dos palabras con letras, para que "Meetup
 * 2027" no se coma a cualquier "Meetup de X 2027" del mismo día.
 */
export function isSameEventByName(a, b) {
  if (!a?.startDay || a.startDay !== b?.startDay) return false;
  const left = eventNameTokens(a.event?.name);
  const right = eventNameTokens(b.event?.name);
  const [small, large] = left.length <= right.length ? [left, new Set(right)] : [right, new Set(left)];
  if (small.filter((token) => /[a-z]/.test(token)).length < 2) return false;
  return small.every((token) => large.has(token));
}

export function collectAgendaEvents(sources = [], { today, now = new Date() } = {}) {
  const byKey = new Map();
  const items = [];

  for (const { community, provinceIds = [], feedUrl, feed } of sources) {
    for (const event of Array.isArray(feed?.events) ? feed.events : []) {
      if (!isUpcomingEvent(event, today)) continue;
      const keys = eventKeys(event);
      const candidate = {
        event,
        feedUrl,
        feedUpdatedAt: text(feed?.updatedAt),
        communities: [community],
        startDay: eventDay(event.startDate),
        provinceIds: eventProvinceIds(event, provinceIds),
        cfp: resolveCfpState({ ...event, startsAt: parseOteDate(event.startDate) }, { now }),
      };
      const existing =
        keys.map((key) => byKey.get(key)).find(Boolean) ?? items.find((item) => isSameEventByName(item, candidate));
      if (existing) {
        if (!existing.communities.some((entry) => entry.id === community.id)) existing.communities.push(community);
        // Se queda la versión que trae la convocatoria: es la que tiene algo que hacer.
        if (!existing.cfp && candidate.cfp) {
          Object.assign(existing, { event, feedUrl, feedUpdatedAt: candidate.feedUpdatedAt, cfp: candidate.cfp });
        }
        for (const key of keys) byKey.set(key, existing);
        continue;
      }
      for (const key of keys) byKey.set(key, candidate);
      items.push(candidate);
    }
  }

  return items.sort((a, b) => (a.startDay === b.startDay ? 0 : a.startDay < b.startDay ? -1 : 1));
}

/** Identificador estable de la entrada: el `id` del evento si lo trae (OTE lo pide). */
export function agendaEntryId(item) {
  const id = text(item.event?.id);
  if (id) return id;
  return `tag:directory.communitybuilders.dev,2026:event/${encodeURIComponent(item.feedUrl)}/${item.startDay}/${encodeURIComponent(item.event.name)}`;
}

/**
 * Fechas de la entrada para el lector: `published` es **cuándo apareció en la agenda** y
 * `updated` cuándo cambió el evento.
 *
 * Ninguna puede salir del feed sin más: eventos.wiki no pone fecha a sus eventos y regenera
 * el `updatedAt` del documento cada día, así que el lector vería todos sus eventos "nuevos"
 * en cada build. La fecha de aparición se conserva leyéndola de la agenda **ya publicada**
 * (`previous`: `Map(id → published)`), que hace de memoria sin guardar estado en el repo; lo
 * que no estaba es nuevo de verdad y se fecha con el build.
 */
export function resolveAgendaDates(id, item, { previous = new Map(), now = new Date() } = {}) {
  const published = previous.get(id) ?? now.toISOString();
  const own = text(item.event?.updatedAt) ? new Date(item.event.updatedAt) : null;
  const ownIso = own && !Number.isNaN(own.getTime()) ? own.toISOString() : null;
  return { published, updated: ownIso && ownIso > published ? ownIso : published };
}

/** `Map(id → published)` de un feed Atom ya publicado. */
export function parsePublishedDates(xml = '') {
  const dates = new Map();
  for (const match of String(xml).matchAll(/<entry>[\s\S]*?<id>([^<]+)<\/id>[\s\S]*?<published>([^<]+)<\/published>[\s\S]*?<\/entry>/g)) {
    const id = match[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
    dates.set(id, match[2]);
  }
  return dates;
}

/**
 * "13 abr 2026" o "13–15 abr 2026", con la hora si el feed la da. Se formatea a partir de
 * los componentes del texto en UTC: las horas OTE son locales al evento, y pasarlas por la
 * zona del servidor del build las movería.
 */
export function formatEventWhen(event, locale) {
  const start = eventDay(event?.startDate);
  if (!start) return '';
  const end = eventDay(event?.endDate);
  const toDate = (day) => new Date(`${day}T00:00:00Z`);
  const format = (day) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(toDate(day));
  let when = format(start);
  if (end && end !== start) {
    when = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).formatRange(toDate(start), toDate(end));
  }
  const time = typeof event.startDate === 'string' ? event.startDate.match(/T(\d{2}:\d{2})/) : null;
  return time ? `${when}, ${time[1]}` : when;
}

/** Dónde: sede, si no la localidad, si no "online". */
export function formatEventWhere(event, { onlineLabel = 'Online' } = {}) {
  const address = event?.location?.address ?? {};
  const place = text(event?.location?.venue) ?? text(address.locality) ?? text(address.region);
  if (place) return place;
  return event?.attendanceMode === 'online' ? onlineLabel : '';
}
