/**
 * Feeds Atom de novedades del directorio (#350): `public/feeds/<locale>/all.xml` y uno por
 * comunidad autónoma en `public/feeds/<locale>/region/<id>.xml`. Generados, gitignorados.
 *
 * Los hechos salen del historial de git (`scripts/lib/community-events.js`): el directorio
 * no guarda cuándo pasó nada, y el git sí. Por eso el build de `deploy.yml` hace checkout con
 * `fetch-depth: 0`; en un clon superficial el feed sale corto, no roto.
 *
 * Se recorre solo la **primera línea de padres** de master: la fecha de una entrada es cuando
 * el cambio se publicó, no cuando alguien lo commiteó en su rama.
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { execFileSync } from 'node:child_process';

import { readCommunities, slugifyCommunityName } from './lib/communities-store.js';
import { readCommunitiesAtRef, readJsonSpecs } from './lib/communities-git.js';
import {
  DELETED_PREFIX,
  SOURCE_PREFIX,
  collectCommunityEvents,
  sortEventsNewestFirst,
} from './lib/community-events.js';
import { getDisplayLocationNames, inferProvinceIdsFromLocations } from '../src/lib/communityLocations.js';
import { resolveShortDescription } from '../src/lib/localizedText.js';
import {
  PROVINCE_LABEL_IDS,
  SPAIN_REGIONS,
  feedPath,
  provinceLabel,
  regionIdsForProvinces,
  regionLabel,
} from '../src/lib/spainRegions.js';
import { COMMUNITY_TYPE_OPTIONS } from '../src/lib/communitySubmission.js';
import { getOteFeedUrls } from '../src/lib/communityUrls.js';
import { resolveOteText } from '../src/lib/oteText.js';
import {
  agendaEntryId,
  collectAgendaEvents,
  formatEventWhen,
  formatEventWhere,
  parsePublishedDates,
  resolveAgendaDates,
} from './lib/ote-agenda.js';
import {
  CONFERENCE_CALENDAR_JSON_PATH,
  HOLIDAYS_SOURCE,
  buildConferenceCalendarJson,
  collectConferenceEditions,
  conferenceCoverage,
  holidayYears,
} from './lib/conference-calendar.js';
import { SITE_URL } from './generate-llm-artifacts.js';
import { resolveHistorySince } from '../src/lib/directoryHistory.js';

export const FEEDS_DIR = 'public/feeds';
export const FEED_LOCALES = ['es', 'en'];
export const MAX_ENTRIES = 50;
/** La agenda de toda España pasa de 50 eventos por venir; recortarla dejaría fuera los lejanos. */
export const MAX_AGENDA_ENTRIES = 200;
const FETCH_TIMEOUT_MS = 10_000;
const FETCH_CONCURRENCY = 8;
/** Zona del directorio para decidir qué día es "hoy" al filtrar eventos pasados. */
const DIRECTORY_TIME_ZONE = 'Europe/Madrid';
/** Ventana del historial. Más atrás no es novedad, y recorrerlo alarga el build. */
const HISTORY_SINCE = '18 months ago';
/** Fecha de un feed sin entradas: fija, para que el fichero no cambie en cada build. */
const EMPTY_FEED_UPDATED = '2026-11-05T00:00:00.000Z';

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return fallback;
  }
}

function lookup(messages, key) {
  return key.split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), messages);
}

export function interpolate(template = '', values = {}) {
  return String(template).replace(/\{\{\s*(\w+)\s*\}\}/g, (_, name) => values[name] ?? '');
}

export function escapeXml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export { feedPath };
export const EVENTS_JSON_PATH = 'feeds/events.json';

/** Comunidades autónomas de todas las sedes de la comunidad. */
export function communityRegionIds(community) {
  return regionIdsForProvinces(communityProvinceIds(community));
}

export function communityProvinceIds(community) {
  return inferProvinceIdsFromLocations(community?.locations);
}

function cleanName(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

// ---------------------------------------------------------------------------
// Git
// ---------------------------------------------------------------------------

function git(args) {
  return execFileSync('git', args, { encoding: 'utf-8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

/** `[{ hash, parent, date, changes }]` del más antiguo al más reciente. */
export function parseFirstParentLog(output = '') {
  return output
    .split('\x1e')
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const [header, ...lines] = block.split('\n');
      const [hash, parents = '', date] = header.split('\t');
      const changes = lines
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [status, filePath] = line.split('\t');
          return { status: status.charAt(0), path: filePath };
        })
        .filter((change) => ['A', 'M', 'D'].includes(change.status) && change.path?.endsWith('.json'));
      return { hash, parent: parents.split(' ')[0] || null, date: new Date(date).toISOString(), changes };
    })
    .filter((commit) => commit.parent && commit.changes.length > 0)
    .reverse();
}

