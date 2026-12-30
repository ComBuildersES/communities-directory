/**
 * "¿Cuándo organizo mi conferencia?" (panel Organizo). Lógica pura sobre
 * `feeds/conference-calendar.json`, que genera el build (scripts/lib/conference-calendar.js).
 *
 * Responde **cuándo hay más o menos competencia**, no "el mejor mes": no hay datos de
 * asistencia. Las ediciones cuentan según los filtros del directorio (temática, zona…), menos
 * el tipo de comunidad: la sección ya es de conferencias y hackathones.
 *
 * Los meses no son un filtro del directorio: pulsar uno lleva a "comprobar una fecha". Es la
 * excepción a "cada barra es un filtro", porque el directorio no filtra por fechas.
 */

import { searchFaceted } from "../data/searchFaceted.js";
import { BIG_EVENT_TYPES } from "./newsView.js";
import { referenceFilters, withoutFilter } from "./statsView.js";

export const CONFERENCE_CALENDAR_PATH = "feeds/conference-calendar.json";

/** Ids de las conferencias y hackathones que cumplen los filtros (sin el de tipo). */
export function conferenceIdsFor({ data, index, filters = {}, reference = false }) {
  const base = withoutFilter(reference ? referenceFilters(filters) : filters, "communityType");
  return new Set(searchFaceted(data, index, base).filter((c) => BIG_EVENT_TYPES.includes(c.communityType)).map((c) => c.id));
}

const belongs = (edition, ids) => edition.communityIds.some((id) => ids.has(id));
/** Una conferencia, aunque la anuncien dos comunidades o tenga dos ediciones en la ventana. */
const conferenceKey = (edition) => [...edition.communityIds].sort((a, b) => a - b).join("+");
const monthOf = (day) => Number(day.slice(5, 7));

/**
 * Doce filas, de enero a diciembre: cuántas **conferencias** tienen una edición ese mes (en el
 * último año o ya anunciada), cuántas cierran CFP y, si hay más filtros que la base, lo mismo
 * para la base (`referenceCount`, el fantasma). Una conferencia que celebró octubre de 2026 y
 * anuncia octubre de 2027 cuenta una vez en octubre.
 */
export function buildMonthlyEditions(editions = [], ids, { referenceIds = null } = {}) {
  const rows = Array.from({ length: 12 }, (_, position) => ({
    month: position + 1, keys: new Set(), heldKeys: new Set(), announcedKeys: new Set(), referenceKeys: new Set(), cfpCloses: 0,
  }));
  for (const edition of editions) {
    const row = rows[monthOf(edition.start) - 1];
    const key = conferenceKey(edition);
    if (referenceIds && belongs(edition, referenceIds)) row.referenceKeys.add(key);
    if (!belongs(edition, ids)) continue;
    row.keys.add(key);
    (edition.past ? row.heldKeys : row.announcedKeys).add(key);
    if (edition.cfp?.closes) rows[monthOf(edition.cfp.closes) - 1].cfpCloses += 1;
  }
  return rows.map(({ month, keys, heldKeys, announcedKeys, referenceKeys, cfpCloses }) => ({
    month,
    count: keys.size,
    held: heldKeys.size,
    announced: announcedKeys.size,
    referenceCount: referenceIds ? referenceKeys.size : keys.size,
    cfpCloses,
  }));
}

function addDays(day, days) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function dayDiff(a, b) {
  return Math.round((new Date(`${a}T12:00:00Z`) - new Date(`${b}T12:00:00Z`)) / 86400000);
}

function shiftYear(day, years) {
  const [year, rest] = [Number(day.slice(0, 4)), day.slice(4)];
  return `${year + years}${rest === "-02-29" ? "-02-28" : rest}`;
}

/** Días entre la edición y la fecha (0 si la contiene). */
function distanceTo(edition, day) {
  if (edition.start <= day && day <= edition.end) return 0;
  return edition.start > day ? dayDiff(edition.start, day) : -dayDiff(day, edition.end);
}

