/**
 * Lectura de un feed de eventos en formato Open Tech Events (OTE, https://opentechevents.org).
 *
 * El directorio no guarda eventos: los pide al feed que publica la propia comunidad
 * (issues #57 y #349). Así la agenda la mantiene quien organiza, no este repo.
 */

/** Las fechas OTE son locales al evento (`2026-11-06T15:30`, sin zona). */
export function parseOteDate(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Día local del evento (`2026-04-13`), sin pasar por zonas horarias. */
export function eventDay(value) {
  const match = typeof value === "string" ? value.match(/^(\d{4}-\d{2}-\d{2})/) : null;
  return match ? match[1] : null;
}

/**
 * Sigue en la agenda si aún no ha terminado: un congreso de tres días que empezó ayer es
 * justo el que alguien quiere ver hoy. Se compara por **día local del evento**, la precisión
 * que declaran los feeds; `today` llega como `YYYY-MM-DD` en la zona del directorio.
 *
 * La usan la agenda del build (`scripts/lib/ote-agenda.js`) y la vista de Novedades, que
 * vuelve a filtrar porque `agenda.json` es una foto de hasta un día atrás.
 */
export function isUpcomingEvent(event, today) {
  if (!event || event.status === "cancelled") return false;
  if (typeof event.name !== "string" || !event.name.trim()) return false;
  const last = eventDay(event.endDate) ?? eventDay(event.startDate);
  return Boolean(last) && last >= today;
}

/**
 * Atribución pedida en el issue #402: el dominio que sirve los datos. Un feed OTE puede
 * estar alojado en cualquier sitio (eventos.wiki, GitHub Pages, la web de la comunidad),
 * así que se deriva del propio feed en vez de asumir eventos.wiki.
 */
export function getFeedAttribution(feed, feedUrl) {
  const sourceUrl = typeof feed?.url === "string" && feed.url.trim() ? feed.url : feedUrl;

  try {
    const { hostname, protocol, origin } = new URL(sourceUrl);
    return {
      label: hostname.replace(/^www\./, ""),
      url: protocol === "http:" || protocol === "https:" ? (feed?.url?.trim() || origin) : null,
    };
  } catch {
    return { label: null, url: null };
  }
}

/**
 * Un `status` que dice que la fecha mostrada no es firme (spec OTE 0.6).
 *
 * Solo se marcan los estados que afectan a la fecha: `tentative` (anunciado sin confirmar)
 * y `postponed` (aplazado sin fecha nueva). `rescheduled` no se marca porque la fecha que
 * trae el feed ya es la nueva, y `moved-online` habla del formato, no del día.
 *
 * `cancelled` no llega hasta aquí: lo descartan los selectores.
 */
export function resolveEventDateNoteKey(event) {
  const status = typeof event?.status === "string" ? event.status.trim().toLowerCase() : null;
  return status === "tentative" || status === "postponed" ? status : null;
}

/**
 * El call for papers de un evento, solo si merece la pena enseñarlo (spec OTE 0.6).
 *
 * Un CFP cerrado **no se muestra**: un enlace que dice "envía tu propuesta" y lleva a un
 * plazo vencido hace perder el tiempo a quien lo sigue. Hoy son 7 de los 16 que publica
 * el feed de confs.rauljimenez.info.
 *
 * `closesAt` es *recomendado*, no obligatorio, así que un CFP sin fecha de cierre se
 * enseña sin plazo — pero solo si el evento está por venir: el carrusel cae a ediciones
 * pasadas cuando no queda ninguna futura, y ahí el CFP está muerto siempre.
 *
 * Las fechas OTE son instantes con offset; el plazo se pinta solo como día, que es la
 * precisión que declaran los feeds (`confwatch:closesAtPrecision: "date"`).
 */
/**
 * Lo que el CFP dice que cubre a quien seleccione. Es lo que una ponente mira antes de
 * enviar propuesta: quién puede permitirse ir a hablar depende de esto.
 *
 * Se devuelve **un campo por dato declarado**, sin combinarlos: en OTE la ausencia
 * significa "no se sabe", no "no lo cubren", así que un `coversTravel: false` con el
 * alojamiento sin declarar no autoriza a decir que no cubren nada.
 */
export function resolveCfpCoverage(cfp) {
  return ["Travel", "Accommodation"]
    .map((field) => ({ key: field.toLowerCase(), covered: cfp?.[`covers${field}`] }))
    .filter(({ covered }) => typeof covered === "boolean");
}

export function resolveCfpState(event, { now = new Date() } = {}) {
  const url = typeof event?.cfp?.url === "string" && event.cfp.url.trim() ? event.cfp.url.trim() : null;
  if (!url) return null;

  const closesAt = parseOteDate(event.cfp.closesAt);
  const opensAt = parseOteDate(event.cfp.opensAt);

  const covers = resolveCfpCoverage(event.cfp);

  if (closesAt && closesAt < now) return null;
  if (opensAt && opensAt > now) return { url, state: "opens", at: opensAt, covers };
  if (closesAt) return { url, state: "open", at: closesAt, covers };

  const startsAt = event.startsAt instanceof Date ? event.startsAt : parseOteDate(event.startDate);
  if (startsAt && startsAt < now) return null;
  return { url, state: "undated", at: null, covers };
}

/**
 * Próximos eventos ordenados de más cercano a más lejano. Si no queda ninguno por venir,
 * devuelve el último celebrado: para una comunidad con poca actividad reciente es más
 * informativo que una sección vacía.
 */
export function selectEventsToShow(events, { now = new Date(), limit = 3 } = {}) {
  if (!Array.isArray(events)) return { upcoming: [], past: null };

  const dated = events
    .map((event) => ({ event, startsAt: parseOteDate(event?.startDate) }))
    .filter(({ event, startsAt }) => startsAt && event?.name);

  const upcoming = dated
    .filter(({ event, startsAt }) => startsAt >= now && event.status !== "cancelled")
    .sort((a, b) => a.startsAt - b.startsAt);

  if (upcoming.length > 0) {
    return {
      upcoming: upcoming.slice(0, limit).map(({ event, startsAt }) => ({ ...event, startsAt })),
      hiddenCount: Math.max(0, upcoming.length - limit),
      past: null,
    };
  }

  const past = dated
    .filter(({ event, startsAt }) => startsAt < now && event.status !== "cancelled")
    .sort((a, b) => b.startsAt - a.startsAt)[0];

  return {
    upcoming: [],
    hiddenCount: 0,
    past: past ? { ...past.event, startsAt: past.startsAt } : null,
  };
}

/** Todos los eventos navegables: próximos en orden cronológico o últimos del más reciente al más antiguo. */
export function selectCarouselEvents(events, { now = new Date() } = {}) {
  const { upcoming } = selectEventsToShow(events, { now, limit: Infinity });
  if (upcoming.length) return { events: upcoming, upcoming: true };
  const past = (Array.isArray(events) ? events : [])
    .map((event) => ({ ...event, startsAt: parseOteDate(event?.startDate) }))
    .filter((event) => event.name && event.startsAt && event.startsAt < now && event.status !== "cancelled")
    .sort((a, b) => b.startsAt - a.startsAt);
  return { events: past, upcoming: false };
}

/**
 * Cuál de los feeds de la ficha es el que se enseña.
 *
 * Una comunidad puede publicar más de un feed OTE, y no porque alguien se haya equivocado:
 * DevBcn tiene la agenda de su organización en eventos.wiki —que se regenera a diario y
 * **viene vacía**— y, aparte, el feed de la edición de 2027 con su CFP abierto. Quedarse con
 * el primero dejaba la sección diciendo "no hay eventos" mientras el otro feed anunciaba uno.
 *
 * El criterio es **el contenido, no la fecha**: `updatedAt` diría que el vacío es el más
 * fresco (se regenera todos los días sin traer nada), así que gana el primero que tenga algo
 * **por venir**. Si ninguno lo tiene, el primero con algo celebrado —la sección cae al último
 * evento cuando no quedan futuros—, y si ninguno trae nada, el primero que haya cargado, para
 * que la atribución y los enlaces sigan existiendo.
 *
 * Devuelve el índice dentro de la lista, o `null` si no cargó ninguno. Es una función pura
 * porque el fallo que importa no da error: da una agenda vacía con la buena al lado.
 */
export function selectActiveFeedIndex(results = [], { now = new Date() } = {}) {
  const ready = results.map((result, index) => ({ index, result }))
    .filter(({ result }) => result?.status === "ready");

  if (ready.length === 0) return null;

  const withUpcoming = ready.find(({ result }) =>
    selectEventsToShow(result.feed?.events, { now, limit: 1 }).upcoming.length > 0);
  if (withUpcoming) return withUpcoming.index;

  const withPast = ready.find(({ result }) =>
    selectEventsToShow(result.feed?.events, { now, limit: 1 }).past);
  if (withPast) return withPast.index;

  return ready[0].index;
}

const OTE_READER_URL = "https://reader.opentechevents.org/";

/**
 * Lector de OTE: muestra el evento completo tal y como lo publica la comunidad (C4P,
 * precios, ponentes…), no solo lo poco que cabe en la ficha. Lo que se vea depende de los
 * campos que traiga cada feed.
 */
export function buildOteReaderUrl(feedUrl) {
  if (typeof feedUrl !== "string" || !feedUrl.trim()) return null;

  const url = new URL(OTE_READER_URL);
  url.searchParams.set("subscribe", feedUrl.trim());
  // El lector espera la URL del feed legible, no escapada como parámetro opaco.
  return `${url.origin}${url.pathname}?subscribe=${feedUrl.trim()}`;
}

export async function fetchOteFeed(feedUrl, { signal } = {}) {
  const response = await fetch(feedUrl, { signal, headers: { Accept: "application/ote+json, application/json" } });

  if (!response.ok) {
    throw new Error(`OTE feed responded ${response.status}`);
  }

  return response.json();
}

export function formatEventDate(startsAt, locale) {
  if (!startsAt) return "";

  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(startsAt);
}

export function getEventLocationLabel(event) {
  const address = event?.location?.address ?? {};
  return [event?.location?.venue, address.region].filter(Boolean)[0] ?? null;
}

function trimmedText(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * "13 abr 2026" o "13–15 abr 2026", con la hora si el feed la da. Se formatea a partir de
 * los componentes del texto en UTC: las horas OTE son locales al evento, y pasarlas por la
 * zona del servidor del build las movería.
 */
export function formatEventWhen(event, locale) {
  const start = eventDay(event?.startDate);
  if (!start) return "";
  const end = eventDay(event?.endDate);
  const toDate = (day) => new Date(`${day}T00:00:00Z`);
  const format = (day) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(toDate(day));
  let when = format(start);
  if (end && end !== start) {
    when = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).formatRange(toDate(start), toDate(end));
  }
  const time = typeof event.startDate === "string" ? event.startDate.match(/T(\d{2}:\d{2})/) : null;
  return time ? `${when}, ${time[1]}` : when;
}

/** Dónde: sede, si no la localidad, si no "online". */
export function formatEventWhere(event, { onlineLabel = "Online" } = {}) {
  const address = event?.location?.address ?? {};
  const place = trimmedText(event?.location?.venue) ?? trimmedText(address.locality) ?? trimmedText(address.region);
  if (place) return place;
  return event?.attendanceMode === "online" ? onlineLabel : "";
}

function normalizedName(value) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().toLowerCase() : "";
}

