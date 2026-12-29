/**
 * Comunidades autónomas (y ciudades autónomas) a partir de los ids de provincia de
 * `provinceNormalization.js`.
 *
 * Existe para los feeds de novedades por zona (#350): con 1–6 altas al mes, un feed por
 * provincia saldría vacío casi siempre, y uno por comunidad autónoma ya trae algo que leer.
 *
 * Los ids son estables a propósito: forman parte de la URL de un feed al que alguien se ha
 * suscrito, y cambiarlos le deja el lector sin novedades sin avisar.
 */

export const SPAIN_REGIONS = [
  { id: "andalucia", es: "Andalucía", en: "Andalusia", provinces: ["almeria", "cadiz", "cordoba", "granada", "huelva", "jaen", "malaga", "sevilla"] },
  { id: "aragon", es: "Aragón", en: "Aragon", provinces: ["huesca", "teruel", "zaragoza"] },
  { id: "asturias", es: "Asturias", en: "Asturias", provinces: ["asturias"] },
  { id: "illes-balears", es: "Illes Balears", en: "Balearic Islands", provinces: ["balears"] },
  { id: "canarias", es: "Canarias", en: "Canary Islands", provinces: ["las-palmas", "santa-cruz-de-tenerife"] },
  { id: "cantabria", es: "Cantabria", en: "Cantabria", provinces: ["cantabria"] },
  { id: "castilla-la-mancha", es: "Castilla-La Mancha", en: "Castilla-La Mancha", provinces: ["albacete", "ciudad-real", "cuenca", "guadalajara", "toledo"] },
  { id: "castilla-y-leon", es: "Castilla y León", en: "Castile and León", provinces: ["avila", "burgos", "leon", "palencia", "salamanca", "segovia", "soria", "valladolid", "zamora"] },
  { id: "catalunya", es: "Cataluña", en: "Catalonia", provinces: ["barcelona", "girona", "lleida", "tarragona"] },
  { id: "comunitat-valenciana", es: "Comunitat Valenciana", en: "Valencian Community", provinces: ["alicante", "castellon", "valencia"] },
  { id: "extremadura", es: "Extremadura", en: "Extremadura", provinces: ["badajoz", "caceres"] },
  { id: "galicia", es: "Galicia", en: "Galicia", provinces: ["a-coruna", "lugo", "ourense", "pontevedra"] },
  { id: "madrid", es: "Comunidad de Madrid", en: "Community of Madrid", provinces: ["madrid"] },
  { id: "murcia", es: "Región de Murcia", en: "Region of Murcia", provinces: ["murcia"] },
  { id: "navarra", es: "Navarra", en: "Navarre", provinces: ["navarra"] },
  { id: "pais-vasco", es: "País Vasco", en: "Basque Country", provinces: ["araba", "bizkaia", "gipuzkoa"] },
  { id: "la-rioja", es: "La Rioja", en: "La Rioja", provinces: ["la-rioja"] },
  { id: "ceuta", es: "Ceuta", en: "Ceuta", provinces: ["ceuta"] },
  { id: "melilla", es: "Melilla", en: "Melilla", provinces: ["melilla"] },
];

/**
 * Nombre de cada provincia para enseñarlo (los alias de `provinceNormalization.js` son para
 * reconocer texto, no para pintarlo: allí la primera forma de Baleares es "Balears").
 */
const PROVINCE_LABELS = {
  "albacete": { es: "Albacete", en: "Albacete" },
  "alicante": { es: "Alicante/Alacant", en: "Alicante/Alacant" },
  "almeria": { es: "Almería", en: "Almería" },
  "araba": { es: "Araba/Álava", en: "Álava" },
  "asturias": { es: "Asturias", en: "Asturias" },
  "avila": { es: "Ávila", en: "Ávila" },
  "a-coruna": { es: "A Coruña", en: "A Coruña" },
  "badajoz": { es: "Badajoz", en: "Badajoz" },
  "balears": { es: "Illes Balears", en: "Balearic Islands" },
  "barcelona": { es: "Barcelona", en: "Barcelona" },
  "bizkaia": { es: "Bizkaia", en: "Bizkaia" },
  "burgos": { es: "Burgos", en: "Burgos" },
  "caceres": { es: "Cáceres", en: "Cáceres" },
  "cadiz": { es: "Cádiz", en: "Cádiz" },
  "cantabria": { es: "Cantabria", en: "Cantabria" },
  "castellon": { es: "Castellón/Castelló", en: "Castellón/Castelló" },
  "ciudad-real": { es: "Ciudad Real", en: "Ciudad Real" },
  "cordoba": { es: "Córdoba", en: "Córdoba" },
  "cuenca": { es: "Cuenca", en: "Cuenca" },
  "gipuzkoa": { es: "Gipuzkoa", en: "Gipuzkoa" },
  "girona": { es: "Girona", en: "Girona" },
  "granada": { es: "Granada", en: "Granada" },
  "guadalajara": { es: "Guadalajara", en: "Guadalajara" },
  "huelva": { es: "Huelva", en: "Huelva" },
  "huesca": { es: "Huesca", en: "Huesca" },
  "jaen": { es: "Jaén", en: "Jaén" },
  "la-rioja": { es: "La Rioja", en: "La Rioja" },
  "las-palmas": { es: "Las Palmas", en: "Las Palmas" },
  "leon": { es: "León", en: "León" },
  "lleida": { es: "Lleida", en: "Lleida" },
  "lugo": { es: "Lugo", en: "Lugo" },
  "madrid": { es: "Madrid", en: "Madrid" },
  "malaga": { es: "Málaga", en: "Málaga" },
  "murcia": { es: "Murcia", en: "Murcia" },
  "navarra": { es: "Navarra", en: "Navarre" },
  "ourense": { es: "Ourense", en: "Ourense" },
  "palencia": { es: "Palencia", en: "Palencia" },
  "pontevedra": { es: "Pontevedra", en: "Pontevedra" },
  "salamanca": { es: "Salamanca", en: "Salamanca" },
  "santa-cruz-de-tenerife": { es: "Santa Cruz de Tenerife", en: "Santa Cruz de Tenerife" },
  "segovia": { es: "Segovia", en: "Segovia" },
  "sevilla": { es: "Sevilla", en: "Sevilla" },
  "soria": { es: "Soria", en: "Soria" },
  "tarragona": { es: "Tarragona", en: "Tarragona" },
  "teruel": { es: "Teruel", en: "Teruel" },
  "toledo": { es: "Toledo", en: "Toledo" },
  "valencia": { es: "Valencia/València", en: "Valencia/València" },
  "valladolid": { es: "Valladolid", en: "Valladolid" },
  "zamora": { es: "Zamora", en: "Zamora" },
  "zaragoza": { es: "Zaragoza", en: "Zaragoza" },
  "ceuta": { es: "Ceuta", en: "Ceuta" },
  "melilla": { es: "Melilla", en: "Melilla" },
};

