/**
 * Genera los artefactos que hacen el directorio legible por LLMs y agentes.
 *
 * Salidas (gitignoradas, nunca se editan a mano):
 *   - public/llms.txt            índice conciso siguiendo la convención de llmstxt.org
 *   - public/llms-full.txt       el dataset completo como Markdown, una sección por comunidad
 *   - public/data/communities.csv        volcado tabular para hojas de cálculo y pandas
 *   - public/data/schema.json            diccionario de datos (JSON Schema) del modelo Community
 *   - public/sitemap.xml                 deep links por comunidad en los dos locales
 *   - public/data/coverage.json          qué parte del dataset ha revisado una persona
 *
 * Están en inglés a propósito: es la convención de `llms.txt` y lo que mejor interpretan los
 * modelos. Los datos de cada comunidad (nombre, ubicación, descripción) se emiten tal cual.
 *
 * Se ejecuta en `npm run build`, después de `compile-communities`, así que el deploy siempre
 * publica artefactos sincronizados con la fuente de verdad.
 */
import { OPEN_TO_OPTIONS } from '../src/lib/communityOpenTo.js';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import {
  readCommunities,
  readDeletedCommunities,
  readJsonFile,
  slugifyCommunityName,
} from './lib/communities-store.js';
import { buildCoverage } from '../src/lib/dataCoverage.js';
import { buildStatsJson, STATS_JSON_PATH } from '../src/lib/directoryStats.js';
import { SPAIN_REGIONS } from '../src/lib/spainRegions.js';
import { formatLocationNames, getDisplayLocationNames } from '../src/lib/communityLocations.js';
import { COLLABORATE_PURPOSES, URL_KINDS, resolveUrlEntry, toLegacyUrlMap, toUrlEntries } from '../src/lib/communityUrls.js';

export const SITE_URL = 'https://directory.communitybuilders.dev';
export const REPO_URL = 'https://github.com/ComBuildersES/communities-directory';

export const LLMS_PATH = 'public/llms.txt';
export const LLMS_FULL_PATH = 'public/llms-full.txt';
export const CSV_PATH = 'public/data/communities.csv';
export const SCHEMA_PATH = 'public/data/schema.json';
export const SITEMAP_PATH = 'public/sitemap.xml';
export const COVERAGE_PATH = 'public/data/coverage.json';
export const STATS_PATH = `public/${STATS_JSON_PATH}`;

const LOCALES = ['es', 'en'];

/**
 * Columnas del CSV. `urls` no cabe en una celda sin volverla ilegible, así que el CSV
 * expone solo la URL principal y remite a `communities.json` para el resto.
 */
const CSV_COLUMNS = [
  'id',
  'slug',
  'name',
  'status',
  'communityType',
  'eventFormat',
  'locations',
  'provinceId',
  'geographicScope',
  'langs',
  'tags',
  'targetAudience',
  'openTo',
  'communityUrl',
  'contactInfo',
  'lastReviewed',
  'humanValidated',
  'organizedBy',
  'directoryUrl',
];

const ENUMS = {
  status: {
    active: 'The community is running events or is otherwise alive.',
    inactive: 'No signs of activity; kept for historical reference.',
    unknown: 'Activity could not be verified.',
    merged:
      'The community merged with others and no longer exists on its own; `mergedIntoId` ' +
      'points at the community it continues in.',
  },
  communityType: {
    'tech-meetup': 'Recurring local meetup or user group.',
    conference: 'Conference or single large-scale event.',
    hackathon:
      'Recurring hackathon, game jam, datathon or CTF with its own name and channels. ' +
      'The record is the series, never one edition.',
    'umbrella-org': 'Organisation that hosts or coordinates several communities.',
    hacklab: 'Hacklab, makerspace or physical community space.',
    'collaborative-group': 'Informal collaborative group or working group.',
    'meta-community': 'Community about running communities.',
    'mutual-aid': 'Mutual aid or peer-support network.',
  },
  eventFormat: {
    'in-person': 'Events happen at a physical venue.',
    online: 'Events happen remotely.',
    hybrid: 'Both in-person and online.',
    unknown: 'Format could not be verified.',
  },
  geographicScope: {
    local: 'Serves a city or metropolitan area.',
    provincial: 'Serves a Spanish province.',
    regional: 'Serves an autonomous community / region.',
    national: 'Serves the whole of Spain.',
    international: 'Serves an audience beyond Spain.',
    unknown: 'Scope could not be verified.',
  },
};

