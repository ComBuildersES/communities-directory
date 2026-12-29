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
const FEEDS_SITE_URL = "https://directory.communitybuilders.dev";

/** URL del feed de novedades de una zona, o del directorio entero sin zona (#350). */
export function regionFeedUrl(locale, regionId = null) {
  return regionId && SPAIN_REGIONS.some((region) => region.id === regionId)
    ? `${FEEDS_SITE_URL}/feeds/${locale}/region/${regionId}.xml`
    : `${FEEDS_SITE_URL}/feeds/${locale}/all.xml`;
}
