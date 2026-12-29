/**
 * Estadísticas del directorio (vista `?view=stats`).
 *
 * El panel **no tiene motor propio**: una estadística es el recuento de lo que devolvería el
 * filtro equivalente del directorio. Por eso todo lo que se cuenta aquí tiene que poder
 * filtrarse con `searchFaceted`, y los campos que el registro no trae (provincia, canales,
 * dónde vive el feed) se **derivan al cargar los datos** (`deriveStatsFields`), igual que
 * `cbMembers`: así el índice invertido los indexa como un array más y pulsar una barra lleva
 * a un listado con exactamente ese número de comunidades. Si el listado no cuadra con la
 * cifra, la cifra sobra.
 *
 * Los derivados **no existen en `data/communities/`** y no viajan en ninguna propuesta:
 * `buildCommunityPayload` enumera sus campos uno a uno.
 */

import { DIRECT_CONTACT_KINDS } from "./communityOpenTo.js";
import { buildTagFamilyIndex, tagFamiliesOf } from "./tagFamilies.js";
import { normalizeCommunityLangs } from "./communityLanguages.js";
import { inferProvinceIdsFromLocations } from "./communityLocations.js";
import { hostnameOf, inferKindFromUrl, toUrlEntries, URL_KIND_BY_KEY } from "./communityUrls.js";
import { provinceLabel, regionIdsForProvinces, regionLabel } from "./spainRegions.js";

/**
 * Valor de los derivados cuando no hay nada. Es un valor de verdad, no una ausencia: sin él,
 * "sin provincia" o "sin plataforma de eventos" no se podrían filtrar, y son justo las barras
 * que más dicen.
 */
export const STATS_NONE = "none";

/** Valor de `oteHosting` cuando el feed vive en el dominio de la propia comunidad. */
export const OTE_OWN_HOST = "own";

/**
 * Dónde publica eventos una comunidad: la familia entera, no una clave (ver CLAUDE.md, "urls
 * son pares"). `cfp` está en el grupo de eventos pero no es una agenda.
 */
export const EVENT_PLATFORM_KINDS = ["meetup", "eventbrite", "luma", "eventsUrl", "eventosWiki", "ote"];

/**
 * El cajón genérico de eventos (`eventsUrl`) se parte en dos valores del panel, porque «Eventos»
 * a secas no decía nada: la **plataforma de su red** (la que monta una red de capítulos para
 * todos sus grupos: GDG, CNCF, WordCamp…) y **otra página de eventos** (la agenda de su web, un
 * calendario…). Se reconoce por dominio o subdominio; un dominio que falte aquí cae en «otra
 * página», que sigue siendo verdad.
 */
export const EVENT_NETWORK_VALUE = "network";
export const EVENT_NETWORK_HOSTS = [
  "gdg.community.dev", // Google Developer Groups
  "ocgroups.dev", // OpenShift Commons / Red Hat
  "meetups.mulesoft.com", // MuleSoft Meetups
  "community.cncf.io", // Cloud Native Computing Foundation
  "trailblazercommunitygroups.com", // Salesforce
  "wordcamp.org", // WordPress (cada WordCamp en un subdominio)
  "datasaturdays.com", // Data Saturdays
];

function isNetworkEventHost(host = "") {
  const bare = host.replace(/^www\./, "");
  return EVENT_NETWORK_HOSTS.some((network) => bare === network || bare.endsWith(`.${network}`));
}

/** Valores de `eventPlatforms`: los kinds de eventos, con `eventsUrl` partido en red / otra página. */
function eventPlatformsOf(urls) {
  const values = [];
  const add = (value) => { if (!values.includes(value)) values.push(value); };
  for (const entry of toUrlEntries(urls)) {
    const kind = entry.kind || inferKindFromUrl(entry.url);
    if (!EVENT_PLATFORM_KINDS.includes(kind)) continue;
    add(kind === "eventsUrl" && isNetworkEventHost(hostnameOf(entry.url) ?? "") ? EVENT_NETWORK_VALUE : kind);
  }
  // Mismo orden que la familia, con la red justo antes de «otra página».
  const order = ["meetup", "eventbrite", "luma", EVENT_NETWORK_VALUE, "eventsUrl", "eventosWiki", "ote"];
  return order.filter((value) => values.includes(value));
}

