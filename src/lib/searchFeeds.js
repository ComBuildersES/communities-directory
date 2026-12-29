/**
 * "Seguir esta búsqueda" (#350): qué feeds publicados equivalen a lo que se está mirando.
 *
 * Los feeds sólo recortan por **tipo** y por **zona**, así que sólo esas dos cosas cuentan.
 * Si no hay ninguna, no se ofrece nada: un "seguir" que no sigue lo que estás viendo es peor
 * que no ofrecerlo. Si hay más filtros (temáticas, público, formato…), se ofrece igual pero
 * se dice en voz alta que el feed es más amplio (`isBroader`): quien filtra Python en Málaga
 * va a recibir todas las novedades de Málaga, y tiene que saberlo antes de suscribirse.
 *
 * La zona sale de **los pins visibles en el mapa**, no del rectángulo: un extent se come las
 * provincias vecinas, y lo que dice dónde está mirando alguien es lo que tiene en pantalla.
 * Una provincia si todos caen en ella; su comunidad autónoma si caen en varias de la misma;
 * nada si cruzan comunidades (la vista de España entera, por ejemplo).
 */

import { feedUrl, regionIdForProvince } from "./spainRegions.js";
import { getActiveFilterEntries } from "./directoryActiveFilters.js";

/** Zona común a unas provincias: `{ province }`, `{ region }` o `null`. */
export function resolveZoneFromProvinces(provinceIds = []) {
  const unique = [...new Set((provinceIds ?? []).filter(Boolean))];
  if (unique.length === 0) return null;
  if (unique.length === 1) return { province: unique[0] };
  const regions = new Set(unique.map((id) => regionIdForProvince(id)));
  if (regions.size === 1 && !regions.has(null) && !regions.has(undefined)) return { region: [...regions][0] };
  return null;
}

// Filtros que un feed sí recoge; los demás hacen que el feed sea más amplio que la búsqueda.
const FEED_FILTER_KEYS = new Set(["communityType", "status"]);

/**
 * `zoneProvinceIds`: provincias de los pins visibles en el mapa, o `null` fuera del mapa.
 * Devuelve `{ options: [{ kind, scope, url }], isBroader }`; `kind` es `type`, `zone` o
 * `agenda` (la agenda de la zona, que es lo que más se quiere seguir de un sitio).
 */
export function resolveSearchFeeds({ locale = "es", filters = {}, communityTypes = [], zoneProvinceIds = null } = {}) {
  const options = [];
  const types = Array.isArray(filters.communityType) ? filters.communityType : [];
  const type = types.length === 1 && communityTypes.includes(types[0]) ? types[0] : null;
  const zone = zoneProvinceIds ? resolveZoneFromProvinces(zoneProvinceIds) : null;

  if (zone) {
    options.push({ kind: "zone", scope: zone, url: feedUrl(locale, zone) });
    options.push({ kind: "agenda", scope: zone, url: feedUrl(locale, { section: "agenda", ...zone }) });
  }
  if (type) options.push({ kind: "type", scope: { type }, url: feedUrl(locale, { type }) });

  // Un feed por zona no sabe de tipos ni al revés: con los dos, cada uno es más amplio.
  const otherFilters = getActiveFilterEntries(filters, false)
    .some(([key]) => !FEED_FILTER_KEYS.has(key) || (key === "communityType" && !type));
  const isBroader = options.length > 0 && (otherFilters || Boolean(zone && type));
  return { options, isBroader };
}
