/**
 * Hechos que se publican en los feeds de novedades (#350), derivados del historial de git.
 *
 * Un feed avisa de **hechos**, no de commits: una comunidad que se suma, que deja de estar
 * activa, que se fusiona, que vuelve o que sale del directorio. Una corrección de URL, un lote
 * de etiquetado o un `lastReviewed` nuevo no son novedad para quien se suscribe: los lotes
 * tocan 100+ fichas y ahogarían el feed (el mismo problema que `isNoiseCommitSubject` resuelve
 * en el changelog).
 *
 * Todo lo de aquí es puro: recibe lo que había antes y después de cada commit y devuelve los
 * hechos. Leer el git es cosa de `scripts/generate-feeds.js`.
 */

export const SOURCE_PREFIX = 'data/communities/';
export const DELETED_PREFIX = 'data/deleted-communities/';

export const EVENT_TYPES = ['added', 'inactive', 'merged', 'reactivated', 'deleted'];

/**
 * Las altas de una comunidad ya inactiva o fusionada se registran por memoria histórica, no
 * porque haya algo a lo que acercarse: avisar de ellas es ruido.
 */
const SILENT_ADDED_STATUSES = new Set(['inactive', 'merged']);

/** Estados desde los que volver a `active` es noticia. */
const REACTIVATION_FROM = new Set(['inactive', 'merged', 'unknown']);

export function slugFromPath(filePath = '') {
  return filePath.split('/').pop().replace(/\.json$/, '');
}

function hasId(record) {
  return Number.isInteger(record?.id);
}

/**
 * El cambio de `status` que merece entrada, o `null`.
 *
 * `unknown` no se anuncia en ninguna dirección: dice "no sabemos", y un feed que avisa de que
 * no sabemos algo no ayuda a nadie (el lote de 26 fichas a `unknown` era justo eso).
 */
export function classifyStatusChange(before, after) {
  const from = before?.status;
  const to = after?.status;
  if (!from || !to || from === to) return null;
  if (to === 'inactive') return 'inactive';
  if (to === 'merged') return 'merged';
  if (to === 'active' && REACTIVATION_FROM.has(from)) return 'reactivated';
  return null;
}

/**
 * Hechos de un commit.
 *
 * - `changes`: `[{ status: 'A' | 'M' | 'D', path }]`, sin detección de renombrados.
 * - `before` / `after`: `Map(path → registro)` en el padre y en el commit.
 * - `parentHasId(id)`: si el padre ya tenía ese id. Solo se pregunta por altas que traen id,
 *   que es lo que distingue un alta de verdad de la migración a un fichero por comunidad
 *   (#437), donde 600+ ficheros nacieron con un id que ya existía en el bundle.
 *
 * Devuelve `{ events, idAssignments }`. `idAssignments` son las fichas que pasaron de
 * `id: null` a un id (el job de asignación en master): es lo que permite enlazar un alta, que
 * nace sin id, con su ficha.
 */
