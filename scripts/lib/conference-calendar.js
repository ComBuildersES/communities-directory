/**
 * Calendario de conferencias para el panel de estadísticas ("¿cuándo organizo mi
 * conferencia?"). Lo genera el build diario con los mismos feeds OTE que ya lee para la agenda
 * (`readOteSources`), y los festivos de un tercero, leídos aquí y no en el navegador.
 *
 * Puro: recibe los feeds y los festivos ya leídos. Lo que hace es decidir qué es una edición,
 * quitar repetidas y fijar la ventana.
 *
 * Qué responde, y qué no: dice **cuándo hay más o menos conferencias** (competencia por
 * público, ponentes y patrocinio). No dice "el mejor mes": no hay datos de asistencia, y un
 * mes vacío puede serlo por buenas razones (agosto).
 */

import { getOteFeedUrls } from '../../src/lib/communityUrls.js';
import { BIG_EVENT_TYPES } from '../../src/lib/newsView.js';
import { SPAIN_REGIONS } from '../../src/lib/spainRegions.js';
import { eventDay, eventKeys, eventProvinceIds, isSameEventByName } from './ote-agenda.js';

export const CONFERENCE_CALENDAR_JSON_PATH = 'feeds/conference-calendar.json';

/** Meses hacia atrás: un año de ediciones celebradas, que es lo que se repite. */
export const CALENDAR_MONTHS_BACK = 12;

/**
 * Festivos: Nager.Date, API pública sin clave que recopila los del BOE y los autonómicos. No es
 * la fuente oficial (la resolución anual de la Dirección General de Trabajo en el BOE), pero esa
 * es un PDF. Se lee **en el build**: quien mira el panel no le cuenta nada a nadie.
 */
export const HOLIDAYS_SOURCE = {
  name: 'Nager.Date',
  url: 'https://date.nager.at/',
  apiUrl: (year) => `https://date.nager.at/api/v3/PublicHolidays/${year}/ES`,
};

/** Códigos ISO 3166-2 de Nager → ids de `SPAIN_REGIONS`. */
export const HOLIDAY_REGION_CODES = {
  'ES-AN': 'andalucia',
  'ES-AR': 'aragon',
  'ES-AS': 'asturias',
  'ES-IB': 'illes-balears',
  'ES-CN': 'canarias',
  'ES-CB': 'cantabria',
  'ES-CM': 'castilla-la-mancha',
  'ES-CL': 'castilla-y-leon',
  'ES-CT': 'catalunya',
  'ES-VC': 'comunitat-valenciana',
  'ES-EX': 'extremadura',
  'ES-GA': 'galicia',
  'ES-MD': 'madrid',
  'ES-MC': 'murcia',
  'ES-NC': 'navarra',
  'ES-PV': 'pais-vasco',
  'ES-RI': 'la-rioja',
  'ES-CE': 'ceuta',
  'ES-ML': 'melilla',
};

function text(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function shiftMonths(day, months) {
  const [year, month, date] = day.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1 + months, Math.min(date, 28)));
  return shifted.toISOString().slice(0, 10);
}

/**
 * Ediciones de conferencias y hackathones (tipo de la comunidad, como "Grandes eventos" de
 * Novedades: OTE no clasifica así los eventos) desde hace `monthsBack` meses en adelante.
 * El mismo evento en dos feeds es una edición, con todas las comunidades que lo anuncian.
 */
export function collectConferenceEditions(sources = [], { today, monthsBack = CALENDAR_MONTHS_BACK } = {}) {
  const from = shiftMonths(today, -monthsBack);
  const byKey = new Map();
  const items = [];

  for (const { community, provinceIds = [], feed } of sources) {
    if (!BIG_EVENT_TYPES.includes(community?.communityType)) continue;
    for (const event of Array.isArray(feed?.events) ? feed.events : []) {
      if (!event || event.status === 'cancelled' || !text(event.name)) continue;
      const start = eventDay(event.startDate);
      if (!start) continue;
      const end = eventDay(event.endDate) ?? start;
      if (end < from) continue;
      const candidate = {
        event,
        startDay: start,
        start,
        end: end < start ? start : end,
        communityIds: [community.id],
        provinceIds: eventProvinceIds(event, provinceIds),
      };
      const keys = eventKeys(event);
      // Mismo día y misma comunidad también es la misma edición: una comunidad publica a veces
      // su conferencia en dos feeds con nombres distintos ("TRG26" y "TRGCON 2026").
      const existing = keys.map((key) => byKey.get(key)).find(Boolean)
        ?? items.find((item) => isSameEventByName(item, candidate)
          || (item.startDay === candidate.startDay && item.communityIds.includes(community.id)));
      if (existing) {
        if (!existing.communityIds.includes(community.id)) existing.communityIds.push(community.id);
        if (!existing.event.cfp && event.cfp) existing.event = event;
        for (const key of keys) byKey.set(key, existing);
        continue;
      }
      for (const key of keys) byKey.set(key, candidate);
      items.push(candidate);
    }
  }

  return items
    .sort((a, b) => (a.start === b.start ? 0 : a.start < b.start ? -1 : 1))
    .map(({ event, start, end, communityIds, provinceIds }) => ({
      name: text(event.name),
      start,
      end,
      communityIds,
      provinceIds,
      online: event.attendanceMode === 'online',
      past: end < today,
      cfp: event.cfp ? { opens: eventDay(event.cfp.opensAt), closes: eventDay(event.cfp.closesAt) } : null,
    }));
}

