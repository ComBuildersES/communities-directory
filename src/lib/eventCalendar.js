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

function locationLine(event) {
  const venue = event?.location?.venue;
  if (typeof venue === "string" && venue.trim()) return venue.trim();
  const online = event?.location?.onlineUrl;
  return typeof online === "string" && online.trim() ? online.trim() : null;
}

/**
 * El evento completo en iCalendar, o `null` si le falta lo imprescindible.
 *
 * **Sin `DTEND` cuando el feed no lo trae.** Inventar dos horas de duración es inventar un
 * dato: el calendario de alguien acabaría diciendo que la quedada termina a una hora que
 * nadie ha anunciado. Un evento sin fin es válido en RFC 5545 y el cliente lo pinta como un
 * punto en el día, que es justo lo que se sabe.
 */
export function buildEventIcs(event, { now = new Date(), productId = "-//Community Builders//Directory//ES" } = {}) {
  const name = typeof event?.name === "string" ? event.name.trim() : "";
  const start = formatIcsDate(event?.startDate, event?.timezone);
  if (!name || !start) return null;

  const end = formatIcsDate(event?.endDate, event?.timezone);
  const uid = [event?.id, event?.url].find((value) => typeof value === "string" && value.trim())
    ?? `${start.value}-${name}`;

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
    `SUMMARY:${escapeIcsText(name)}`,
    ...(event?.description ? [`DESCRIPTION:${escapeIcsText(event.description)}`] : []),
    ...(locationLine(event) ? [`LOCATION:${escapeIcsText(locationLine(event))}`] : []),
    ...(event?.url ? [`URL:${escapeIcsText(event.url)}`] : []),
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

export function buildEventIcsFilename(event) {
  const slug = String(event?.name ?? "evento")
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
export function buildGoogleCalendarUrl(event) {
  const name = typeof event?.name === "string" ? event.name.trim() : "";
  const dates = buildGoogleCalendarDates(event);
  if (!name || !dates) return null;

  const params = new URLSearchParams({ action: "TEMPLATE", text: name, dates });
  const place = locationLine(event);
  if (place) params.set("location", place);
  // Google corta por su cuenta; se manda la descripción entera por el mismo motivo que en el
  // ICS: es el texto de la comunidad y recortarlo pierde en silencio lo que escribió.
  if (event?.description) params.set("details", event.description);
  if (event?.url && !event?.description) params.set("details", event.url);

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** Conversor oficial de OTE: un feed JSON → el mismo calendario en iCalendar. */
const OTE_ICS_CONVERTER = "https://convert.opentechevents.org/ics";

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
export function buildFeedCalendarUrls(feedUrl) {
  if (typeof feedUrl !== "string" || !feedUrl.trim()) return null;

  try {
    const { protocol } = new URL(feedUrl.trim());
    if (protocol !== "http:" && protocol !== "https:") return null;
  } catch {
    return null;
  }

  const ics = `${OTE_ICS_CONVERTER}?feed=${encodeURIComponent(feedUrl.trim())}`;
  const webcal = ics.replace(/^https?:/, "webcal:");
  return {
    ics,
    webcal,
    google: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}`,
  };
}