export function readCommitsFromGit({ since = HISTORY_SINCE } = {}) {
  let output;
  try {
    output = git([
      'log',
      'HEAD',
      '--first-parent',
      '--diff-merges=first-parent',
      '--no-renames',
      '--name-status',
      `--since=${since}`,
      '--format=%x1e%H%x09%P%x09%cI',
      '--',
      SOURCE_PREFIX,
      DELETED_PREFIX,
    ]);
  } catch (error) {
    console.warn(`⚠ No se pudo leer el historial de git (${error.message.split('\n')[0]}): feeds sin entradas.`);
    return [];
  }

  const commits = parseFirstParentLog(output);

  // Todas las versiones de todos los ficheros tocados, en una sola llamada a git.
  const specs = [];
  for (const commit of commits) {
    for (const change of commit.changes) {
      if (change.status !== 'A') specs.push(`${commit.parent}:${change.path}`);
      if (change.status !== 'D') specs.push(`${commit.hash}:${change.path}`);
    }
  }
  const records = readJsonSpecs(specs);

  let cursor = 0;
  return commits.map((commit) => {
    const before = new Map();
    const after = new Map();
    for (const change of commit.changes) {
      if (change.status !== 'A') before.set(change.path, records[cursor++]);
      if (change.status !== 'D') after.set(change.path, records[cursor++]);
    }
    let parentIds = null;
    const parentHasId = (id) => {
      if (!parentIds) parentIds = new Set((readCommunitiesAtRef(commit.parent) ?? []).map((entry) => entry?.id));
      return parentIds.has(id);
    };
    return { ...commit, before, after, parentHasId };
  });
}

// ---------------------------------------------------------------------------
// Entradas
// ---------------------------------------------------------------------------

/**
 * La ficha con la que se pinta un hecho: la **actual** si sigue en el directorio (está más
 * completa que el día del alta, y su slug es el que resuelve), y si no, la de aquel momento.
 */
export function resolveEventCommunity(event, { byId, bySlug }) {
  if (event.type === 'deleted') return event.record;
  return (Number.isInteger(event.id) && byId.get(event.id)) || bySlug.get(event.slug) || event.record;
}

function identityLine(community, { messages }) {
  const parts = [];
  const type = lookup(messages, `communityType.${community.communityType}`);
  if (type && community.communityType !== 'unknown') parts.push(type);
  if (community.eventFormat && community.eventFormat !== 'unknown') {
    const format = lookup(messages, `eventFormat.${community.eventFormat}`);
    if (format) parts.push(format);
  }
  const places = getDisplayLocationNames(community);
  if (places.length > 0) parts.push(places.join(', '));
  return parts.join(' · ');
}

export function buildEntry(event, { locale, messages, tagLabels, byId, bySlug }) {
  const community = resolveEventCommunity(event, { byId, bySlug });
  // Hay nombres con saltos de línea en la fuente; en un título de feed se leen como basura.
  const name = cleanName(community?.name ?? event.record?.name ?? event.slug);
  const t = (key, values) => interpolate(lookup(messages, `feeds.${key}`) ?? key, values);

  let title;
  if (event.type === 'merged') {
    const target = byId.get(event.record?.mergedIntoId);
    title = target ? t('entry.mergedInto', { name, target: cleanName(target.name) }) : t('entry.merged', { name });
  } else {
    title = t(`entry.${event.type}`, { name });
  }

  const isListed = event.type !== 'deleted';
  const link = isListed
    ? `${SITE_URL}/${locale}/?community=${slugifyCommunityName(name)}`
    : `${SITE_URL}/${locale}/`;

  const paragraphs = [];
  const summaryParts = [];

  const identity = identityLine(community ?? {}, { messages });
  if (identity) {
    paragraphs.push(`<p>${escapeXml(identity)}</p>`);
    summaryParts.push(identity);
  }

  if (event.type === 'deleted') {
    const reason = event.tombstone?.removalReason?.trim();
    if (reason) {
      const text = t('reason', { reason });
      paragraphs.push(`<p>${escapeXml(text)}</p>`);
      summaryParts.push(text);
    }
  } else {
    const description = resolveShortDescription(community, locale);
    if (description.text) {
      const langAttr = description.lang && description.lang !== locale ? ` lang="${escapeXml(description.lang)}"` : '';
      paragraphs.push(`<p${langAttr}>${escapeXml(description.text)}</p>`);
      summaryParts.push(description.text);
    }
    const tags = (community?.tags ?? []).map((id) => tagLabels.get(id)).filter(Boolean).slice(0, 8);
    if (tags.length > 0) {
      paragraphs.push(`<p>${escapeXml(t('topics', { topics: tags.join(', ') }))}</p>`);
    }
    if (event.type === 'merged') {
      const target = byId.get(event.record?.mergedIntoId);
      if (target) {
        const targetUrl = `${SITE_URL}/${locale}/?community=${slugifyCommunityName(target.name)}`;
        paragraphs.push(`<p><a href="${escapeXml(targetUrl)}">${escapeXml(t('seeTarget', { target: target.name }))}</a></p>`);
      }
    }
    paragraphs.push(`<p><a href="${escapeXml(link)}">${escapeXml(t('seeCommunity'))}</a></p>`);
  }

  return {
    guid: event.guid,
    date: event.date,
    type: event.type,
    title,
    link,
    summary: summaryParts.join(' — '),
    content: paragraphs.join(''),
    communityId: Number.isInteger(community?.id) ? community.id : event.id,
    communityName: name,
    communityType: community?.communityType ?? null,
    provinceIds: communityProvinceIds(community),
    regionIds: communityRegionIds(community),
  };
}