export function provinceLabel(provinceId, locale = "es") {
  const label = PROVINCE_LABELS[provinceId];
  if (!label) return provinceId;
  return label[locale] ?? label.es;
}

export const PROVINCE_LABEL_IDS = Object.keys(PROVINCE_LABELS);

const PROVINCE_TO_REGION = new Map(
  SPAIN_REGIONS.flatMap((region) => region.provinces.map((province) => [province, region.id]))
);

export function regionIdForProvince(provinceId) {
  return PROVINCE_TO_REGION.get(provinceId) ?? null;
}

/** Comunidades autónomas de una lista de provincias, en orden y sin repetir. */
export function regionIdsForProvinces(provinceIds = []) {
  const ids = [];
  for (const provinceId of Array.isArray(provinceIds) ? provinceIds : []) {
    const regionId = regionIdForProvince(provinceId);
    if (regionId && !ids.includes(regionId)) ids.push(regionId);
  }
  return ids;
}

export function regionLabel(regionId, locale = "es") {
  const region = SPAIN_REGIONS.find((entry) => entry.id === regionId);
  if (!region) return regionId;
  return region[locale] ?? region.es;
}

/*
  URL de producción, no la del despliegue: se pega en un lector de feeds, que no puede entrar
  en tu `localhost` (y `npm run dev` ni siquiera genera los feeds).
*/
export const FEEDS_SITE_URL = "https://directory.communitybuilders.dev";

/**
 * Ruta de un feed de novedades (#350), relativa a la raíz del sitio. Es la única definición:
 * la usan el generador, el selector de la guía y el OPML de favoritas, y una ruta escrita a
 * mano en dos sitios deja a alguien suscrito a un 404.
 *
 * `scope`: `{ region }`, `{ province }`, `{ type }`, `{ community }` o nada (todo el directorio).
 * `scope.section`: `"agenda"` (próximos eventos) o `"cfp"` (convocatorias abiertas); sin ella,
 * las novedades del directorio.
 */
export const FEED_SECTIONS = ["agenda", "cfp"];

/**
 * Qué recortes publica cada sección (además del general). Lo leen el generador y el selector
 * de la guía: ofrecer un recorte que no se genera es suscribir a alguien a un 404.
 * - novedades: zona, provincia, tipo y comunidad;
 * - agenda: zona y provincia (un evento no tiene tipo de comunidad);
 * - CFP: zona; por provincia saldrían vacías casi todas, y quien propone charlas viaja.
 */
export const FEED_SCOPES = {
  news: ["region", "province", "type", "community"],
  agenda: ["region", "province"],
  cfp: ["region"],
};

export function feedSectionScope(section) {
  return section === "news" || !FEED_SCOPES[section] ? {} : { section };
}

export function feedPath(locale, scope = {}) {
  const base = FEED_SECTIONS.includes(scope.section) ? `feeds/${locale}/${scope.section}` : `feeds/${locale}`;
  if (scope.region) return `${base}/region/${scope.region}.xml`;
  if (scope.province) return `${base}/province/${scope.province}.xml`;
  if (scope.type) return `${base}/type/${scope.type}.xml`;
  if (scope.community !== undefined && scope.community !== null) return `${base}/community/${scope.community}.xml`;
  return `${base}/all.xml`;
}

/** URL absoluta de producción de un feed (ver `feedPath`). */
export function feedUrl(locale, scope = {}) {
  return `${FEEDS_SITE_URL}/${feedPath(locale, scope)}`;
}

/** URL del feed de novedades de una zona, o del directorio entero sin zona (#350). */
export function regionFeedUrl(locale, regionId = null) {
  return regionId && SPAIN_REGIONS.some((region) => region.id === regionId)
    ? feedUrl(locale, { region: regionId })
    : feedUrl(locale);
}

/**
 * Un recorte del selector (`"province:malaga"`, `"type:conference"`…) ajustado a lo que publica
 * otra sección: una provincia sin feed de CFP pasa a su comunidad autónoma, y lo que no tiene
 * equivalente (un tipo, en la agenda) vuelve a `all`. Nunca una URL que no existe.
 */
export function fitScopeToSection(value, section, all = "all") {
  const [kind, id] = String(value).split(":");
  const scopes = FEED_SCOPES[section] ?? [];
  if (value === all || scopes.includes(kind)) return value;
  if (kind === "province" && scopes.includes("region")) {
    const regionId = regionIdForProvince(id);
    if (regionId) return `region:${regionId}`;
  }
  return all;
}