/**
 * Valores de `signupPlatforms`: dónde **se apunta** uno a sus eventos. Es `eventPlatforms` sin
 * las agendas que se siguen (feed OTE, eventos.wiki): «publican sus eventos» mezclaba la
 * inscripción con la suscripción, y a menudo esa agenda la mantiene un tercero, no la comunidad.
 */
export const SIGNUP_PLATFORM_VALUES = ["meetup", "eventbrite", "luma", EVENT_NETWORK_VALUE, "eventsUrl"];

/** Campos que añade `deriveStatsFields`. */
export const DERIVED_STATS_KEYS = ["provinces", "regions", "channels", "eventPlatforms", "signupPlatforms", "oteHosting", "directContact"];

function orNone(values) {
  return values.length > 0 ? values : [STATS_NONE];
}

function channelKindsOf(urls) {
  const kinds = [];
  for (const entry of toUrlEntries(urls)) {
    const kind = entry.kind || inferKindFromUrl(entry.url);
    if (kind && !kinds.includes(kind)) kinds.push(kind);
  }
  return kinds;
}

/** ¿Es `host` el mismo sitio que `siteHost` o un subdominio de él (o al revés)? */
function isSameSite(host, siteHost) {
  if (!host || !siteHost) return false;
  return host === siteHost || host.endsWith(`.${siteHost}`) || siteHost.endsWith(`.${host}`);
}

/**
 * Dónde vive cada feed OTE de la comunidad: `own` si el dominio coincide con el de su
 * `communityUrl` o su canal `web`; si no, el dominio que lo aloja (`eventos.wiki`, un
 * conversor…). Se mira **el dominio, no quién lo mantiene**: es lo único que el dato dice.
 *
 * Un `*.github.io` sólo cuenta como propio si la web es ese mismo subdominio: compararlo por
 * `github.io` haría "propio" el feed de cualquiera alojado en GitHub Pages.
 */
export function resolveOteHosting(community = {}) {
  const entries = toUrlEntries(community.urls);
  const siteHosts = [
    community.communityUrl,
    ...entries.filter((entry) => (entry.kind || inferKindFromUrl(entry.url)) === "web").map((entry) => entry.url),
  ].map(hostnameOf).filter(Boolean);

  const hosts = [];
  for (const entry of entries) {
    if (entry.kind !== "ote") continue;
    const host = hostnameOf(entry.url);
    if (!host) continue;
    const value = siteHosts.some((siteHost) => isSameSite(host, siteHost)) ? OTE_OWN_HOST : host;
    if (!hosts.includes(value)) hosts.push(value);
  }
  return orNone(hosts);
}

/**
 * ¿Hay por dónde escribirles? Correo, o un canal de conversación. Mismo criterio que el aviso
 * de `openTo` (`DIRECT_CONTACT_KINDS`): las redes sociales no cuentan.
 */
export function hasDirectContact(community = {}, channels = channelKindsOf(community.urls)) {
  if (typeof community.contactInfo === "string" && community.contactInfo.trim()) return true;
  return DIRECT_CONTACT_KINDS.some((kind) => channels.includes(kind));
}

/** Campos derivados que necesita el panel para que cada barra sea un filtro. */
export function deriveStatsFields(community = {}) {
  const provinceIds = inferProvinceIdsFromLocations(community.locations);
  const channels = channelKindsOf(community.urls);
  const eventPlatforms = eventPlatformsOf(community.urls);
  return {
    provinces: orNone(provinceIds),
    regions: orNone(regionIdsForProvinces(provinceIds)),
    // Sin las plataformas de eventos ni el feed: ésas ya son su propia gráfica, y repetidas aquí
    // la misma barra salía dos veces («Meetup» como canal no dice que avisen por Meetup, sólo que
    // hay un enlace). Cada gráfica, una pregunta: dónde publican eventos / dónde se les sigue y
    // se les escribe. `directContact` sí mira todos los enlaces.
    channels: orNone(channels.filter((kind) => !EVENT_PLATFORM_KINDS.includes(kind))),
    eventPlatforms: orNone(eventPlatforms),
    signupPlatforms: orNone(eventPlatforms.filter((value) => SIGNUP_PLATFORM_VALUES.includes(value))),
    oteHosting: resolveOteHosting(community),
    directContact: hasDirectContact(community, channels),
  };
}