/**
 * Los mismos hechos en JSON, sin idioma (#350): lo que lee un bot o una integración (#603,
 * #604) sin tener que interpretar XML ni texto ya redactado. Los campos de la comunidad son
 * los que hacen falta para **filtrar** (zona, tipo, temáticas), no la ficha entera, que ya
 * está en `communities.json`.
 */
export function buildEventsJson(events, { byId, bySlug, now = new Date() }) {
  const sorted = sortEventsNewestFirst(events);
  const items = sorted.map((event) => {
    const community = resolveEventCommunity(event, { byId, bySlug }) ?? {};
    const name = cleanName(community.name ?? event.slug);
    const listed = event.type !== 'deleted';
    const target = event.type === 'merged' ? byId.get(event.record?.mergedIntoId) : null;
    return {
      id: event.guid,
      type: event.type,
      date: event.date,
      community: {
        id: Number.isInteger(community.id) ? community.id : event.id,
        slug: slugifyCommunityName(name),
        name,
        url: listed ? `${SITE_URL}/es/?community=${slugifyCommunityName(name)}` : null,
        status: community.status ?? null,
        communityType: community.communityType ?? null,
        eventFormat: community.eventFormat ?? null,
        geographicScope: community.geographicScope ?? null,
        locations: getDisplayLocationNames(community),
        provinceIds: communityProvinceIds(community),
        regionIds: communityRegionIds(community),
        tags: Array.isArray(community.tags) ? community.tags : [],
      },
      mergedInto: target ? { id: target.id, name: cleanName(target.name) } : null,
      removalReason: event.type === 'deleted' ? event.tombstone?.removalReason?.trim() || null : null,
    };
  });
  return {
    version: 1,
    license: 'CC BY 4.0',
    updated: items[0]?.date ?? EMPTY_FEED_UPDATED,
    // Desde cuándo están todos los hechos: antes del corte (#437) no hay historia por
    // comunidad. Sin esto, quien lea el fichero toma el primer hecho por el principio.
    historySince: resolveHistorySince(now),
    description:
      'What changed in the directory: communities joining (added), going inactive, merging, becoming active again (reactivated) or leaving it (deleted). Corrections to existing records are not included. Same facts as the Atom feeds under /feeds/.',
    events: items,
  };
}

export const AGENDA_JSON_PATH = 'feeds/agenda.json';

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

/**
 * Lo que la vista necesita del evento OTE (#605): pintarlo, **añadirlo al calendario** con las
 * mismas funciones que la ficha (`eventCalendar.js`: zona horaria, descripción, ubicación con
 * `geo`, organizadores, etiquetas, CFP) y sacar sus **fechas clave** (apertura y cierre del
 * CFP, fin de una tarifa de entrada).
 *
 * Se queda fuera lo pesado que la vista no usa (programa, ponentes, imágenes, precios): está
 * en el feed de la fuente, que es a donde se manda a quien quiera el detalle.
 */
