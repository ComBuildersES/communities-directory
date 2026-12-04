/**
 * Lo que responde "¿qué es esto?" sin que haya que descifrar píldoras.
 *
 * La cabecera ya trae el tipo, el formato, el ámbito, las sedes y los idiomas, pero repartidos
 * en seis badges: seis cosas que leer y recomponer. Dichos de corrido —"Conferencia ·
 * presencial · ámbito nacional · en Tenerife · en español"— se entienden de una pasada.
 *
 * Los badges **no desaparecen**: son el control de filtrado, y quitarlos cambiaría lo que se
 * puede hacer desde la ficha. Lo que se añade es la lectura.
 */

import { hasEventsChannel, requiresEventsChannel } from "./communityUrls.js";

/** Valores que no afirman nada: enseñarlos sería ruido con forma de dato. */
const EMPTY_VALUES = new Set(["unknown", "n/a", ""]);

function isMeaningful(value) {
  return typeof value === "string" && !EMPTY_VALUES.has(value.trim().toLowerCase());
}

/**
 * Las partes de la frase, en orden, o `[]`.
 *
 * Devuelve **claves y valores**, no texto: la traducción de cada pieza ya existe
 * (`communityType.*`, `eventFormat.*`, `geographicScope.*`) y duplicarla aquí la
 * desincronizaría al primer cambio de etiqueta.
 *
 * `places` llega con los nombres ya resueltos: qué sede se enseña y cuál se esconde lo decide
 * `communityLocations.js`, que es quien sabe de marcadores y de "Itinerante".
 */
export function resolveIdentityParts({
  communityType = null,
  eventFormat = null,
  geographicScope = null,
  places = [],
  langs = [],
} = {}) {
  const parts = [];
  if (isMeaningful(communityType)) parts.push({ kind: "type", value: communityType });
  if (isMeaningful(eventFormat)) parts.push({ kind: "format", value: eventFormat });
  if (isMeaningful(geographicScope)) parts.push({ kind: "scope", value: geographicScope });

  const names = (Array.isArray(places) ? places : []).filter((name) => isMeaningful(name));
  if (names.length > 0) parts.push({ kind: "places", value: names });

  const codes = (Array.isArray(langs) ? langs : []).filter((code) => isMeaningful(code));
  if (codes.length > 0) parts.push({ kind: "langs", value: codes });

  return parts;
}

/**
 * Qué le falta a la ficha de lo que la gente viene a entender.
 *
 * No es una validación: es lo que se le dice a quien está mirando. Por eso sólo mira los
 * cuatro campos que responden "de qué va y si puedo acercarme", y no el logo o la fecha de
 * revisión, que no cambian lo que esa persona puede averiguar.
 *
 * `matchesAllTags` y `matchesAllAudience` **cuentan como rellenos** aunque su array esté
 * vacío: significan "encaja con todo", que es una respuesta, no un hueco.
 */
export function resolveFichaGaps(community = {}) {
  const {
    shortDescription = "",
    tags = [],
    targetAudience = [],
    openTo = [],
    matchesAllTags = false,
    matchesAllAudience = false,
    urls,
  } = community;
  const gaps = [];
  if (!(typeof shortDescription === "string" && shortDescription.trim())) gaps.push("description");
  if (!matchesAllTags && !(Array.isArray(tags) && tags.length > 0)) gaps.push("tags");
  if (!matchesAllAudience && !(Array.isArray(targetAudience) && targetAudience.length > 0)) {
    gaps.push("audience");
  }
  if (!(Array.isArray(openTo) && openTo.length > 0)) gaps.push("openTo");
  /*
    Sin ninguna vía para saber cuándo se reúnen, la ficha no responde la pregunta por la que
    mucha gente llega. Cualquier canal de eventos vale; no se exige un feed OTE, que saltaría
    en 3 de cada 4 activas. A las paradas, fusionadas y paraguas no se les pide.
  */
  if (requiresEventsChannel(community) && !hasEventsChannel(urls)) gaps.push("events");
  return gaps;
}

/**
 * ¿Se dice en voz alta que la ficha está a medias?
 *
 * Sólo cuando falta **lo que se viene a entender**: la descripción, o toda la clasificación.
 * Que falte únicamente `openTo` no convierte una ficha descrita y etiquetada en un hueco, y
 * un aviso que sale casi siempre deja de leerse.
 */
export function shouldAnnounceFichaGaps(gaps = []) {
  const missing = new Set(gaps);
  if (missing.has("description")) return true;
  // Sin agenda, quien llega a mirar cuándo se reúnen se va con las manos vacías: cuenta como
  // la descripción, no como `openTo` (que lo tienen 13 de 670 y haría que el aviso saliera
  // casi siempre).
  if (missing.has("events")) return true;
  return missing.has("tags") && missing.has("audience");
}