/**
 * Dimensiones del panel. `field` es la clave del registro **y** del filtro del directorio.
 *
 * - `derived`: el valor sale de `deriveStatsFields` y "sin dato" es el valor `none`, que se
 *   puede filtrar.
 * - `matchesAllKey`: las comunidades generalistas entran en el filtro de cualquier valor de
 *   esa dimensión, así que también entran en el recuento de cada barra (si no, la barra diría
 *   20 y el listado 34). Se informan aparte en `generalists` para poder decirlo en voz alta.
 */
export const STATS_DIMENSIONS = [
  { field: "status" },
  { field: "communityType" },
  { field: "eventFormat" },
  { field: "geographicScope" },
  { field: "langs" },
  { field: "tags", matchesAllKey: "matchesAllTags" },
  // Familias de temática (src/lib/tagFamilies.js): como las temáticas, las generalistas suman en todas.
  { field: "tagFamilies", matchesAllKey: "matchesAllTags" },
  { field: "targetAudience", matchesAllKey: "matchesAllAudience" },
  { field: "openTo" },
  { field: "humanValidated" },
  { field: "provinces", derived: true },
  { field: "regions", derived: true },
  { field: "channels", derived: true },
  { field: "eventPlatforms", derived: true },
  { field: "signupPlatforms", derived: true },
  { field: "oteHosting", derived: true },
  { field: "directContact", derived: true },
];

/** Mismo normalizado que `buildInverseIndex`: dos valores que el filtro no distingue son una barra. */
function normalizeValue(value) {
  return value?.toString().trim().toLowerCase();
}

/**
 * Valores de un campo, sin repetir por su forma normalizada pero **conservando la original**:
 * el filtro compara en minúscula, pero la etiqueta se busca con la clave tal cual
 * (`eventsUrl`, no `eventsurl`).
 */
function valuesOf(community, field) {
  const raw = community[field];
  const list = Array.isArray(raw) ? raw : raw === undefined || raw === null || raw === "" ? [] : [raw];
  const byKey = new Map();
  for (const value of list) {
    const key = normalizeValue(value);
    if (key && !byKey.has(key)) byKey.set(key, String(value).trim());
  }
  return byKey;
}

/**
 * Recuento de una dimensión sobre una lista ya filtrada.
 *
 * Devuelve `{ field, total, buckets: [{ value, count }], missing, generalists }`:
 * - `buckets` ordenados de más a menos (empate: por valor, para que el orden sea estable).
 *   En las dimensiones de array una comunidad cuenta en varias barras, así que la suma puede
 *   pasar de `total`.
 * - `missing`: comunidades sin ningún valor (en las derivadas siempre es 0: ahí "sin dato" es
 *   la barra `none`). Se devuelve en vez de esconderse: un campo vacío no significa "no".
 */
export function countDimension(communities = [], dimension) {
  const { field, matchesAllKey } = typeof dimension === "string" ? { field: dimension } : dimension;
  const counts = new Map();
  let missing = 0;
  let generalists = 0;

  for (const community of communities) {
    if (matchesAllKey && community[matchesAllKey]) {
      generalists += 1;
      continue;
    }
    const values = valuesOf(community, field);
    if (values.size === 0) missing += 1;
    for (const [key, value] of values) {
      const bucket = counts.get(key) ?? { value, count: 0 };
      bucket.count += 1;
      counts.set(key, bucket);
    }
  }

  const buckets = [...counts.values()]
    .map(({ value, count }) => ({ value, count: count + generalists }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));

  return { field, total: communities.length, buckets, missing, generalists };
}

