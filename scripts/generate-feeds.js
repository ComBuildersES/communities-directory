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
import { SITE_URL } from './generate-llm-artifacts.js';

export const FEEDS_DIR = 'public/feeds';
export const FEED_LOCALES = ['es', 'en'];
export const MAX_ENTRIES = 50;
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
export function buildEventsJson(events, { byId, bySlug }) {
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
    description:
      'What changed in the directory: communities joining (added), going inactive, merging, becoming active again (reactivated) or leaving it (deleted). Corrections to existing records are not included. Same facts as the Atom feeds under /feeds/.',
    events: items,
  };
}

export function buildAtomFeed({ locale, title, subtitle, selfPath, alternateUrl, entries }) {
  const updated = entries[0]?.date ?? EMPTY_FEED_UPDATED;
  const body = entries
    .map(
      (entry) => `  <entry>
    <id>${escapeXml(entry.guid)}</id>
    <title>${escapeXml(entry.title)}</title>
    <link rel="alternate" type="text/html" href="${escapeXml(entry.link)}"/>
    <published>${entry.date}</published>
    <updated>${entry.date}</updated>
    <category term="${entry.type}"/>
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
export function buildFeeds(events, { communities = [], localeMessages = {}, tagLabelsByLocale = {} } = {}) {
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
  }

  outputs[EVENTS_JSON_PATH] = `${JSON.stringify(buildEventsJson(events, { byId, bySlug }), null, 2)}\n`;

  return outputs;
}

export function generateFeeds() {
  const communities = readCommunities().filter((community) => community.hidden !== true);
  const commits = readCommitsFromGit();
  const events = collectCommunityEvents(commits);

  const localeMessages = Object.fromEntries(
    FEED_LOCALES.map((locale) => [locale, readJson(`src/i18n/locales/${locale}.json`, {})])
  );
  const tagLabelsByLocale = {
    es: new Map(readJson('public/data/tags.json', []).map((tag) => [tag.id, tag.label])),
    en: new Map(readJson('public/data/tags.en.json', []).map((tag) => [tag.id, tag.label])),
  };

  const outputs = buildFeeds(events, { communities, localeMessages, tagLabelsByLocale });

  fs.rmSync(FEEDS_DIR, { recursive: true, force: true });
  for (const [relativePath, contents] of Object.entries(outputs)) {
    const filePath = path.join('public', relativePath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, contents);
  }

  return { events, files: Object.keys(outputs) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const { events, files } = generateFeeds();
    const byType = events.reduce((acc, event) => ({ ...acc, [event.type]: (acc[event.type] ?? 0) + 1 }), {});
    console.log(`✔ ${files.length} feeds en ${FEEDS_DIR}/`);
    console.log(`  ${events.length} hechos: ${JSON.stringify(byType)}`);
  } catch (error) {
    console.error(`❌ ${error.message}`);
    process.exit(1);
  }
}
