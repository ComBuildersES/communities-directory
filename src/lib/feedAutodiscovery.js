/**
 * Los `<link rel="alternate">` que anuncian feeds a las extensiones y lectores (#350).
 *
 * `index.html` declara los dos generales (es y en) **estáticos**, porque un lector que
 * autodescubre desde el servidor no ejecuta JS. En el navegador se sustituyen por los que
 * tocan a lo que la persona está mirando: el idioma que lee, la ficha abierta (su feed, el de
 * su provincia y la agenda de su zona) y el tipo filtrado. Con los dos idiomas siempre y nada
 * más, la extensión ofrecía "Novedades" y "What's new" y escondía los otros 1.700 feeds.
 *
 * Pura: los títulos los pone quien llama, porque esto no conoce i18next.
 */

import { inferProvinceIdsFromLocations } from "./communityLocations.js";
import { feedUrl, regionIdForProvince } from "./spainRegions.js";

export const FEED_LINK_TYPE = "application/atom+xml";

/**
 * `labels`: `{ all, agenda, cfp, community(name), province(provinceId), agendaRegion(regionId),
 * type(typeId) }`, todas devolviendo el título del feed.
 * `community`: la ficha abierta, si hay; sin `id` no tiene feed (aún no está en master).
 * `communityTypes`: tipos válidos; un valor de la URL que no esté es un feed que no existe.
 */
export function resolveFeedLinks({ locale = "es", filters = {}, community = null, labels = {}, communityTypes = [] } = {}) {
  const links = [];
  const add = (scope, title) => {
    const href = feedUrl(locale, scope);
    if (title && !links.some((link) => link.href === href)) links.push({ href, title });
  };

  if (community && Number.isInteger(community.id)) {
    add({ community: community.id }, labels.community?.(community.name));
    // La principal: con varias sedes, una lista de provincias en el menú de la extensión es
    // ruido, y la ficha ya se sigue entera con su propio feed.
    const [provinceId] = inferProvinceIdsFromLocations(community.locations);
    if (provinceId) {
      add({ province: provinceId }, labels.province?.(provinceId));
      const regionId = regionIdForProvince(provinceId);
      if (regionId) add({ section: "agenda", region: regionId }, labels.agendaRegion?.(regionId));
    }
  }

  const types = Array.isArray(filters.communityType) ? filters.communityType : [];
  if (types.length === 1 && communityTypes.includes(types[0])) {
    add({ type: types[0] }, labels.type?.(types[0]));
  }

  add({}, labels.all);
  add({ section: "agenda" }, labels.agenda);
  add({ section: "cfp" }, labels.cfp);
  return links;
}

/**
 * Sustituye en `head` los enlaces de feeds (los estáticos incluidos) por `links`. Si ya son
 * los mismos no toca el DOM: re-renderizar no debe parpadear el `head` en cada filtro.
 */
export function syncFeedLinks(doc, links, locale) {
  const head = doc?.head;
  if (!head) return;
  const current = [...head.querySelectorAll(`link[rel="alternate"][type="${FEED_LINK_TYPE}"]`)];
  const same =
    current.length === links.length &&
    current.every((element, index) =>
      element.getAttribute("href") === links[index].href && element.getAttribute("title") === links[index].title);
  if (same) return;

  current.forEach((element) => element.remove());
  for (const link of links) {
    const element = doc.createElement("link");
    element.setAttribute("rel", "alternate");
    element.setAttribute("type", FEED_LINK_TYPE);
    element.setAttribute("hreflang", locale);
    element.setAttribute("title", link.title);
    element.setAttribute("href", link.href);
    head.appendChild(element);
  }
}