function pickOteEvent(event) {
  const field = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);
  const translations = {};
  for (const [tag, value] of Object.entries(event?.translations ?? {})) {
    const entry = {};
    for (const key of ['name', 'description']) if (field(value?.[key])) entry[key] = field(value[key]);
    if (Object.keys(entry).length > 0) translations[tag] = entry;
  }
  const address = event?.location?.address ?? {};
  const geo = event?.location?.geo;
  // Misma forma que OTE, para que la vista use las funciones de la ficha (`formatEventWhere`).
  const location = {
    venue: field(event?.location?.venue),
    address: {
      street: field(address.street),
      locality: field(address.locality),
      region: field(address.region),
      country: field(address.country),
    },
    ...(Number.isFinite(geo?.lat) && Number.isFinite(geo?.lon) ? { geo: { lat: geo.lat, lon: geo.lon } } : {}),
  };
  const cfp = event?.cfp && field(event.cfp.url)
    ? {
        url: field(event.cfp.url),
        opensAt: field(event.cfp.opensAt),
        closesAt: field(event.cfp.closesAt),
        ...(typeof event.cfp.coversTravel === 'boolean' ? { coversTravel: event.cfp.coversTravel } : {}),
        ...(typeof event.cfp.coversAccommodation === 'boolean' ? { coversAccommodation: event.cfp.coversAccommodation } : {}),
      }
    : null;
  const offers = (Array.isArray(event?.offers) ? event.offers : [])
    .filter((offer) => field(offer?.closesAt))
    .map((offer) => ({ name: field(offer.name), closesAt: field(offer.closesAt), url: field(offer.url) }));
  const organizers = (Array.isArray(event?.organizers) ? event.organizers : [])
    .filter((organizer) => field(organizer?.name))
    .map((organizer) => ({ name: field(organizer.name), url: field(organizer.url) }));
  return {
    name: cleanName(event.name),
    description: field(event.description),
    textLanguage: field(event.textLanguage),
    ...(Object.keys(translations).length > 0 ? { translations } : {}),
    startDate: event.startDate ?? null,
    endDate: event.endDate ?? null,
    timezone: field(event.timezone),
    status: field(event.status),
    attendanceMode: field(event.attendanceMode),
    location,
    url: field(event.url),
    updatedAt: field(event.updatedAt),
    ...(organizers.length > 0 ? { organizers } : {}),
    ...(Array.isArray(event.tags) && event.tags.length > 0 ? { tags: event.tags.filter((tag) => typeof tag === 'string') } : {}),
    ...(cfp ? { cfpDetails: cfp } : {}),
    ...(offers.length > 0 ? { offers } : {}),
  };
}

/**
 * La agenda agregada en JSON (#605), para la vista de Novedades: el Atom ya lleva el texto
 * redactado en un idioma, y la vista necesita los datos para pintarlos y, sobre todo, la
 * **fuente** de cada evento (feed, dominio y comunidad), que se enseña con el mismo peso que
 * el nombre. Qué está por venir y qué CFP sigue abierto ya lo decidió `collectAgendaEvents`
 * con las funciones de la ficha: la vista no vuelve a decidirlo.
 *
 * `generatedAt` es cuándo se leyeron los feeds (el build diario), que es lo que dice "hace 3 h"
 * en la cabecera de actividad. `published` es la misma fecha de aparición que el Atom.
 */
export function buildAgendaJson(agendaItems = [], { previous = new Map(), now = new Date() } = {}) {
  const events = agendaItems.map((item) => {
    const id = agendaEntryId(item);
    const { published } = resolveAgendaDates(id, item, { previous, now });
    return {
      id,
      published,
      ...pickOteEvent(item.event),
      source: {
        feedUrl: item.feedUrl,
        domain: hostOf(item.feedUrl),
        communities: item.communities.map((community) => {
          const name = cleanName(community.name);
          return { id: Number.isInteger(community.id) ? community.id : null, slug: slugifyCommunityName(name), name };
        }),
      },
      provinceIds: item.provinceIds,
      regionIds: regionsOfProvinces(item.provinceIds),
      cfp: item.cfp ? { url: item.cfp.url, state: item.cfp.state, at: item.cfp.at ? item.cfp.at.toISOString() : null } : null,
    };
  });
  return {
    version: 1,
    license: 'CC BY 4.0',
    generatedAt: now.toISOString(),
    description:
      'Upcoming events published by the communities themselves in their Open Tech Events feeds, read once a day. The directory does not store events: each one names its source feed, which is the place to follow it. Same events as the Atom feeds under /feeds/<es|en>/agenda/.',
    events,
  };
}

function formatDay(date, locale) {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: DIRECTORY_TIME_ZONE }).format(date);
}

function agendaParts(item, { locale, messages }) {
  const t = (key, values) => interpolate(lookup(messages, `feeds.${key}`) ?? key, values);
  const { event } = item;
  const name = cleanName(resolveOteText(event, 'name', locale).value ?? event.name);
  const when = formatEventWhen(event, locale);
  const where = formatEventWhere(event, { onlineLabel: t('agenda.online') });
  const communityNames = item.communities.map((community) => cleanName(community.name));
  const eventUrl = typeof event.url === 'string' && event.url.trim() ? event.url.trim() : null;
  const firstCommunity = item.communities[0];
  const communityUrl = `${SITE_URL}/${locale}/?community=${slugifyCommunityName(firstCommunity.name)}`;
  return { t, event, name, when, where, communityNames, eventUrl, communityUrl };
}

