/**
 * Matriz familia de temática × comunidad autónoma: en cada celda, cuántas comunidades de esa
 * zona son de esa familia, y si eso es más o menos de lo que pesa la familia en España
 * (cociente de localización, como el mapa de especialización, pero todas las familias a la vez).
 * Responde «¿en qué es fuerte cada zona?» sin elegir antes la familia.
 *
 * Mismos criterios que `topicSpecialization.js`:
 * - Cuentan las **dedicadas**: con alguna familia y no generalistas. Una generalista está en
 *   todas las familias (el filtro la incluye) y haría que todas las zonas se parecieran.
 * - Se cuenta con los filtros del panel **menos** territorio y temática: si no, cada zona sólo
 *   tendría comunidades de lo filtrado.
 * - Una zona con menos de `minSample` dedicadas no se compara (con 4, una mueve el peso un 25 %).
 * - Una celda en la que lo esperable no llega a una comunidad tampoco: «0 donde tocaría 0,6» no
 *   es un hueco, es una zona pequeña.
 *
 * Al pulsar una celda se filtra familia + zona, y el listado **sí** incluye las generalistas
 * (es lo que hace el filtro); la sección lo dice.
 */
import { searchFaceted } from "../data/searchFaceted.js";
import { relativeClassFor } from "./population.js";
import { domainFor, isValueSelected, withoutFilter } from "./statsView.js";
import { SPECIALIZATION_MIN_SAMPLE } from "./topicSpecialization.js";

const IGNORED_FIELDS = ["regions", "provinces", "tagFamilies", "tags"];

function withoutMatrixFilters(filters) {
  return IGNORED_FIELDS.reduce((next, field) => withoutFilter(next, field), filters);
}

export function buildTopicRegionMatrix({ data, index, filters = {}, minSample = SPECIALIZATION_MIN_SAMPLE, minExpected = 1 }) {
  const base = searchFaceted(data, index, withoutMatrixFilters(filters));
  const regionIds = domainFor("regions", {});
  const inDomain = new Set(regionIds);
  const columnTotals = new Map(regionIds.map((id) => [id, 0]));
  const cellCounts = new Map();
  const rowTotals = new Map();
  let total = 0;
  let generalists = 0;
  let untagged = 0;
  for (const community of base) {
    if (community.matchesAllTags) {
      generalists += 1;
      continue;
    }
    const families = [...new Set(community.tagFamilies ?? [])];
    if (families.length === 0) {
      untagged += 1;
      continue;
    }
    // En España, cada comunidad una vez; en cada zona en la que tenga sede, una vez.
    total += 1;
    for (const family of families) rowTotals.set(family, (rowTotals.get(family) ?? 0) + 1);
    const regions = [...new Set(community.regions ?? [])].filter((id) => inDomain.has(id));
    for (const region of regions) {
      columnTotals.set(region, columnTotals.get(region) + 1);
      for (const family of families) {
        const key = `${family}|${region}`;
        cellCounts.set(key, (cellCounts.get(key) ?? 0) + 1);
      }
    }
  }

  // Una zona sin ninguna dedicada sería una columna entera vacía: se nombra aparte (`emptyRegions`),
  // salvo si está filtrada, que entonces tiene que verse.
  const allColumns = regionIds
    .map((value) => ({ value, total: columnTotals.get(value), sample: columnTotals.get(value) >= minSample, selected: isValueSelected(filters, "regions", value) }))
    .sort((a, b) => b.total - a.total || a.value.localeCompare(b.value));
  const columns = allColumns.filter((column) => column.total > 0 || column.selected);
  const emptyRegions = allColumns.filter((column) => column.total === 0 && !column.selected).map((column) => column.value);
  const rows = [...rowTotals.entries()]
    .map(([value, count]) => ({ value, total: count, share: total > 0 ? count / total : 0, selected: isValueSelected(filters, "tagFamilies", value) }))
    .sort((a, b) => b.total - a.total || a.value.localeCompare(b.value))
    .map((row) => ({
      ...row,
      cells: columns.map((column) => {
        const count = cellCounts.get(`${row.value}|${column.value}`) ?? 0;
        const share = column.total > 0 ? count / column.total : 0;
        const expected = column.total * row.share;
        const comparable = column.sample && expected >= minExpected;
        return {
          region: column.value,
          count,
          share,
          expected,
          comparable,
          ratio: comparable && row.share > 0 ? share / row.share : null,
          cls: comparable ? relativeClassFor(share, row.share) : null,
        };
      }),
    }));
  return { columns, rows, total, generalists, untagged, emptyRegions, minSample };
}
