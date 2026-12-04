/**
 * Un evento OTE → las dos formas de meterlo en el calendario de quien lo está leyendo: un
 * fichero iCalendar y un enlace a Google Calendar.
 *
 * Es la acción que faltaba en la ficha: quien lee "hay quedada el 11 de junio" quiere eso,
 * no un feed. Y es lo que OTE promete —el formato mapea limpiamente sobre iCalendar—, así
 * que la conversión no inventa nada: traduce.
 *
 * Se genera **en el cliente, sin red**: el evento ya está en memoria porque la ficha acaba
 * de pintarlo. Un servicio externo convertiría el mismo dato a cambio de contarle a un
 * tercero qué evento le interesa a quien mira la ficha.
 */

import { resolveOteText } from "./oteText.js";

/** Las fechas OTE son hora local del evento, con o sin hora (`2026-06-11T18:30`, `2026-10-16`). */
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const HAS_OFFSET = /(Z|[+-]\d{2}:?\d{2})$/;

/**
 * Desfase real de una zona IANA en un instante dado, en milisegundos.
 *
 * Lo da `Intl`, que ya conoce la base de datos de zonas horarias del sistema: alternativa
 * sería embarcar una, o emitir `TZID` sin `VTIMEZONE` y confiar en que el cliente lo
 * resuelva. Lo segundo lo toleran Google y Apple, pero cuando no, la cita aparece a otra
 * hora, y una hora equivocada en el calendario de alguien es peor que no ofrecer el botón.
 */
