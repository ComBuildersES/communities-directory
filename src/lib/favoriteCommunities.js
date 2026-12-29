/**
 * Comunidades favoritas (issue #602): quien explora el directorio guarda las que le
 * interesan para contactarlas más adelante o seguirlas.
 *
 * - Viven **solo en el navegador** (`localStorage`). No hay cuentas, y mandarlas a ningún
 *   sitio sería contarle a un tercero qué comunidades le interesan a alguien.
 * - Se guardan por **`id`**, no por slug: el slug cambia al renombrar la comunidad, y un
 *   favorito que se pierde en silencio por una corrección de nombre es peor que no tenerlo.
 * - La lista se ve con el filtro `id` (`?ids=33,145`). Es la misma URL que se comparte, así
 *   que el enlace es a la vez la copia de seguridad, la forma de pasarla a otro dispositivo
 *   y la de mandársela a otra persona. Abrirlo filtra, pero **no toca** los favoritos de
 *   quien lo abre.
 */

export const FAVORITES_STORAGE_KEY = "directory-favorite-communities";
const FAVORITES_VERSION = 1;

function toId(value) {
  const id = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** Lista limpia de ids: enteros positivos, sin duplicados, en el orden en que llegaron. */
export function normalizeFavoriteIds(values) {
  if (!Array.isArray(values)) return [];
  const ids = [];
  for (const value of values) {
    const id = toId(value);
    if (id !== null && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/**
 * Lee lo guardado. Ante un valor ilegible devuelve `[]` en vez de romper: lo peor que
 * puede pasar es perder la lista, no la página.
 */
export function parseFavorites(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return normalizeFavoriteIds(Array.isArray(parsed) ? parsed : parsed?.ids);
  } catch {
    return [];
  }
}

export function serializeFavorites(ids) {
  return JSON.stringify({ version: FAVORITES_VERSION, ids: normalizeFavoriteIds(ids) });
}

export function isFavorite(ids, id) {
  const normalized = toId(id);
  return normalized !== null && ids.includes(normalized);
}

/**
 * Añade o quita. La última guardada va al principio: es la que la persona tiene en la
 * cabeza. Una comunidad sin `id` (alta aún sin publicar) no se puede guardar.
 */
export function toggleFavorite(ids, id) {
  const normalized = toId(id);
  if (normalized === null) return ids;
  return ids.includes(normalized)
    ? ids.filter((item) => item !== normalized)
    : [normalized, ...ids];
}

/**
 * Filtros con los que se enseña una lista. **Sin `status`**: con el default `active`, una
 * favorita que ha dejado de organizar cosas desaparecería de la lista justo cuando ese
 * cambio es lo que la persona querría ver.
 */
export function buildFavoritesFilters(ids) {
  return { id: normalizeFavoriteIds(ids).map(String) };
}
