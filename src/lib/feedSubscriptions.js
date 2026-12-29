/**
 * Una lista de comunidades (las favoritas, o un `?ids=` que te han pasado) como OPML: el
 * formato con el que cualquier lector de feeds importa varias suscripciones de golpe (#350,
 * fase 3 de #602).
 *
 * Se genera **en el navegador** y se descarga: ningún servidor se entera de qué sigue cada
 * persona, mismo criterio que los favoritos y la analítica.
 *
 * Por comunidad van dos suscripciones, porque responden a cosas distintas:
 * - su feed en el directorio: si deja de estar activa, se fusiona o sale de él;
 * - su agenda (todas, si publica varios feeds OTE), como RSS del conversor de OTE (`buildFeedCalendarUrls`).
 *   El directorio no guarda eventos, así que lo que sigue a la comunidad es su propia agenda.
 */

import { getOteFeedUrls } from "./communityUrls.js";
import { buildFeedCalendarUrls } from "./eventCalendar.js";
import { FEEDS_SITE_URL, feedUrl } from "./spainRegions.js";

function escapeXml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function cleanName(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function outline({ text, xmlUrl, htmlUrl }) {
  const html = htmlUrl ? ` htmlUrl="${escapeXml(htmlUrl)}"` : "";
  return `      <outline type="rss" text="${escapeXml(text)}" title="${escapeXml(text)}" xmlUrl="${escapeXml(xmlUrl)}"${html}/>`;
}

/**
 * `communities`: registros con `id` (los que no lo tienen se omiten: su feed no existe).
 * `labels.agenda(name)`: título de la suscripción a la agenda; lo pone quien llama, porque
 * esto es lógica pura y no conoce i18next.
 */
export function buildCommunitiesOpml(communities = [], { locale = "es", title = "", labels = {}, slugify = (name) => name } = {}) {
  const agendaLabel = labels.agenda ?? ((name) => `${name} (agenda)`);
  const lines = [];

  for (const community of Array.isArray(communities) ? communities : []) {
    if (!Number.isInteger(community?.id)) continue;
    const name = cleanName(community.name);
    const htmlUrl = `${FEEDS_SITE_URL}/${locale}/?community=${slugify(name)}`;
    lines.push(outline({ text: name, xmlUrl: feedUrl(locale, { community: community.id }), htmlUrl }));

    // Todos los feeds OTE, no el primero: una ficha puede tener la agenda de su organización
    // vacía y la de su edición con el CFP abierto (DevBcn), y cuál trae algo cambia con el
    // tiempo. Con más de uno, el dominio es lo que los distingue en el lector.
    const oteFeeds = [...new Set(getOteFeedUrls(community.urls))];
    for (const oteFeed of oteFeeds) {
      const agenda = buildFeedCalendarUrls(oteFeed, { locale })?.rss;
      if (!agenda) continue;
      const text = oteFeeds.length > 1 ? `${agendaLabel(name)} (${hostOf(oteFeed)})` : agendaLabel(name);
      lines.push(outline({ text, xmlUrl: agenda, htmlUrl }));
    }
  }

  return `<?xml version="1.0" encoding="utf-8"?>
<opml version="2.0">
  <head>
    <title>${escapeXml(title)}</title>
  </head>
  <body>
    <outline text="${escapeXml(title)}" title="${escapeXml(title)}">
${lines.join("\n")}${lines.length ? "\n" : ""}    </outline>
  </body>
</opml>
`;
}

/**
 * Lo que ofrece el botón "Seguir" de la ficha: su feed en el directorio y, si publica feeds
 * OTE, cada agenda como RSS del conversor. Mismas suscripciones que el OPML, una a una.
 * Sin `id` no hay feed del directorio (la alta aún no tiene id); la agenda sí se puede seguir.
 * `host` sólo cuando hay varias agendas: es lo que las distingue.
 */
export function resolveFollowOptions(community, { locale = "es" } = {}) {
  const options = [];
  if (Number.isInteger(community?.id)) {
    options.push({ kind: "directory", url: feedUrl(locale, { community: community.id }) });
  }
  const oteFeeds = [...new Set(getOteFeedUrls(community?.urls))];
  for (const oteFeed of oteFeeds) {
    const rss = buildFeedCalendarUrls(oteFeed, { locale })?.rss;
    if (rss) options.push({ kind: "agenda", url: rss, host: oteFeeds.length > 1 ? hostOf(oteFeed) : null });
  }
  return options;
}