function cfpLine(cfp, { t, locale }) {
  if (!cfp) return null;
  if (cfp.state === 'open') return t('agenda.cfpOpen', { date: formatDay(cfp.at, locale) });
  if (cfp.state === 'opens') return t('agenda.cfpOpens', { date: formatDay(cfp.at, locale) });
  return t('agenda.cfpUndated');
}

const regionsOfProvinces = (provinceIds) => regionIdsForProvinces(provinceIds);

export function buildAgendaEntry(item, { locale, messages, previous, now }) {
  const { t, event, name, when, where, communityNames, eventUrl, communityUrl } = agendaParts(item, { locale, messages });
  const facts = [when, where].filter(Boolean).join(' · ');
  const announced = t('agenda.announcedBy', { communities: communityNames.join(', ') });
  const description = resolveOteText(event, 'description', locale);
  const cfp = cfpLine(item.cfp, { t, locale });

  const paragraphs = [`<p>${escapeXml(facts)}</p>`, `<p>${escapeXml(announced)}</p>`];
  if (description.value) {
    const langAttr = description.lang && description.lang.split('-')[0] !== locale ? ` lang="${escapeXml(description.lang)}"` : '';
    paragraphs.push(`<p${langAttr}>${escapeXml(description.value)}</p>`);
  }
  if (cfp) paragraphs.push(`<p><a href="${escapeXml(item.cfp.url)}">${escapeXml(cfp)}</a></p>`);
  const links = [];
  if (eventUrl) links.push(`<a href="${escapeXml(eventUrl)}">${escapeXml(t('agenda.seeEvent'))}</a>`);
  links.push(`<a href="${escapeXml(communityUrl)}">${escapeXml(t('agenda.seeCommunity', { community: communityNames[0] }))}</a>`);
  paragraphs.push(`<p>${links.join(' · ')}</p>`);

  const guid = agendaEntryId(item);
  const { published, updated } = resolveAgendaDates(guid, item, { previous, now });
  return {
    guid,
    published,
    date: updated,
    type: 'event',
    title: [name, when].filter(Boolean).join(' · '),
    link: eventUrl ?? communityUrl,
    summary: [facts, announced, cfp].filter(Boolean).join(' — '),
    content: paragraphs.join(''),
    provinceIds: item.provinceIds,
    regionIds: regionsOfProvinces(item.provinceIds),
  };
}

export function buildCfpEntry(item, { locale, messages, previous, now }) {
  const { t, name, when, where, communityNames, communityUrl } = agendaParts(item, { locale, messages });
  const cfp = cfpLine(item.cfp, { t, locale });
  const facts = [when, where].filter(Boolean).join(' · ');
  const announced = t('agenda.announcedBy', { communities: communityNames.join(', ') });
  // Otro id que el del evento: es otra entrada (la convocatoria), aunque hable del mismo.
  const guid = `${agendaEntryId(item)}#cfp`;
  const { published, updated } = resolveAgendaDates(guid, item, { previous, now });
  return {
    guid,
    published,
    date: updated,
    type: 'cfp',
    title: t('agenda.cfpTitle', { name }),
    link: item.cfp.url,
    summary: [cfp, facts, announced].filter(Boolean).join(' — '),
    content: [
      `<p><a href="${escapeXml(item.cfp.url)}">${escapeXml(cfp)}</a></p>`,
      `<p>${escapeXml(facts)}</p>`,
      `<p>${escapeXml(announced)}</p>`,
      `<p><a href="${escapeXml(communityUrl)}">${escapeXml(t('agenda.seeCommunity', { community: communityNames[0] }))}</a></p>`,
    ].join(''),
    deadline: item.cfp.state === 'open' ? item.cfp.at.toISOString() : null,
    provinceIds: item.provinceIds,
    regionIds: regionsOfProvinces(item.provinceIds),
  };
}

// ---------------------------------------------------------------------------
// Lectura de los feeds OTE (red)
// ---------------------------------------------------------------------------