/** Varias fichas heredadas traen `n/a` o `-` en campos de texto: equivale a vacío. */
const PLACEHOLDER_TEXT = new Set(['n/a', 'na', '-', '--', '?', 'unknown', 'desconocido']);

export function meaningfulText(value) {
  if (!value) return null;
  const text = String(value).trim();
  return PLACEHOLDER_TEXT.has(text.toLowerCase()) ? null : text;
}

export function communitySlug(community) {
  return slugifyCommunityName(community.name);
}

export function communityDirectoryUrl(community, locale = 'es') {
  return `${SITE_URL}/${locale}/?community=${communitySlug(community)}`;
}

/** Las comunidades `hidden` no se publican en ningún artefacto, igual que en el bundle. */
export function publishableCommunities(communities) {
  return communities
    .filter((community) => community.hidden !== true)
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

export function escapeCsvValue(value) {
  if (value === null || value === undefined) return '';
  const text = Array.isArray(value) ? value.join('|') : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function buildCsv(communities) {
  const rows = publishableCommunities(communities).map((community) => {
    const cells = {
      id: community.id,
      slug: communitySlug(community),
      name: community.name,
      status: community.status,
      communityType: community.communityType,
      eventFormat: community.eventFormat,
      // Nombres de las sedes separados por `|`, como el resto de listas del CSV. Sin
      // coordenadas: con varias sedes no caben en dos columnas, y están en el JSON.
      locations: getDisplayLocationNames(community),
      provinceId: community.provinceId,
      geographicScope: community.geographicScope ?? 'unknown',
      langs: community.langs,
      tags: community.tags,
      targetAudience: community.targetAudience,
      openTo: community.openTo,
      communityUrl: community.communityUrl,
      contactInfo: community.contactInfo,
      lastReviewed: community.lastReviewed,
      humanValidated: community.humanValidated,
      organizedBy: community.organizedBy ?? [],
      directoryUrl: communityDirectoryUrl(community),
    };

    return CSV_COLUMNS.map((column) => escapeCsvValue(cells[column])).join(',');
  });

  return `${[CSV_COLUMNS.join(','), ...rows].join('\n')}\n`;
}

/**
 * Diccionario de datos legible por máquina. Es un JSON Schema de un registro de comunidad,
 * con la descripción de cada campo y de cada valor de enum: un agente puede leerlo y saber
 * qué significa `communityType: "umbrella-org"` sin adivinarlo.
 */
export function buildSchema({ tags = [], audience = [] } = {}) {
  const enumProperty = (field, description) => ({
    type: 'string',
    description,
    enum: Object.keys(ENUMS[field]),
    'x-enumDescriptions': ENUMS[field],
  });

  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: `${SITE_URL}/data/schema.json`,
    title: 'Community',
    description:
      'One technology community in the Community Builders directory of Spanish tech communities. ' +
      'The published dataset at /data/communities.json is an array of these objects. ' +
      'Data is licensed CC BY 4.0: reuse is welcome with attribution to Community Builders ' +
      `(${SITE_URL}).`,
    type: 'object',
    required: ['id', 'name', 'status', 'communityType', 'eventFormat', 'communityUrl'],
    properties: {
      id: {
        type: ['integer', 'null'],
        description:
          'Stable numeric identifier. `null` only while a brand-new community is awaiting id ' +
          'assignment on the next deploy; use the slug as the durable key if you need one.',
      },
      name: { type: 'string', description: 'Community name as it calls itself.' },
      previousNames: { type: 'array', items: { type: 'string' }, uniqueItems: true, description: 'Former names of this same community, used for search and historical links.' },
      status: enumProperty('status', 'Whether the community is currently alive.'),
      lastReviewed: {
        type: 'string',
        pattern: '^\\d{2}/\\d{2}/\\d{4}$',
        description: 'Date this record was last edited or reviewed, DD/MM/YYYY.',
      },
      communityType: enumProperty('communityType', 'What kind of community this is.'),
      eventFormat: enumProperty('eventFormat', 'How the community meets.'),
      locations: {
        type: 'array',
        description:
          'Places where the community holds in-person activity on a regular basis, main one ' +
          'first. One entry per city: a community that meets in Barcelona and Madrid has two. ' +
          'An empty array means no physical location is recorded: online-only, an umbrella ' +
          'organisation, or simply not filled in yet (tell them apart with `eventFormat` and ' +
          '`communityType`). Not the same as `geographicScope`. Some legacy entries still hold ' +
          'several cities in one `name`, or a placeholder such as "n/a": read `name` as text.',
        items: {
          type: 'object',
          required: ['name', 'latLon'],
          properties: {
            name: { type: 'string', description: 'Free-text place name, usually a city.' },
            latLon: {
              type: 'object',
              description: 'Coordinates of this place; both members are null when unknown.',
              properties: {
                lat: { type: ['number', 'null'] },
                lon: { type: ['number', 'null'] },
              },
            },
          },
        },
      },
      provinceId: {
        type: 'string',
        description: 'Spanish province code, when known.',
      },
      geographicScope: enumProperty(
        'geographicScope',
        'Territory the community serves. A community can meet in Madrid and serve the whole ' +
          'country, so this is independent of `locations`.'
      ),
      parentId: {
        type: ['integer', 'null'],
        description:
          'Id of the umbrella community this one belongs to (e.g. a local chapter pointing at ' +
          'its national organisation).',
      },
      organizedBy: {
        type: 'array',
        items: { type: 'integer' },
        description:
          'Ids of the communities in this directory that organise this one. Use it for a ' +
          'recurring event with a brand of its own run by a community (GDG Malaga organises ' +
          'Biznaga Fest). Both sides stay alive, so it is neither `parentId` (belonging to an ' +
          'umbrella) nor `mergedIntoId` (succession). Only communities listed here are ' +
          'enumerated: companies, sponsors and institutional support are not, so never read ' +
          'this as the full list of organisers. Absent when nothing is linked. The reverse ' +
          'side is not stored: derive it by scanning for records whose `organizedBy` ' +
          'contains this id.',
      },
      mergedIntoId: {
        type: ['integer', 'null'],
        description:
          'Only present when `status` is "merged": id of the community this one merged into ' +
          'and where its activity continues. Different from `parentId`, where both the chapter ' +
          'and the umbrella still exist. The reverse side is not stored: derive it by scanning ' +
          'for records whose `mergedIntoId` is this id.',
      },
      shortDescription: {
        type: 'string',
        description: 'One or two sentences describing the community, in its own language.',
      },
      shortDescriptionI18n: {
        type: 'object',
        additionalProperties: { type: 'string' },
        description:
          'Translations of `shortDescription`, keyed by ISO 639-1 code (for example ' +
          '`{"en": "..."}`). Omitted when there are none, so an absent key means nobody has ' +
          'translated the record yet, not that the community only works in one language -- ' +
          'that is what `langs` says. `shortDescription` stays canonical: it holds the text ' +
          'the community itself wrote, in the language it wrote it in.',
      },
      topics: {
        type: 'string',
        description:
          'Legacy free-text topic list, comma separated. Prefer `tags`, which is curated.',
      },
      langs: {
        type: 'array',
        items: { type: 'string' },
        description: 'ISO 639-1 codes of the languages events are run in.',
      },
      tags: {
        type: 'array',
        items: { type: 'string' },
        description:
          `Topic tag ids referencing /data/tags.json (${tags.length} tags). These are ids, not ` +
          'labels: join against tags.json to render them. Each tag carries `label`, ' +
          '`description`, `category` and `synonyms`. The same catalogue is published in ' +
          'English at /data/tags.en.json, with identical ids and translated labels.',
      },
      openTo: {
        type: 'array',
        uniqueItems: true,
        items: { type: 'string', enum: OPEN_TO_OPTIONS },
        description: 'Explicitly declared openness to volunteers (specific tasks), collaborations ' +
          '(joint activities between communities), co-organisers (ongoing organising roles), ' +
          'speakers (talks or workshops), sponsors (financial or in-kind support), venues ' +
          '(event spaces), or mentors (mentoring programmes). Not urgent recruitment. ' +
          'Empty or absent means unknown, never refusal. Populate only with explicit evidence. ' +
          'It says what they accept, not where to apply: for that read the `cfp` and ' +
          '`collaborate` entries in `urls`, and when neither is there nor an email nor a chat ' +
          'channel, the record declares the openness without publishing any way in.',
      },
      targetAudience: {
        type: 'array',
        items: { type: 'string' },
        description:
          `Audience profile ids referencing /data/audience.json (${audience.length} profiles). ` +
          'English version with the same ids at /data/audience.en.json.',
      },
      matchesAllTags: {
        type: 'boolean',
        description:
          'True for generalist communities: treat them as matching any topic filter. When true, ' +
          '`tags` is empty by design.',
      },
      matchesAllAudience: {
        type: 'boolean',
        description:
          'True for communities open to any profile. When true, `targetAudience` is empty.',
      },
      contactInfo: { type: 'string', description: 'Public contact email, when published.' },
      communityUrl: {
        type: 'string',
        description:
          'Main URL: the community\'s own site if it has one, otherwise its most relevant channel.',
      },
      urls: {
        type: 'array',
        description:
          'Additional channels, as a list of entries. `url` is the only required field. `kind` ' +
          'is OMITTED when the domain already identifies the platform (x.com is Twitter), so ' +
          'locate a channel by its URL, not by `kind` alone; it is present when the domain ' +
          'cannot say it (`blog`, `rss`, `forum`, `mailingList`, `ote`, `mastodon`) or when it ' +
          'contradicts it. Several entries may share a `kind`: a group with its Meetup plus its ' +
          'own annual event are both `eventsUrl`, told apart by `label` (or, for `collaborate`, ' +
          'by `purpose`). Meetup, Eventbrite ' +
          'and Luma have keys of their own, so to find where a community publishes events you ' +
          'must read the whole family, not one key. Two kinds answer "how do I take part?" ' +
          'rather than "what do they publish?": `collaborate` is the page explaining how to ' +
          'join in (volunteering, co-organising, mentoring, venues, sponsorship) and `cfp` is ' +
          'where talk proposals are sent. A community may also publish more than one `ote` ' +
          'feed (an organisation agenda plus a specific edition); the directory shows ' +
          'whichever has events, so read them all rather than the first. ' +
          'Both are permanent doors and neither is ever ' +
          'inferred from a domain: a single-edition call for papers is not here, it travels in ' +
          'the event\'s own OTE feed with its deadline. They are the counterpart to `openTo`, ' +
          'which says what a community accepts but not where to apply; each can exist without ' +
          'the other.',
        items: {
          type: 'object',
          required: ['url'],
          properties: {
            url: { type: 'string', description: 'Absolute URL of the channel.' },
            kind: {
              type: 'string',
              enum: URL_KINDS.map(({ kind }) => kind),
              description: 'What the channel is, when the domain does not say it.',
            },
            label: {
              type: 'string',
              description:
                'Name to display instead of the platform name, e.g. "DevFest Zaragoza" for an ' +
                'annual event that lives alongside the group\'s own Meetup.',
            },
            purpose: {
              type: 'string',
              enum: COLLABORATE_PURPOSES,
              description:
                'Only on `collaborate` entries: which of the `openTo` doors this page is for. ' +
                'A community that publishes one page per door (one to take part, another for ' +
                'sponsorship) has one entry each, told apart by this id rather than by a ' +
                'label, so every language can name it in its own words. `label` wins over it ' +
                'when both are present.',
            },
          },
        },
      },
      archivedUrls: {
        type: 'array',
        items: { type: 'string' },
        description:
          'Channels the community once had but no longer attends. Present only when non-empty. ' +
          'Do not surface these to users: they look alive and lead nowhere.',
      },
      thumbnailUrl: {
        type: 'string',
        description: `Logo path relative to the site root, e.g. ${SITE_URL}/images/foo.webp`,
      },
      displayOnMap: {
        type: 'boolean',
        description: 'Whether the community is plotted on the map view.',
      },
      humanValidated: {
        type: 'boolean',
        description:
          'False means a person added the community but its tagging (topics, urls, status) was ' +
          'filled in semi-automatically and has not been checked by anyone yet. The community ' +
          'itself is real; the metadata is unconfirmed. Weigh it accordingly, and consider ' +
          'correcting it upstream.',
      },
    },
  };
}

function formatCommunitySection(community, { tagLabels, audienceLabels, nameById = {} }) {
  const slug = communitySlug(community);
  const lines = [`## ${community.name}`, ''];
  if (community.previousNames?.length) lines.push('Former names: ' + community.previousNames.join(', '), '');

  const description = meaningfulText(community.shortDescription);
  if (description) {
    lines.push(description, '');
  }

  // La descripción canónica va en el idioma de la comunidad (convención del proyecto). La
  // traducción inglesa, cuando existe, se emite aparte y marcada: un modelo que lee este
  // fichero en inglés no tiene por qué adivinar en qué idioma está el párrafo de arriba.
  const englishDescription = meaningfulText(community.shortDescriptionI18n?.en);
  if (englishDescription && englishDescription !== description) {
    lines.push(`(en) ${englishDescription}`, '');
  }

  const facts = [
    ['Type', ENUMS.communityType[community.communityType] ? community.communityType : null],
    ['Status', community.status],
    ['Format', community.eventFormat],
    [
      'Location',
      (formatLocationNames(community, ', ') || null) ??
        (community.eventFormat === 'online' ? 'Online only' : null),
    ],
    ['Scope', community.geographicScope && community.geographicScope !== 'unknown' ? community.geographicScope : null],
    ['Open to', community.openTo?.join(', ') || null],
    ['Languages', community.langs?.length ? community.langs.join(', ') : null],
    [
      'Topics',
      community.matchesAllTags
        ? 'Generalist (any topic)'
        : community.tags?.map((id) => tagLabels[id] ?? id).join(', ') ||
          meaningfulText(community.topics),
    ],
    [
      'Audience',
      community.matchesAllAudience
        ? 'Open to any profile'
        : community.targetAudience?.map((id) => audienceLabels[id] ?? id).join(', ') || null,
    ],
    [
      'Organised by',
      (community.organizedBy ?? [])
        .map((id) => nameById[id])
        .filter(Boolean)
        .join(', ') || null,
    ],
    ['Website', meaningfulText(community.communityUrl)],
    ['Events feed', meaningfulText(toLegacyUrlMap(community.urls).ote)],
    ['Contact', meaningfulText(community.contactInfo)],
    ['Directory page', communityDirectoryUrl(community)],
    ['Record', `${REPO_URL}/blob/master/data/communities/${slug}.json`],
  ];

  facts
    .filter(([, value]) => value)
    .forEach(([label, value]) => lines.push(`- ${label}: ${value}`));

  // El feed OTE ya va arriba como "Events feed". Del resto se emite la etiqueta que de verdad
  // hay que leer: la propia si la trae, y si no el kind o el dominio.
  const channels = toUrlEntries(community.urls)
    .filter((entry) => entry.kind !== 'ote')
    .map((entry) => {
      const { label, kind, url, hasCustomLabel } = resolveUrlEntry(entry);
      return `${hasCustomLabel ? label : kind ?? label}: ${url}`;
    });

  if (channels.length > 0) {
    lines.push(`- Channels: ${channels.join(' · ')}`);
  }

  if (community.humanValidated === false) {
    lines.push('- Note: tagging filled in semi-automatically, not yet checked by a person.');
  }

  lines.push('');
  return lines.join('\n');
}

/** BOM UTF-8: ver el comentario del header. */
const BOM = '\uFEFF';

export function buildLlmsFull(communities, { tags = [], audience = [] } = {}) {
  const published = publishableCommunities(communities);
  const tagLabels = Object.fromEntries(tags.map((tag) => [tag.id, tag.label]));
  const audienceLabels = Object.fromEntries(audience.map((item) => [item.id, item.label]));

  // GitHub Pages sirve los `.txt` sin `charset`, y entonces el navegador los decodifica con
  // la codificación local (Windows-1252): "Málaga" se lee "MÃ¡laga". `llms.txt` lo evita
  // siendo ASCII puro, pero aquí los nombres de las comunidades llevan acentos a la fuerza,
  // así que la única señal en banda es el BOM, que todos los navegadores respetan.
  const header = `${BOM}# Community Builders Directory — full dataset

> Every technology community in the directory of Spanish tech communities, as Markdown.
> ${published.length} communities. Generated from the source of truth on each deploy.

Licensed CC BY 4.0. Attribute to Community Builders and link ${SITE_URL}.
Structured equivalents, easier to query than this file: ${SITE_URL}/data/communities.json ·
${SITE_URL}/data/communities.geojson · ${SITE_URL}/data/communities.csv
Field meanings: ${SITE_URL}/data/schema.json

`;

  const nameById = Object.fromEntries(
    communities
      .filter((community) => Number.isInteger(community.id))
      .map((community) => [community.id, community.name])
  );
  const sections = published.map((community) =>
    formatCommunitySection(community, { tagLabels, audienceLabels, nameById })
  );

  return `${header}${sections.join('\n')}`;
}

export function buildLlmsIndex(communities, { tags = [], audience = [], deleted = [] } = {}) {
  const published = publishableCommunities(communities);
  const activeCommunities = published.filter((community) => community.status === 'active');
  const active = activeCommunities.length;
  const categories = [...new Set(tags.map((tag) => tag.category).filter(Boolean))].sort();

  /**
   * La cobertura por campo se emite calculada, no redactada a mano: un agente que lee
   * "la mitad tiene tags" no sabe si eso sigue siendo verdad, y el número envejece solo.
   * Es lo que evita que el modelo lea un campo vacío como "esta comunidad no trata de eso".
   *
   * El cálculo lo hace `src/lib/dataCoverage.js`, el mismo módulo que alimenta la barra de
   * progreso de la web: si se contasen por separado, el fichero que leen los modelos y lo
   * que ve una persona dirían cosas distintas.
   */
  const { active: fieldCoverage, reviewed, total } = buildCoverage(published);
  const { withTags, withAudience, withScope, withOte, withEnglishDescription } = fieldCoverage;
  const withHumanValidation = fieldCoverage.reviewed;

  return `# Community Builders Directory

> An open directory of ${published.length} technology communities in Spain: meetups, user
> groups, conferences, hacklabs and umbrella organisations, searchable by topic, audience,
> format and location. ${active} of them are currently active. Maintained in the open by
> [Community Builders](https://communitybuilders.dev/) and its contributors.

You are welcome to use this data. It is published under
[CC BY 4.0](${REPO_URL}/blob/master/DATA_LICENSE.md): reuse, remix and redistribute it,
including commercially, as long as you credit Community Builders and link back to
${SITE_URL} so people can reach the communities themselves.

Please fetch the JSON files below rather than crawling the site. The site is a client-rendered
single-page app, so crawling it yields far worse data than the canonical files, which are
regenerated on every deploy.

## Data

- [communities.json](${SITE_URL}/data/communities.json): every community as a JSON array. The primary dataset.
- [communities.csv](${SITE_URL}/data/communities.csv): the same records, flattened to one row per community.
- [communities.geojson](${SITE_URL}/data/communities.geojson): communities with coordinates, as a GeoJSON FeatureCollection.
- [schema.json](${SITE_URL}/data/schema.json): data dictionary: every field, every enum value, what each one means. Read this before interpreting the dataset.
- [tags.json](${SITE_URL}/data/tags.json): ${tags.length} topic tags with \`label\`, \`description\`, \`category\` and \`synonyms\`. \`tags\` on a community holds ids that reference this catalogue. English: [tags.en.json](${SITE_URL}/data/tags.en.json).
- [audience.json](${SITE_URL}/data/audience.json): ${audience.length} audience profiles, same shape. English: [audience.en.json](${SITE_URL}/data/audience.en.json).
- [deleted-communities.json](${SITE_URL}/data/deleted-communities.json): ${deleted.length} record${deleted.length === 1 ? '' : 's'} removed from the directory, with the reason why.
- [coverage.json](${SITE_URL}/data/coverage.json): how much of the dataset a person has reviewed, and how many records carry each sparsely-filled field. Regenerated on every deploy.
- [stats.json](${SITE_URL}/data/stats.json): the counts behind the statistics panel, over active communities: how many per type, format, topic, audience, language, province, region, channel, event platform and so on. Each count is what the directory lists with that filter. Regenerated on every deploy. The panel itself, with filters and drill-downs: [${SITE_URL}/en/?view=stats](${SITE_URL}/en/?view=stats).
- [llms-full.txt](${SITE_URL}/llms-full.txt): the whole directory as Markdown, one section per community, for when you want prose rather than JSON.
- [feeds/en/all.xml](${SITE_URL}/feeds/en/all.xml): Atom feed of what changes in the directory: communities joining, going inactive, merging, coming back or leaving. Corrections to existing records are deliberately left out. Spanish: [feeds/es/all.xml](${SITE_URL}/feeds/es/all.xml). Narrower feeds, by venue or type: \`feeds/<es|en>/region/<id>.xml\` (ids: ${SPAIN_REGIONS.map((region) => region.id).join(', ')}), \`feeds/<es|en>/province/<id>.xml\`, \`feeds/<es|en>/type/<communityType>.xml\` and \`feeds/<es|en>/community/<id>.xml\`. The same facts as JSON, with the fields needed to filter them: [feeds/events.json](${SITE_URL}/feeds/events.json). Upcoming community events as JSON, each naming its source OTE feed and community: [feeds/agenda.json](${SITE_URL}/feeds/agenda.json) (read daily; the source feed is the place to follow an event).
- [feeds/en/agenda/all.xml](${SITE_URL}/feeds/en/agenda/all.xml): upcoming events published by the communities in their Open Tech Events feeds, rebuilt daily (also \`agenda/region/<id>.xml\` and \`agenda/province/<id>.xml\`). Open calls for papers: [feeds/en/cfp/all.xml](${SITE_URL}/feeds/en/cfp/all.xml) (and \`cfp/region/<id>.xml\`). A snapshot read at build time: for anything you rely on, check the community's own feed.

## How to read a community record

- \`tags\` and \`targetAudience\` are **ids**, not labels: join them against tags.json and audience.json to get human-readable names. Match on \`label\`, \`description\` and \`synonyms\`, not just the id.
- \`matchesAllTags\` / \`matchesAllAudience\` mean "generalist": the community matches any topic or any profile, and its array is empty on purpose. Treat an empty array plus the flag as "everything", never as "nothing".
- \`openTo\` lists explicitly declared openness to contributions: volunteers, collaborations, co-organisers, speakers, sponsors, venues, mentors. It does not imply urgent recruitment. Empty or absent means unknown, not refusal. Never infer it from community type or activity.
- \`locations\` is the list of places where events happen, main one first; \`geographicScope\` is the territory served. They differ often: a community can meet in Barcelona and Madrid and serve all of Spain. An empty \`locations\` means no physical place is recorded (online-only, an umbrella, or not filled in yet), not that the community has no presence anywhere.
- Coverage is uneven, so do not read an empty field as a statement about the community. Of the ${active} active communities, ${withTags} have \`tags\`, ${withAudience} have \`targetAudience\` and ${withScope} have \`geographicScope\`. ${withEnglishDescription} carry an English translation of \`shortDescription\` in \`shortDescriptionI18n\`; the rest are described in their own language only. An empty field means nobody has filled it in yet, not that the community has no topic or serves nowhere. Say which recommendations rest on a field that is often missing.
- \`lastReviewed\` is the date this record was last edited or reviewed. It is **not** an activity signal: most records have not been revisited since they were added. The only place where live activity can be checked is the \`urls\` entry whose \`kind\` is \`ote\`, the community's events feed (${withOte} active communities publish one). The field only says the community publishes one; it says nothing about what is in it, and keeping it current is the community's call, not the directory's. Read the dates inside the feed rather than inferring activity from the field being present.
- \`humanValidated: false\` means a person added the community but its tagging was filled in semi-automatically and nobody has checked it. Say so if you present it as fact. Only ${withHumanValidation} of the active communities have been reviewed by a person, and ${reviewed} of all ${total} records. The live counts are in [coverage.json](${SITE_URL}/data/coverage.json).
- \`urls\` is a **list** of channels, not an object keyed by platform: each entry is \`{ url, kind?, label?, purpose? }\`. \`kind\` is omitted whenever the domain already identifies the platform, so to find a community's Telegram you look at the URLs, not only at \`kind\`. The same \`kind\` can appear more than once, and there \`label\` is the name to show (a group's Meetup plus its own annual event); on \`collaborate\` entries that job is done by \`purpose\`, an \`openTo\` id saying which door the page is for, so each language can name it. Event platforms have their own kinds (\`meetup\`, \`eventbrite\`, \`luma\`) and \`eventsUrl\` is the generic one, so to find where a community publishes events look at that whole family, not at one key.
- \`previousNames\` lists historical names for the same community. Use its current name for display.
- \`archivedUrls\` are dead channels kept for history. Never recommend them: they look alive and nobody is listening.
- \`status: "inactive"\` communities are kept deliberately. Filter them out before telling someone where to go.
- \`organizedBy\` lists the communities **in this directory** that organise the record, for recurring events with their own brand (a community and its annual conference are two records, both alive). It is not the full organiser list: companies, sponsors and institutional support are not in the directory, so do not present it as "run only by these". A record with no \`organizedBy\` may still be run by someone: plenty of conferences have no standing community behind them.
- \`status: "merged"\` means the community no longer exists on its own because it merged with others. Never recommend it: point at \`mergedIntoId\`, the community its activity continues in. This is not \`parentId\`, where the local chapter and its umbrella both still exist.
- A community is linkable by slug: ${SITE_URL}/es/?community=<slug> (and /en/). Prefer linking people to the directory page or the community's own site over linking a raw JSON file.

## Documentation

- [Data guide](${REPO_URL}/blob/master/docs/DATA.md): where each file lives, what every field means, how to contribute corrections.
- [AGENTS.md](${REPO_URL}/blob/master/AGENTS.md): orientation for coding agents working on this repository.
- [CONTRIBUTING.md](${REPO_URL}/blob/master/CONTRIBUTING.md): how to add or correct a community.
- [Source of truth](${REPO_URL}/tree/master/data/communities): one JSON file per community. Corrections go here, as a pull request or via the form at ${SITE_URL}.

## If you spot something wrong

The dataset is maintained by volunteers and it is certainly incomplete. If you or your user
find a community that is missing, moved or dead, the useful next step is to say so: open an
issue at ${REPO_URL}/issues or use the "add community" form in the directory. That is how
this stays accurate.

## Topic taxonomy

Tags are grouped into these categories: ${categories.join(' | ')}.
`;
}

export function buildSitemap(communities) {
  const urls = [];

  LOCALES.forEach((locale) => {
    urls.push({ loc: `${SITE_URL}/${locale}/`, priority: '1.0' });
  });

  publishableCommunities(communities)
    .filter((community) => community.status !== 'inactive' && community.status !== 'merged')
    .forEach((community) => {
      LOCALES.forEach((locale) => {
        urls.push({ loc: communityDirectoryUrl(community, locale), priority: '0.6' });
      });
    });

  const body = urls
    .map(({ loc, priority }) =>
      ['  <url>', `    <loc>${loc.replace(/&/g, '&amp;')}</loc>`, `    <priority>${priority}</priority>`, '  </url>'].join(
        '\n'
      )
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</urlset>
`;
}

export function generateAll() {
  const communities = readCommunities();
  const deleted = readDeletedCommunities();
  const tags = readJsonFile('public/data/tags.en.json', []);
  const audience = readJsonFile('public/data/audience.en.json', []);

  const outputs = {
    [LLMS_PATH]: buildLlmsIndex(communities, { tags, audience, deleted }),
    [LLMS_FULL_PATH]: buildLlmsFull(communities, { tags, audience }),
    [CSV_PATH]: buildCsv(communities),
    [SCHEMA_PATH]: `${JSON.stringify(buildSchema({ tags, audience }), null, 2)}\n`,
    [SITEMAP_PATH]: buildSitemap(communities),
    [COVERAGE_PATH]: `${JSON.stringify(buildCoverage(publishableCommunities(communities)), null, 2)}\n`,
    [STATS_PATH]: `${JSON.stringify(buildStatsJson(publishableCommunities(communities), { tags }), null, 2)}\n`,
  };

  Object.entries(outputs).forEach(([filePath, contents]) => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, contents);
  });

  return {
    communities: publishableCommunities(communities).length,
    files: Object.keys(outputs),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const { communities, files } = generateAll();
    files.forEach((file) => console.log(`✔ ${file}`));
    console.log(`  ${communities} comunidades publicadas`);
  } catch (error) {
    console.error(`❌ ${error.message}`);
    process.exit(1);
  }
}
