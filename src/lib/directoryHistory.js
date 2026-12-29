/**
 * Cómo cambia el directorio y qué actividad hay anunciada, para el panel de estadísticas.
 * Lógica pura sobre los dos JSON que ya publica el build: `feeds/events.json` (hechos: altas,
 * pasos a inactiva, fusiones, vueltas a activa y bajas) y `feeds/agenda.json` (eventos por
 * venir de los feeds OTE). No hay cálculo nuevo en el build.
 *
 * **El historial empieza en el corte**, y se dice: antes de la migración "una comunidad, un
 * fichero" (#437) todo vivía en un único JSON y el git no distingue un alta de una edición.
 * Una gráfica que empezara antes enseñaría un directorio que "nace" ese día con 600 altas.
 */

import { isUpcomingEvent } from "../components/CommunityModal/oteEvents.js";

/** Día de la migración #437: el primer día con historia fiable por comunidad. */
export const DIRECTORY_HISTORY_START = "2026-11-05";
/** Ventana del historial que recorre el build (`HISTORY_SINCE` de `generate-feeds.js`). */
export const DIRECTORY_HISTORY_MONTHS = 18;

/** Hechos que suman al directorio vivo y los que restan. `unknown` no se anuncia (no se sabe). */
export const HISTORY_IN_TYPES = ["added", "reactivated"];
export const HISTORY_OUT_TYPES = ["inactive", "merged", "deleted"];

const DAY_MS = 86_400_000;
/** Con más de medio año de historia, las semanas son demasiadas filas: se pasa a meses. */
export const HISTORY_WEEKLY_LIMIT = 26;

/**
 * Desde cuándo hay historia: el corte, o el inicio de la ventana del build si ya lo ha
 * pasado (truncado al día 1 para que `events.json` no cambie cada día por esto).
 */
export function resolveHistorySince(now = new Date(), { start = DIRECTORY_HISTORY_START, months = DIRECTORY_HISTORY_MONTHS } = {}) {
  const window = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months, 1));
  const windowDay = window.toISOString().slice(0, 10);
  return windowDay > start ? windowDay : start;
}

function utcDay(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/** Lunes de la semana (ISO) de un día UTC. */
function weekStart(day) {
  const offset = (day.getUTCDay() + 6) % 7;
  return new Date(day.getTime() - offset * DAY_MS);
}

function monthStart(day) {
  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), 1));
}

const isoDay = (date) => date.toISOString().slice(0, 10);

/**
 * ¿Cuenta este hecho con los filtros? `ids`: las comunidades que cumplen los filtros del
 * directorio **sin el de estado** (el estado de hoy es justo lo que cuenta la historia: un alta
 * que luego pasó a inactiva sigue siendo un alta). `null` = sin filtros más allá de la base:
 * cuenta todo, bajas incluidas.
 *
 * Con filtros, una **baja** no cuenta: ya no está en el directorio y no hay con qué cruzarla.
 * El panel lo dice.
 */
function matches(event, ids) {
  if (!ids) return true;
  if (event.type === "deleted") return false;
  return ids.has(event.community?.id);
}

/**
 * Hechos por periodo, desde `since` hasta hoy. Devuelve:
 * - `granularity`: `week` o `month` (`HISTORY_WEEKLY_LIMIT`).
 * - `periods`: `[{ start, in, out, byType }]`, del más antiguo al más reciente, **con los
 *   vacíos**: una semana sin altas es un dato, no un hueco que cerrar.
 * - `totals`: por tipo, más `in`, `out` y `net`.
 * - `addedIds`: las altas, para "Ver estas N" (lista por `id`).
 * - `deletedExcluded`: bajas que no se cuentan por haber filtros.
 */