/** Todas las dimensiones de `STATS_DIMENSIONS` sobre la misma lista. */
export function buildDirectoryStats(communities = [], dimensions = STATS_DIMENSIONS) {
  return Object.fromEntries(dimensions.map((dimension) => [dimension.field, countDimension(communities, dimension)]));
}

/**
 * El registro tal como lo cuenta el panel: idiomas normalizados, "desconocido" en el ámbito que
 * falta y los derivados. Lo usan el store al cargar y el build para `stats.json`: con dos
 * preparaciones distintas, el fichero y el panel acabarían dando cifras distintas.
 */
export function prepareStatsRecord(community = {}, { tagFamilyIndex } = {}) {
  return {
    ...community,
    langs: normalizeCommunityLangs(community.langs),
    geographicScope: community.geographicScope || "unknown",
    ...deriveStatsFields(community),
    // Sin catálogo (`tagFamilyIndex`) no hay familias: es el catálogo el que dice de cuál es cada temática.
    tagFamilies: tagFamilyIndex ? tagFamiliesOf(community, tagFamilyIndex) : [],
  };
}

export const STATS_JSON_PATH = "data/stats.json";

/**
 * `stats.json`: los recuentos del panel sin filtros (las activas), para quien los quiera sin
 * abrir la web. Mismo motor que el panel (`buildDirectoryStats`); sin fecha, para que el
 * fichero sólo cambie si cambian los datos.
 */
export function buildStatsJson(communities = [], { tags = [] } = {}) {
  const tagFamilyIndex = buildTagFamilyIndex(tags);
  const all = communities.map((community) => prepareStatsRecord(community, { tagFamilyIndex }));
  const active = all.filter((community) => community.status === "active");
  const dimensions = buildDirectoryStats(active, STATS_DIMENSIONS.filter(({ field }) => field !== "status"));
  return {
    version: 1,
    license: "CC BY 4.0",
    description:
      "Counts behind the directory's statistics panel (?view=stats), over active communities. Each bucket is the number of communities the directory lists with that filter. Array fields count a community once per value, so buckets can add up to more than total. 'none' is a real value for derived fields (no province, no event platform...). 'missing' counts records with nothing in a non-derived field: an empty field means unknown, not no. Generalists (matchesAllTags / matchesAllAudience) count in every bucket of their dimension and are reported apart. tagFamilies groups tags by their category in tags.json (stable ids: security, devops, hardware...).",
    total: active.length,
    byStatus: Object.fromEntries(countDimension(all, "status").buckets.map(({ value, count }) => [value, count])),
    dimensions: Object.fromEntries(Object.entries(dimensions).map(([field, { buckets, missing, generalists }]) => [
      field,
      { buckets, missing, ...(generalists ? { generalists } : {}) },
    ])),
  };
}

/**
 * Texto de un valor derivado, para el chip del filtro y la barra del panel. Devuelve `null`
 * si el campo no es derivado: el resto de dimensiones ya tienen su etiqueta en `ResultsBar`.
 * `t` se recibe por parámetro para que esto siga siendo lógica pura.
 */
export function resolveDerivedValueLabel(field, value, { t = (key) => key, locale = "es" } = {}) {
  if (!DERIVED_STATS_KEYS.includes(field)) return null;
  if (value === STATS_NONE) return t(`directoryStats.none.${field}`);
  switch (field) {
    case "provinces": return provinceLabel(value, locale);
    case "regions": return regionLabel(value, locale);
    case "eventPlatforms":
    case "signupPlatforms":
      // «Eventos» a secas no decía a dónde lleva: aquí se nombra lo que de verdad es.
      if (value === EVENT_NETWORK_VALUE || value === "eventsUrl") return t(`directoryStats.eventPlatform.${value}`);
    // falls through
    case "channels": {
      const known = URL_KIND_BY_KEY[value];
      return known ? t(known.labelKey) : value;
    }
    case "oteHosting": return value === OTE_OWN_HOST ? t("directoryStats.oteOwn") : value;
    case "directContact": return t(`directoryStats.directContact.${value === true || value === "true" ? "yes" : "no"}`);
    default: return value;
  }
}