function isFocusedEvent(event, focus) {
  if (!event || !focus) return false;
  const ids = [event.id, ...(Array.isArray(event.sameAs) ? event.sameAs : [])].map(trimmedText).filter(Boolean);
  if (focus.id && ids.includes(focus.id.trim())) return true;
  const day = eventDay(event.startDate);
  if (!day || day !== eventDay(focus.startDate)) return false;
  const url = trimmedText(event.url)?.replace(/\/+$/, "");
  if (url && url === trimmedText(focus.url)?.replace(/\/+$/, "")) return true;
  return normalizedName(event.name) !== "" && normalizedName(event.name) === normalizedName(focus.name);
}

/**
 * Dónde está, en la sección de eventos de la ficha, el evento desde el que se llegó (#605:
 * pulsar un evento en Novedades abre la ficha **en ese evento**, no en el primero).
 *
 * `results`: los feeds de la ficha (`{ url, status, feed }`). Se busca primero en el feed del
 * que salió el evento (`focus.feedUrl`) y después en los demás: el build junta el mismo evento
 * publicado en dos feeds y se queda con uno, así que puede estar en el otro.
 *
 * Mismo evento: `id` o `sameAs`; si no, mismo día y misma URL o mismo nombre. Es lo que hace el
 * build al fusionar, salvo el parecido por palabras: aquí un falso positivo resaltaría un
 * evento que no es el que se pulsó.
 *
 * Devuelve `{ feedUrl, index }` o `null`.
 */
export function locateFocusedEvent(results = [], focus, { now = new Date() } = {}) {
  if (!focus) return null;
  const ready = results.filter((result) => result?.status === "ready");
  const ordered = [
    ...ready.filter((result) => result.url === focus.feedUrl),
    ...ready.filter((result) => result.url !== focus.feedUrl),
  ];
  for (const result of ordered) {
    const { events } = selectCarouselEvents(result.feed?.events, { now });
    const index = events.findIndex((event) => isFocusedEvent(event, focus));
    if (index >= 0) return { feedUrl: result.url, index };
  }
  return null;
}