export function classifyCommitChanges({ changes = [], before = new Map(), after = new Map(), parentHasId = () => false }) {
  const events = [];
  const idAssignments = [];

  const removedById = new Map();
  const removedBySlug = new Map();
  const addedIds = new Set();
  const deletedRecordsById = new Map();
  const deletedRecordsBySlug = new Map();

  for (const change of changes) {
    if (change.path.startsWith(DELETED_PREFIX) && change.status === 'A') {
      const record = after.get(change.path);
      if (!record) continue;
      if (hasId(record)) deletedRecordsById.set(record.id, record);
      deletedRecordsBySlug.set(slugFromPath(change.path), record);
    }
    if (!change.path.startsWith(SOURCE_PREFIX)) continue;
    if (change.status === 'D') {
      const record = before.get(change.path);
      if (!record) continue;
      if (hasId(record)) removedById.set(record.id, { path: change.path, record });
      removedBySlug.set(slugFromPath(change.path), { path: change.path, record });
    }
    if (change.status === 'A') {
      const record = after.get(change.path);
      if (hasId(record)) addedIds.add(record.id);
    }
  }

  for (const change of changes) {
    if (!change.path.startsWith(SOURCE_PREFIX)) continue;
    const slug = slugFromPath(change.path);

    if (change.status === 'A') {
      const record = after.get(change.path);
      if (!record || record.hidden === true) continue;

      // Renombrado: el mismo id sale por un fichero y entra por otro.
      const renamedFrom = hasId(record) ? removedById.get(record.id) : null;
      if (renamedFrom) {
        const type = classifyStatusChange(renamedFrom.record, record);
        if (type) events.push({ type, path: change.path, slug, id: record.id, record, previous: renamedFrom.record });
        continue;
      }

      if (hasId(record) && parentHasId(record.id)) continue;
      if (SILENT_ADDED_STATUSES.has(record.status)) continue;
      events.push({ type: 'added', path: change.path, slug, id: hasId(record) ? record.id : null, record });
      continue;
    }

    if (change.status === 'M') {
      const previous = before.get(change.path);
      const record = after.get(change.path);
      if (!previous || !record) continue;
      if (!hasId(previous) && hasId(record)) idAssignments.push({ path: change.path, id: record.id });
      if (record.hidden === true) continue;
      const type = classifyStatusChange(previous, record);
      if (type) events.push({ type, path: change.path, slug, id: hasId(record) ? record.id : null, record, previous });
      continue;
    }

    if (change.status === 'D') {
      const previous = before.get(change.path);
      if (!previous || previous.hidden === true) continue;
      if (hasId(previous) && addedIds.has(previous.id)) continue; // renombrado, ya contado
      // Solo es una baja si quedó registrada como tal; si no, desapareció por otro motivo y
      // llamarlo baja sería mentir (mismo criterio que el changelog).
      const tombstone =
        (hasId(previous) && deletedRecordsById.get(previous.id)) || deletedRecordsBySlug.get(slug) || null;
      if (!tombstone) continue;
      events.push({
        type: 'deleted',
        path: change.path,
        slug,
        id: hasId(previous) ? previous.id : null,
        record: previous,
        tombstone,
      });
    }
  }

  return { events, idAssignments };
}

/**
 * Hechos de una serie de commits, del más antiguo al más reciente, ya con fecha y con el id
 * resuelto para las altas que nacieron sin él.
 *
 * `commits`: `[{ hash, date, changes, before, after, parentHasId }]`.
 */
export function collectCommunityEvents(commits = []) {
  const events = [];
  const pendingByPath = new Map();

  for (const commit of commits) {
    const { events: commitEvents, idAssignments } = classifyCommitChanges(commit);

    for (const { path, id } of idAssignments) {
      for (const event of pendingByPath.get(path) ?? []) event.id = id;
      pendingByPath.delete(path);
    }

    for (const event of commitEvents) {
      const full = {
        ...event,
        hash: commit.hash,
        date: commit.date,
        guid: buildEventGuid(event.type, event.slug, commit.hash),
      };
      events.push(full);
      if (full.id === null) {
        const list = pendingByPath.get(full.path) ?? [];
        list.push(full);
        pendingByPath.set(full.path, list);
      }
    }
  }

  return events;
}

/**
 * Identificador de una entrada. Lleva el slug **de cuando ocurrió** y el commit en que llegó a
 * master, así que no cambia aunque la comunidad se renombre después: un lector de feeds que ve
 * otro id la enseña como entrada nueva, repetida.
 */
export function buildEventGuid(type, slug, hash) {
  return `tag:directory.communitybuilders.dev,2026:${type}/${slug}/${String(hash).slice(0, 12)}`;
}

/** Más reciente primero; a igual fecha, orden estable por id de entrada. */
export function sortEventsNewestFirst(events = []) {
  return [...events].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return a.guid < b.guid ? -1 : a.guid > b.guid ? 1 : 0;
  });
}