/** `YYYY-MM-DD` de hoy en la zona del directorio. */
export function todayInDirectoryZone(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: DIRECTORY_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

async function fetchJson(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { Accept: 'application/ote+json, application/json', 'User-Agent': 'communities-directory-feeds' },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/**
 * Lee los feeds OTE de las comunidades. Un feed caído o lento no tumba el build ni a los
 * demás (`allSettled`, con tiempo límite): la agenda sale sin sus eventos, nada más.
 */
/**
 * Festivos por año (`HOLIDAYS_SOURCE`). Un año que no se puede leer queda a `null` y el panel
 * avisa de que faltan: un año sin datos no se pinta como un año sin festivos.
 */
export async function readHolidays(years = [], { fetcher = fetchJson } = {}) {
  const results = await Promise.allSettled(years.map((year) => fetcher(HOLIDAYS_SOURCE.apiUrl(year))));
  return Object.fromEntries(years.map((year, index) => [year, results[index].status === 'fulfilled' ? results[index].value : null]));
}

/**
 * Fechas de aparición de la agenda ya publicada (ver `resolveAgendaDates`). Si no se puede
 * leer (primer deploy, sin red) se sigue sin ellas: lo peor es que los eventos salgan como
 * nuevos una vez.
 */
export async function readPreviousAgendaDates({ fetchText = defaultFetchText } = {}) {
  const dates = new Map();
  for (const relative of [feedPath('es', { section: 'agenda' }), feedPath('es', { section: 'cfp' })]) {
    try {
      for (const [id, published] of parsePublishedDates(await fetchText(`${SITE_URL}/${relative}`))) dates.set(id, published);
    } catch {
      // sin memoria para este feed
    }
  }
  return dates;
}

async function defaultFetchText(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { 'User-Agent': 'communities-directory-feeds' } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

export async function readOteSources(communities, { fetcher = fetchJson } = {}) {
  const jobs = [];
  for (const community of communities) {
    if (community.status === 'merged') continue;
    const provinceIds = communityProvinceIds(community);
    for (const feedUrl of new Set(getOteFeedUrls(community.urls))) jobs.push({ community, provinceIds, feedUrl });
  }

  const sources = [];
  const failures = [];
  for (let index = 0; index < jobs.length; index += FETCH_CONCURRENCY) {
    const batch = jobs.slice(index, index + FETCH_CONCURRENCY);
    const results = await Promise.allSettled(batch.map((job) => fetcher(job.feedUrl)));
    results.forEach((result, offset) => {
      const job = batch[offset];
      if (result.status === 'fulfilled') sources.push({ ...job, feed: result.value });
      else failures.push({ feedUrl: job.feedUrl, reason: result.reason?.message ?? String(result.reason) });
    });
  }
  return { sources, failures, total: jobs.length };
}

export function buildAtomFeed({ locale, title, subtitle, selfPath, alternateUrl, entries }) {
  // La más reciente, no la primera: la agenda va ordenada por fecha del evento, no de cambio.
  const updated = entries.reduce((latest, entry) => (entry.date > latest ? entry.date : latest), '') || EMPTY_FEED_UPDATED;
  const body = entries
    .map(
      (entry) => `  <entry>
    <id>${escapeXml(entry.guid)}</id>
    <title>${escapeXml(entry.title)}</title>
    <link rel="alternate" type="text/html" href="${escapeXml(entry.link)}"/>
    <published>${entry.published ?? entry.date}</published>
    <updated>${entry.date}</updated>
    <category term="${escapeXml(entry.type)}"/>
    <summary type="text">${escapeXml(entry.summary)}</summary>
    <content type="html">${escapeXml(entry.content)}</content>
  </entry>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${locale}">
  <id>tag:directory.communitybuilders.dev,2026:${selfPath.replace(/\.xml$/, '')}</id>
  <title>${escapeXml(title)}</title>
  <subtitle>${escapeXml(subtitle)}</subtitle>
  <link rel="self" type="application/atom+xml" href="${SITE_URL}/${selfPath}"/>
  <link rel="alternate" type="text/html" href="${escapeXml(alternateUrl)}"/>
  <updated>${updated}</updated>
  <author><name>Community Builders</name><uri>${SITE_URL}/</uri></author>
  <icon>${SITE_URL}/cb-logo.svg</icon>
  <rights>CC BY 4.0</rights>
${body}${body ? '\n' : ''}</feed>
`;
}

/** `{ ruta → contenido }` de todos los feeds. Puro: recibe los hechos ya leídos del git. */
export function buildFeeds(events, { communities = [], localeMessages = {}, tagLabelsByLocale = {}, agendaItems = null, previousAgendaDates = new Map(), now = new Date() } = {}) {
  const byId = new Map();
  const bySlug = new Map();
  for (const community of communities) {
    if (Number.isInteger(community.id)) byId.set(community.id, community);
    bySlug.set(slugifyCommunityName(community.name), community);
  }

  const sorted = sortEventsNewestFirst(events);
  const outputs = {};

  for (const locale of FEED_LOCALES) {
    const messages = localeMessages[locale] ?? {};
    const tagLabels = tagLabelsByLocale[locale] ?? new Map();
    const t = (key, values) => interpolate(lookup(messages, `feeds.${key}`) ?? key, values);
    const entries = sorted.map((event) => buildEntry(event, { locale, messages, tagLabels, byId, bySlug }));
    const subtitle = t('subtitle');
    const home = `${SITE_URL}/${locale}/`;

    const emit = (scope, title, selected, { subtitle: ownSubtitle = subtitle, alternateUrl = home } = {}) => {
      const selfPath = feedPath(locale, scope);
      outputs[selfPath] = buildAtomFeed({
        locale,
        title,
        subtitle: ownSubtitle,
        selfPath,
        alternateUrl,
        entries: selected.slice(0, MAX_ENTRIES),
      });
    };

    emit({}, t('title.all'), entries);

    for (const region of SPAIN_REGIONS) {
      emit(
        { region: region.id },
        t('title.region', { region: regionLabel(region.id, locale) }),
        entries.filter((entry) => entry.regionIds.includes(region.id))
      );
    }

    // Una por provincia **aunque hoy no tenga nada**: así se puede suscribir quien está en
    // Soria antes de que haya novedades, y el feed le llegará el día que las haya.
    for (const provinceId of PROVINCE_LABEL_IDS) {
      emit(
        { province: provinceId },
        t('title.region', { region: provinceLabel(provinceId, locale) }),
        entries.filter((entry) => entry.provinceIds.includes(provinceId))
      );
    }

    for (const type of COMMUNITY_TYPE_OPTIONS) {
      emit(
        { type },
        t('title.type', { type: lookup(messages, `communityType.${type}`) ?? type }),
        entries.filter((entry) => entry.communityType === type)
      );
    }

    // Una por comunidad, también vacía: es lo que exporta el OPML de favoritas (#602), y una
    // comunidad sin novedades hoy puede tenerlas mañana. Las que salieron del directorio
    // conservan la suya para que quien la seguía se entere de la baja, no de un 404.
    const communityIds = new Set([...byId.keys()]);
    for (const entry of entries) if (Number.isInteger(entry.communityId)) communityIds.add(entry.communityId);
    for (const id of [...communityIds].sort((a, b) => a - b)) {
      const own = entries.filter((entry) => entry.communityId === id);
      const current = byId.get(id);
      const name = cleanName(current?.name ?? own[0]?.communityName ?? String(id));
      emit({ community: id }, t('title.community', { name }), own, {
        subtitle: t('subtitleCommunity'),
        alternateUrl: current ? `${SITE_URL}/${locale}/?community=${slugifyCommunityName(name)}` : home,
      });
    }

    // Agenda y CFP: sólo si se leyeron los feeds OTE. Con `null` (build sin red) no se escribe
    // nada, en vez de publicar una agenda vacía que diría "no hay eventos".
    if (Array.isArray(agendaItems)) {
      const agendaEntries = agendaItems.map((item) => buildAgendaEntry(item, { locale, messages, previous: previousAgendaDates, now }));
      const agendaSubtitle = t('subtitleAgenda');
      const emitAgenda = (scope, title, selected) => {
        const selfPath = feedPath(locale, scope);
        outputs[selfPath] = buildAtomFeed({
          locale,
          title,
          subtitle: scope.section === 'cfp' ? t('subtitleCfp') : agendaSubtitle,
          selfPath,
          alternateUrl: home,
          entries: selected.slice(0, MAX_AGENDA_ENTRIES),
        });
      };

      emitAgenda({ section: 'agenda' }, t('title.agenda'), agendaEntries);
      for (const region of SPAIN_REGIONS) {
        emitAgenda(
          { section: 'agenda', region: region.id },
          t('title.agendaRegion', { region: regionLabel(region.id, locale) }),
          agendaEntries.filter((entry) => entry.regionIds.includes(region.id))
        );
      }
      for (const provinceId of PROVINCE_LABEL_IDS) {
        emitAgenda(
          { section: 'agenda', province: provinceId },
          t('title.agendaRegion', { region: provinceLabel(provinceId, locale) }),
          agendaEntries.filter((entry) => entry.provinceIds.includes(provinceId))
        );
      }

      const cfpEntries = agendaItems
        .filter((item) => item.cfp)
        .map((item) => buildCfpEntry(item, { locale, messages, previous: previousAgendaDates, now }))
        // El plazo que vence antes, arriba: es lo que hay que mirar primero.
        .sort((a, b) => (a.deadline ?? '9999') < (b.deadline ?? '9999') ? -1 : 1);
      emitAgenda({ section: 'cfp' }, t('title.cfp'), cfpEntries);
      for (const region of SPAIN_REGIONS) {
        emitAgenda(
          { section: 'cfp', region: region.id },
          t('title.cfpRegion', { region: regionLabel(region.id, locale) }),
          cfpEntries.filter((entry) => entry.regionIds.includes(region.id))
        );
      }
    }
  }

  outputs[EVENTS_JSON_PATH] = `${JSON.stringify(buildEventsJson(events, { byId, bySlug, now }), null, 2)}\n`;
  // Mismo criterio que el Atom: sin feeds leídos no se publica una agenda vacía.
  if (Array.isArray(agendaItems)) {
    outputs[AGENDA_JSON_PATH] = `${JSON.stringify(buildAgendaJson(agendaItems, { previous: previousAgendaDates, now }), null, 2)}\n`;
  }

  return outputs;
}

export async function generateFeeds({ skipAgenda = process.env.FEEDS_SKIP_AGENDA === '1' } = {}) {
  const communities = readCommunities().filter((community) => community.hidden !== true);
  const commits = readCommitsFromGit();
  const events = collectCommunityEvents(commits);

  let agendaItems = null;
  let agendaStats = null;
  let conferenceCalendar = null;
  let previousAgendaDates = new Map();
  if (!skipAgenda) {
    const [{ sources, failures, total }, previous] = await Promise.all([readOteSources(communities), readPreviousAgendaDates()]);
    previousAgendaDates = previous;
    const today = todayInDirectoryZone();
    agendaItems = collectAgendaEvents(sources, { today });
    agendaStats = { feeds: total, loaded: sources.length, failures, events: agendaItems.length, cfps: agendaItems.filter((item) => item.cfp).length };
    // Mismos feeds, otra lectura: ediciones de conferencias para el panel de estadísticas.
    const editions = collectConferenceEditions(sources, { today });
    const holidaysByYear = await readHolidays(holidayYears(editions, { today }));
    conferenceCalendar = buildConferenceCalendarJson({ editions, holidaysByYear, coverage: conferenceCoverage(communities, sources), today });
  }

  const localeMessages = Object.fromEntries(
    FEED_LOCALES.map((locale) => [locale, readJson(`src/i18n/locales/${locale}.json`, {})])
  );
  const tagLabelsByLocale = {
    es: new Map(readJson('public/data/tags.json', []).map((tag) => [tag.id, tag.label])),
    en: new Map(readJson('public/data/tags.en.json', []).map((tag) => [tag.id, tag.label])),
  };

  const outputs = buildFeeds(events, { communities, localeMessages, tagLabelsByLocale, agendaItems, previousAgendaDates });
  if (conferenceCalendar) outputs[CONFERENCE_CALENDAR_JSON_PATH] = `${JSON.stringify(conferenceCalendar, null, 2)}\n`;

  fs.rmSync(FEEDS_DIR, { recursive: true, force: true });
  for (const [relativePath, contents] of Object.entries(outputs)) {
    const filePath = path.join('public', relativePath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, contents);
  }

  return { events, files: Object.keys(outputs), agendaStats, conferenceCalendar };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const { events, files, agendaStats, conferenceCalendar } = await generateFeeds();
    const byType = events.reduce((acc, event) => ({ ...acc, [event.type]: (acc[event.type] ?? 0) + 1 }), {});
    console.log(`✔ ${files.length} feeds en ${FEEDS_DIR}/`);
    console.log(`  ${events.length} hechos: ${JSON.stringify(byType)}`);
    if (agendaStats) {
      console.log(`  agenda: ${agendaStats.events} eventos por venir y ${agendaStats.cfps} CFP de ${agendaStats.loaded}/${agendaStats.feeds} feeds OTE`);
      for (const failure of agendaStats.failures) console.warn(`  ⚠ ${failure.feedUrl}: ${failure.reason}`);
      if (conferenceCalendar) {
        const { editions, holidays } = conferenceCalendar;
        console.log(`  calendario de conferencias: ${editions.length} ediciones, festivos ${JSON.stringify(holidays.years)}`);
        // El aviso de festivos que faltan sale en el log del deploy diario y en el panel.
        for (const [year, { status }] of Object.entries(holidays.years)) {
          if (status === 'missing') console.warn(`  ⚠ sin festivos de ${year} (${HOLIDAYS_SOURCE.url})`);
        }
      }
    } else {
      console.log('  agenda: omitida (FEEDS_SKIP_AGENDA=1)');
    }
  } catch (error) {
    console.error(`❌ ${error.message}`);
    process.exit(1);
  }
}