/** Años que cubre la ventana: del primero de las ediciones (o de hace un año) al siguiente. */
export function holidayYears(editions = [], { today, monthsBack = CALENDAR_MONTHS_BACK } = {}) {
  const firstYear = Number(shiftMonths(today, -monthsBack).slice(0, 4));
  const lastEdition = editions.reduce((latest, edition) => (edition.end > latest ? edition.end : latest), today);
  const lastYear = Math.max(Number(today.slice(0, 4)) + 1, Number(lastEdition.slice(0, 4)));
  const years = [];
  for (let year = firstYear; year <= lastYear; year += 1) years.push(year);
  return years;
}

/**
 * ¿Están publicados ya los festivos de ese año? El BOE publica los del año siguiente en
 * octubre, y las comunidades autónomas a lo largo del otoño. Antes de noviembre del año
 * anterior, lo que da la fuente es una **previsión** (los fijos y las reglas de siempre), y el
 * panel lo dice. Es una heurística por fecha: la fuente no distingue.
 */
export function holidayYearStatus(year, today) {
  const currentYear = Number(today.slice(0, 4));
  if (year <= currentYear) return 'published';
  if (year === currentYear + 1 && today.slice(5, 7) >= '11') return 'published';
  return 'forecast';
}

/** Festivos de un año en la forma del panel: `{ date, name, regions }` (`null` = nacional). */
export function normalizeHolidays(list = []) {
  const items = [];
  for (const entry of Array.isArray(list) ? list : []) {
    const date = eventDay(entry?.date);
    const name = text(entry?.localName) ?? text(entry?.name);
    if (!date || !name) continue;
    if (!(entry.types ?? ['Public']).includes('Public')) continue;
    const regions = entry.global || !Array.isArray(entry.counties)
      ? null
      : entry.counties.map((code) => HOLIDAY_REGION_CODES[code]).filter(Boolean);
    if (Array.isArray(regions) && regions.length === 0) continue;
    items.push({ date, name, regions });
  }
  return items;
}

/**
 * El JSON que lee el panel. `holidays.years` dice, año a año, si hay datos y si son definitivos:
 * un año sin festivos se avisa, no se pinta como un año sin festivos.
 */
export function buildConferenceCalendarJson({ editions = [], holidaysByYear = {}, coverage = {}, today, now = new Date() }) {
  const years = {};
  const items = [];
  for (const [year, list] of Object.entries(holidaysByYear)) {
    if (!Array.isArray(list)) {
      years[year] = { status: 'missing' };
      continue;
    }
    const normalized = normalizeHolidays(list);
    years[year] = normalized.length ? { status: holidayYearStatus(Number(year), today) } : { status: 'missing' };
    items.push(...normalized);
  }
  items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  return {
    version: 1,
    generatedAt: now.toISOString(),
    description:
      'Editions of conferences and hackathons listed in the directory, read once a day from their Open Tech Events feeds, from twelve months ago onwards; and Spanish national and regional public holidays. Local (municipal) holidays are not included.',
    window: { from: shiftMonths(today, -CALENDAR_MONTHS_BACK), today },
    coverage,
    editions,
    holidays: {
      source: { name: HOLIDAYS_SOURCE.name, url: HOLIDAYS_SOURCE.url },
      regions: SPAIN_REGIONS.map((region) => region.id),
      years,
      items,
    },
  };
}

/** Cuántas conferencias hay, cuántas publican feed y de cuántas se leyó. */
export function conferenceCoverage(communities = [], sources = []) {
  const conferences = communities.filter((community) => community.status === 'active' && BIG_EVENT_TYPES.includes(community.communityType));
  const loaded = new Set(sources.map((source) => source.community?.id));
  const hasFeed = (community) => getOteFeedUrls(community.urls).length > 0;
  return {
    conferences: conferences.length,
    withFeed: conferences.filter(hasFeed).length,
    loaded: conferences.filter((community) => loaded.has(community.id)).length,
  };
}