function zoneOffsetMs(instant, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(instant);

  const get = (type) => Number(parts.find((part) => part.type === type)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
  return asUtc - instant.getTime();
}

/**
 * Hora de pared en una zona → instante UTC.
 *
 * Dos pasadas porque el desfase depende del instante que estamos buscando: en el cambio de
 * hora, la primera estimación cae al otro lado del salto y daría una hora de diferencia.
 */
export function wallTimeToUtc(wallMs, timeZone) {
  try {
    const first = wallMs - zoneOffsetMs(new Date(wallMs), timeZone);
    const second = wallMs - zoneOffsetMs(new Date(first), timeZone);
    return new Date(second);
  } catch {
    return null;
  }
}

function pad(value) {
  return String(value).padStart(2, "0");
}

function formatUtc(date) {
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}`
    + `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

function formatFloating(value) {
  const [date, time = "00:00"] = value.split("T");
  const [hour, minute, second = "00"] = time.replace(HAS_OFFSET, "").split(":");
  return `${date.replace(/-/g, "")}T${pad(hour)}${pad(minute)}${pad(second)}`;
}

/**
 * Una fecha OTE → la propiedad iCalendar correspondiente, o `null`.
 *
 * Tres formas, y cada una es un tipo distinto en iCalendar: un día suelto es `VALUE=DATE`
 * (todo el día, sin hora), una hora con zona conocida se resuelve a UTC, y una hora sin
 * zona se queda **flotante** —la que marque el reloj de quien la abra—, que es exactamente
 * lo que el feed está diciendo al no declararla.
 */
export function formatIcsDate(value, timezone) {
  if (typeof value !== "string" || !value.trim()) return null;
  const trimmed = value.trim();

  if (DATE_ONLY.test(trimmed)) return { params: ";VALUE=DATE", value: trimmed.replace(/-/g, "") };

  if (HAS_OFFSET.test(trimmed)) {
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : { params: "", value: formatUtc(parsed) };
  }

  if (timezone) {
    const wall = Date.parse(`${trimmed}Z`);
    const utc = Number.isNaN(wall) ? null : wallTimeToUtc(wall, timezone);
    if (utc) return { params: "", value: formatUtc(utc) };
  }

  return { params: "", value: formatFloating(trimmed) };
}

/** Escape de texto de RFC 5545: la coma y el punto y coma son separadores de campo. */
export function escapeIcsText(value) {
  return String(value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

/** Plegado a 75 octetos de RFC 5545; se cuenta en bytes porque un acento ocupa dos. */
export function foldIcsLine(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;

  const parts = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const charSize = new TextEncoder().encode(char).length;
    // La primera línea admite 75; las continuaciones llevan un espacio delante y caben 74.
    if (size + charSize > (parts.length === 0 ? 75 : 74)) {
      parts.push(current);
      current = "";
      size = 0;
    }
    current += char;
    size += charSize;
  }
  if (current) parts.push(current);
  return parts.join("\r\n ");
}

/**
 * El `LANGUAGE` de RFC 5545, cuando el feed dice en qué idioma está ese texto.
 *
 * Importa justo en el caso que motiva todo esto: un campo sin traducir viaja en su idioma
 * original dentro de una cita que el resto del calendario lee en otro. Sin la marca, el
 * lector de pantalla lo pronuncia con la fonética equivocada y el traductor del cliente no
 * sabe de dónde parte.
 */
function languageParam(lang) {
  return lang ? `;LANGUAGE=${lang}` : "";
}

/** `locality, region, country` tal y como lo escribe el feed, sin inventar nada. */
function addressLine(event) {
  const address = event?.location?.address ?? {};
  const parts = [address.locality, address.region, address.country]
    .map((part) => (typeof part === "string" ? part.trim() : ""))
    .filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

/**
 * El `LOCATION` del evento.
 *
 * La sede es lo que la comunidad escribe para que alguien llegue, así que manda. Cuando no
 * la hay, la dirección: antes se caía directamente a la URL en línea y un evento presencial
 * con ciudad pero sin sede llegaba al calendario sin sitio ninguno.
 */
function locationLine(event) {
  const venue = event?.location?.venue;
  if (typeof venue === "string" && venue.trim()) return venue.trim();
  const address = addressLine(event);
  if (address) return address;
  const online = event?.location?.onlineUrl;
  return typeof online === "string" && online.trim() ? online.trim() : null;
}

/** `GEO` de RFC 5545: punto y coma, y en ese orden. */
function geoLine(event) {
  const { lat, lon } = event?.location?.geo ?? {};
  return Number.isFinite(lat) && Number.isFinite(lon) ? `${lat};${lon}` : null;
}

/**
 * El `STATUS` de RFC 5545, y sólo si el feed lo declara.
 *
 * iCalendar tiene tres estados y OTE seis, así que esto es una proyección: lo que pone en
 * duda la fecha (`tentative`, `postponed`) es `TENTATIVE`, y lo que la reafirma —incluido
 * `rescheduled`, cuya fecha ya es la nueva— es `CONFIRMED`. Sin `status` no se emite nada:
 * un `CONFIRMED` de oficio afirmaría en el calendario de alguien algo que nadie ha dicho.
 */
const ICS_STATUS = {
  tentative: "TENTATIVE",
  postponed: "TENTATIVE",
  cancelled: "CANCELLED",
  scheduled: "CONFIRMED",
  rescheduled: "CONFIRMED",
  "moved-online": "CONFIRMED",
};

function statusLine(event) {
  const status = typeof event?.status === "string" ? event.status.trim().toLowerCase() : "";
  return ICS_STATUS[status] ?? null;
}

/** Día de un instante OTE (`2026-09-27T23:59:59+02:00` → `2026-09-27`). */
function isoDay(value) {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 10) : null;
}

/**
 * Lo que no cabe en ningún campo del destino, en prosa debajo de la descripción.
 *
 * Es lo que hace el conversor oficial de OTE, y existe por Google Calendar: su plantilla
 * tiene `text`, `dates`, `location` y `details`, y **nada más**. La URL del evento y la
 * convocatoria de ponencias no tienen dónde ir, así que o van aquí o se pierden — que es
 * justo lo que pasaba: con descripción, el enlace al evento no viajaba a ninguna parte.
 *
 * En el `.ics` no se repiten: ahí `URL` y `X-OTE-CFP-URL` son propiedades de verdad, y un
 * calendario que las pinta como enlace no necesita verlas otra vez en el texto.
 *
 * Las etiquetas llegan de fuera traducidas: esto es lógica pura y no conoce i18next. Las de
 * defecto están en inglés, como el resto de la superficie para máquinas.
 */
export function buildEventDetailsText(event, { locale, labels = {} } = {}) {
  const { value: description } = resolveOteText(event, "description", locale);
  const url = typeof event?.url === "string" && event.url.trim() ? event.url.trim() : null;
  const cfpUrl = typeof event?.cfp?.url === "string" && event.cfp.url.trim() ? event.cfp.url.trim() : null;
  const closesAt = isoDay(event?.cfp?.closesAt);

  const deadline = closesAt && labels.cfpDeadline
    ? ` (${labels.cfpDeadline.replace("{{date}}", closesAt)})`
    : "";

  const extras = [
    url && `${labels.eventUrl ?? "Event"}: ${url}`,
    cfpUrl && `${labels.cfp ?? "Call for papers"}: ${cfpUrl}${deadline}`,
  ].filter(Boolean);

  return [description, extras.join("\n")].filter(Boolean).join("\n\n") || null;
}

/**
 * El evento completo en iCalendar, o `null` si le falta lo imprescindible.
 *
 * **Sin `DTEND` cuando el feed no lo trae.** Inventar dos horas de duración es inventar un
 * dato: el calendario de alguien acabaría diciendo que la quedada termina a una hora que
 * nadie ha anunciado. Un evento sin fin es válido en RFC 5545 y el cliente lo pinta como un
 * punto en el día, que es justo lo que se sabe.
 */
export function buildEventIcs(event, { now = new Date(), productId = "-//Community Builders//Directory//ES", locale } = {}) {
  const canonicalName = typeof event?.name === "string" ? event.name.trim() : "";
  const summary = resolveOteText(event, "name", locale);
  const description = resolveOteText(event, "description", locale);
  const start = formatIcsDate(event?.startDate, event?.timezone);
  if (!canonicalName || !start) return null;

  const end = formatIcsDate(event?.endDate, event?.timezone);
  // El UID lleva el nombre **canónico**: con el traducido, el mismo evento añadido desde
  // /es/ y desde /en/ serían dos citas distintas en el calendario de la misma persona.
  const uid = [event?.id, event?.url].find((value) => typeof value === "string" && value.trim())
    ?? `${start.value}-${canonicalName}`;

  const place = locationLine(event);
  const tags = Array.isArray(event?.tags) ? event.tags.filter((tag) => typeof tag === "string" && tag.trim()) : [];
  const organizers = (Array.isArray(event?.organizers) ? event.organizers : [])
    .map((organizer) => (typeof organizer?.name === "string" ? organizer.name.trim() : ""))
    .filter(Boolean);
  const updatedAt = formatIcsDate(event?.updatedAt, event?.timezone);

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:${productId}`,
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${escapeIcsText(uid)}`,
    `DTSTAMP:${formatUtc(now)}`,
    `DTSTART${start.params}:${start.value}`,
    ...(end ? [`DTEND${end.params}:${end.value}`] : []),
    `SUMMARY${languageParam(summary.lang)}:${escapeIcsText(summary.value ?? canonicalName)}`,
    ...(description.value ? [`DESCRIPTION${languageParam(description.lang)}:${escapeIcsText(description.value)}`] : []),
    ...(place ? [`LOCATION:${escapeIcsText(place)}`] : []),
    ...(geoLine(event) ? [`GEO:${geoLine(event)}`] : []),
    ...(statusLine(event) ? [`STATUS:${statusLine(event)}`] : []),
    ...(event?.url ? [`URL:${escapeIcsText(event.url)}`] : []),
    // Las etiquetas del feed son texto libre, así que van tal cual: mapearlas al catálogo de
    // `tags.json` es lo que hace el directorio con sus comunidades, no con eventos de nadie.
    ...(tags.length ? [`CATEGORIES:${tags.map(escapeIcsText).join(",")}`] : []),
    // Fuera del vocabulario de RFC 5545, igual que el conversor de OTE: `ORGANIZER` exige un
    // `CAL-ADDRESS` (un correo) que el feed no da, y `X-OTE-CFP-URL` no tiene equivalente.
    ...organizers.map((name) => `X-OTE-ORGANIZER:${escapeIcsText(name)}`),
    ...(event?.cfp?.url ? [`X-OTE-CFP-URL:${escapeIcsText(event.cfp.url)}`] : []),
    ...(updatedAt ? [`LAST-MODIFIED:${updatedAt.value}`] : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  return `${lines.map(foldIcsLine).join("\r\n")}\r\n`;
}

/**
 * El `href` de descarga. Es un `data:` y no un `blob:` a propósito: no hay objeto que
 * revocar, así que el enlace no puede quedarse colgado al cambiar de evento en el carrusel.
 */
export function buildEventIcsHref(event, options) {
  const ics = buildEventIcs(event, options);
  return ics ? `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}` : null;
}

export function buildEventIcsFilename(event, locale) {
  const slug = String(resolveOteText(event, "name", locale).value ?? "evento")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
    .slice(0, 60);
  return `${slug || "evento"}.ics`;
}

/** Un día en milisegundos, para el fin exclusivo de los eventos de todo el día de Google. */
const DAY_MS = 86400000;

function shiftDay(yyyymmdd, days) {
  const year = Number(yyyymmdd.slice(0, 4));
  const month = Number(yyyymmdd.slice(4, 6));
  const day = Number(yyyymmdd.slice(6, 8));
  const shifted = new Date(Date.UTC(year, month - 1, day) + days * DAY_MS);
  return `${shifted.getUTCFullYear()}${pad(shifted.getUTCMonth() + 1)}${pad(shifted.getUTCDate())}`;
}

/**
 * El rango `dates` de Google Calendar, o `null`.
 *
 * Dos trampas que no se ven leyendo la URL de ejemplo:
 *
 * - **En los eventos de todo el día el fin es exclusivo.** Un evento del 16 al 17 se escribe
 *   `20261016/20261018`. Con el 17 Google lo pinta de un solo día y la segunda jornada
 *   desaparece del calendario de quien lo añada.
 * - **Google exige las dos fechas.** Cuando el feed no da fin se repite el inicio, que es un
 *   evento de duración cero: lo mismo que dice el ICS al omitir `DTEND`, y no inventa una
 *   hora de final que nadie ha anunciado.
 */
export function buildGoogleCalendarDates(event) {
  const start = formatIcsDate(event?.startDate, event?.timezone);
  if (!start) return null;
  const end = formatIcsDate(event?.endDate, event?.timezone);

  if (start.params === ";VALUE=DATE") {
    const endDay = end?.params === ";VALUE=DATE" ? end.value : start.value;
    return `${start.value}/${shiftDay(endDay, 1)}`;
  }

  return `${start.value}/${end && end.params !== ";VALUE=DATE" ? end.value : start.value}`;
}

/**
 * Enlace de "añadir a Google Calendar" para **este** evento, no para la agenda entera.
 *
 * Existe junto al `.ics` porque en el móvil un fichero descargado es un callejón: hay
 * navegadores que lo abren en una pestaña de texto y nadie lo lleva a su calendario. El
 * enlace es un toque.
 *
 * No lleva `ctz`: las fechas ya van en UTC cuando el feed declara su zona, y cuando no la
 * declara se quedan flotantes a propósito. Un `ctz` sobre una hora flotante la reinterpreta
 * en una zona que el feed nunca dijo.
 */
export function buildGoogleCalendarUrl(event, { locale, labels } = {}) {
  const name = resolveOteText(event, "name", locale).value;
  const dates = buildGoogleCalendarDates(event);
  if (!name || !dates) return null;

  const params = new URLSearchParams({ action: "TEMPLATE", text: name, dates });
  const place = locationLine(event);
  if (place) params.set("location", place);
  // Google corta por su cuenta; se manda la descripción entera por el mismo motivo que en el
  // ICS: es el texto de la comunidad y recortarlo pierde en silencio lo que escribió. Y con
  // ella la URL del evento y el CFP, que en esta plantilla no tienen campo propio.
  const details = buildEventDetailsText(event, { locale, labels });
  if (details) params.set("details", details);

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** Conversor oficial de OTE: un feed JSON → el mismo calendario en iCalendar. */
const OTE_ICS_CONVERTER = "https://convert.opentechevents.org/ics";
const OTE_RSS_CONVERTER = "https://convert.opentechevents.org/rss";

/**
 * Enlaces para **importar o sincronizar la agenda entera**, no un evento suelto.
 *
 * Un feed OTE es JSON, y ningún calendario sabe leerlo: lo que hay que darle a la gente es
 * un iCalendar. El feed tampoco declara una alternativa en `.ics` —la spec 0.x no tiene
 * dónde—, así que **no se puede deducir** de la URL del JSON: inventar `feed.json` →
 * `feed.ics` da un 404 en cuanto la comunidad no sigue esa convención. Lo convierte el
 * servicio de OTE, que es quien define el formato.
 *
 * - `webcal` es el `.ics` con el esquema que dispara el alta de **suscripción** en Calendario
 *   de Apple y en Outlook. Con `https` se descargaría un fichero suelto y la agenda quedaría
 *   congelada en el día que se bajó.
 * - `google` es el "añadir por URL" de Google Calendar, y su `cid` lleva **también la URL
 *   `webcal:`**, no la `https:`. Con `https` Google falla: la conversión del feed va en un
 *   parámetro (`?feed=…`), y su router corta el `cid` en ese segundo `?` aunque viaje
 *   escapado. Con `webcal:` lo reconoce como suscripción y lo respeta entero.
 *
 * Es una llamada a un tercero, sí, pero **sólo cuando alguien pulsa**: es navegación, no una
 * carga pasiva en cada ficha con feed, que es lo que descartó el widget embebido.
 */
export function buildFeedCalendarUrls(feedUrl, { locale } = {}) {
  if (typeof feedUrl !== "string" || !feedUrl.trim()) return null;

  try {
    const { protocol } = new URL(feedUrl.trim());
    if (protocol !== "http:" && protocol !== "https:") return null;
  } catch {
    return null;
  }

  // `lang` es lo que hace que la agenda entera llegue en el idioma en que se está leyendo el
  // directorio: el conversor usa las traducciones que publique el feed y deja en su idioma
  // original lo que no las tenga, que es exactamente lo que hace `resolveOteText` aquí.
  const lang = typeof locale === "string" && locale.trim()
    ? `&lang=${encodeURIComponent(locale.trim())}`
    : "";
  const ics = `${OTE_ICS_CONVERTER}?feed=${encodeURIComponent(feedUrl.trim())}${lang}`;
  const webcal = ics.replace(/^https?:/, "webcal:");
  return {
    ics,
    webcal,
    google: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}`,
    // El mismo conversor publica la agenda como RSS: hay quien sigue comunidades desde un
    // lector de feeds y no desde un calendario. Se construye aquí y sólo se visita al pulsar,
    // igual que el .ics — no es una carga pasiva en cada ficha con feed.
    rss: `${OTE_RSS_CONVERTER}?feed=${encodeURIComponent(feedUrl.trim())}${lang}`,
  };
}