/**
 * Lo que cae cerca de una fecha: lo **anunciado** a ±`days` días y lo que se celebró **hace un
 * año** por esas fechas, que es lo que probablemente se repita. Una conferencia que ya ha
 * anunciado su edición no sale además en "hace un año". `matches`: cumple los filtros (misma
 * temática, misma zona…), que es la competencia directa.
 */
export function findClashes(editions = [], day, { days = 7, ids = new Set(), today } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? "")) return { announced: [], lastYear: [] };
  const near = (edition, center) => Math.abs(distanceTo(edition, center)) <= days;
  const decorate = (edition, center) => ({ ...edition, distance: distanceTo(edition, center), matches: belongs(edition, ids) });
  const byDistance = (a, b) => Math.abs(a.distance) - Math.abs(b.distance) || (a.start < b.start ? -1 : 1);

  const announced = editions.filter((edition) => !edition.past && near(edition, day)).map((edition) => decorate(edition, day));
  const announcedKeys = new Set(announced.map(conferenceKey));
  const yearAgo = shiftYear(day, -1);
  const lastYear = editions
    .filter((edition) => (edition.past || (today && edition.end < today)) && near(edition, yearAgo) && !announcedKeys.has(conferenceKey(edition)))
    .map((edition) => decorate(edition, yearAgo));
  return { announced: announced.sort(byDistance), lastYear: lastYear.sort(byDistance) };
}

/**
 * Festivos a ±`days` días: los nacionales y los de las comunidades autónomas pedidas (o todos
 * los autonómicos si no se pide ninguna). `years`: el estado de cada año que toca la ventana,
 * para avisar de lo que falta o es previsión.
 */
export function holidaysNear(holidays = {}, day, { days = 7, regions = [] } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? "")) return { items: [], years: [] };
  const from = addDays(day, -days);
  const to = addDays(day, days);
  const wanted = new Set(regions);
  const items = (holidays.items ?? []).filter((holiday) => holiday.date >= from && holiday.date <= to)
    .filter((holiday) => holiday.regions === null || wanted.size === 0 || holiday.regions.some((region) => wanted.has(region)))
    .map((holiday) => ({
      ...holiday,
      regions: holiday.regions && wanted.size > 0 ? holiday.regions.filter((region) => wanted.has(region)) : holiday.regions,
    }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const years = [...new Set([from.slice(0, 4), to.slice(0, 4)])].map((year) => ({
    year: Number(year),
    status: holidays.years?.[year]?.status ?? "missing",
  }));
  return { items, years };
}

/** Fecha de ejemplo al pulsar un mes: el día 15 de la próxima vez que llegue ese mes. */
export function nextMidMonth(month, today) {
  const year = Number(today.slice(0, 4));
  const candidate = `${year}-${String(month).padStart(2, "0")}-15`;
  return candidate >= today ? candidate : `${year + 1}-${String(month).padStart(2, "0")}-15`;
}

/**
 * Las coincidencias de `findClashes`, por provincia (mapa de «comprobar una fecha»): qué se ha
 * anunciado y qué se celebró hace un año en cada una. Una edición con varias provincias cuenta en
 * todas; las que no tienen provincia se cuentan aparte (`unplaced`): el mapa no puede ponerlas.
 */
export function clashesByProvince({ announced = [], lastYear = [] } = {}) {
  const byProvince = new Map();
  let unplaced = 0;
  const add = (edition, kind) => {
    if (!edition.provinceIds?.length) {
      unplaced += 1;
      return;
    }
    for (const provinceId of edition.provinceIds) {
      const entry = byProvince.get(provinceId) ?? { announced: [], lastYear: [] };
      entry[kind].push(edition);
      byProvince.set(provinceId, entry);
    }
  };
  announced.forEach((edition) => add(edition, "announced"));
  lastYear.forEach((edition) => add(edition, "lastYear"));
  return { byProvince, unplaced };
}