export function buildDirectoryHistory(events = [], { since = DIRECTORY_HISTORY_START, now = new Date(), ids = null } = {}) {
  const sinceDay = utcDay(`${since}T00:00:00Z`);
  const today = utcDay(now);
  const weeks = Math.ceil((today - weekStart(sinceDay)) / (7 * DAY_MS)) + 1;
  const granularity = weeks > HISTORY_WEEKLY_LIMIT ? "month" : "week";
  const bucketOf = granularity === "week" ? weekStart : monthStart;

  const periods = [];
  const byStart = new Map();
  for (let cursor = bucketOf(sinceDay); cursor <= today;) {
    const period = { start: isoDay(cursor), in: 0, out: 0, byType: {} };
    periods.push(period);
    byStart.set(period.start, period);
    cursor = granularity === "week"
      ? new Date(cursor.getTime() + 7 * DAY_MS)
      : new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1));
  }

  const totals = { in: 0, out: 0, net: 0 };
  const addedIds = [];
  let deletedExcluded = 0;
  for (const event of events) {
    const day = utcDay(event.date);
    if (!day || day < sinceDay || day > today) continue;
    const direction = HISTORY_IN_TYPES.includes(event.type) ? "in" : HISTORY_OUT_TYPES.includes(event.type) ? "out" : null;
    if (!direction) continue;
    if (!matches(event, ids)) {
      if (event.type === "deleted") deletedExcluded += 1;
      continue;
    }
    const period = byStart.get(isoDay(bucketOf(day)));
    if (!period) continue;
    period[direction] += 1;
    period.byType[event.type] = (period.byType[event.type] ?? 0) + 1;
    totals[direction] += 1;
    totals[event.type] = (totals[event.type] ?? 0) + 1;
    if (event.type === "added" && Number.isInteger(event.community?.id) && !addedIds.includes(event.community.id)) {
      addedIds.push(event.community.id);
    }
  }
  totals.net = totals.in - totals.out;
  const max = Math.max(1, ...periods.map((period) => Math.max(period.in, period.out)));
  return { since, granularity, periods, totals, addedIds, deletedExcluded, max };
}

/** Mes (`YYYY-MM`) del inicio de un evento OTE, con hora local o sin ella. */
function eventMonth(event) {
  const match = /^(\d{4})-(\d{2})/.exec(String(event?.startDate ?? ""));
  return match ? `${match[1]}-${match[2]}` : null;
}

function eventCommunityIds(event) {
  return (event?.source?.communities ?? []).map((community) => community?.id).filter(Number.isInteger);
}

/**
 * Eventos anunciados por mes, de este mes a `months` vista. Un evento cuenta si **alguna** de
 * las comunidades de su fuente cumple los filtros (`ids`; `null` = todas). `referenceIds`: lo
 * mismo con la base, para el fantasma.
 *
 * Lo cercano siempre sale más lleno: un meetup se anuncia con semanas, una conferencia con
 * meses. La gráfica dice lo **anunciado**, no lo que habrá, y el panel lo dice.
 */
export function buildAgendaByMonth(agenda, { now = new Date(), months = 12, ids = null, referenceIds = null, today } = {}) {
  const events = Array.isArray(agenda?.events) ? agenda.events : [];
  const day = today ?? isoDay(utcDay(now));
  const first = new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, 1));
  const rows = Array.from({ length: months }, (_, offset) => {
    const date = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + offset, 1));
    return { month: date.toISOString().slice(0, 7), count: 0, referenceCount: 0, online: 0 };
  });
  const byMonth = new Map(rows.map((row) => [row.month, row]));
  const inSet = (event, set) => !set || eventCommunityIds(event).some((id) => set.has(id));
  let total = 0;
  let referenceTotal = 0;
  for (const event of events) {
    if (!isUpcomingEvent(event, day)) continue;
    const row = byMonth.get(eventMonth(event));
    if (!row) continue;
    if (inSet(event, referenceIds)) {
      row.referenceCount += 1;
      referenceTotal += 1;
    }
    if (inSet(event, ids)) {
      row.count += 1;
      total += 1;
      if (event.attendanceMode === "online") row.online += 1;
    }
  }
  const max = Math.max(1, ...rows.map((row) => Math.max(row.count, row.referenceCount)));
  return { rows, total, referenceTotal, max };
}
