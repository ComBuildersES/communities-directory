import { classIndexFor } from "../../lib/population.js";
import { CANARY_TILE_IDS, PROVINCE_TILE_GRID, PROVINCE_TILES } from "../../lib/statsChartViews.js";
import { CHOROPLETH_COLORS, CHOROPLETH_ZERO } from "./statsMapColors.js";

/**
 * Teselas: una celda igual por provincia, con los mismos colores, cortes y lectura (número o
 * por 100.000 hab.) que el mapa. En el coroplético la superficie pesa (Badajoz frente a
 * Madrid) y Ceuta y Melilla no se ven; aquí todas pesan lo mismo, y no se carga ArcGIS.
 *
 * Cada tesela es un botón que filtra por esa provincia, como en el mapa; su nombre completo y
 * su valor van en el `aria-label` y en el `title`, el código de matrícula es sólo la etiqueta.
 */
export function StatsTiles({ values, breaks, selected, describe, formatValue, onToggleProvince }) {
  return (
    <div className="stats-tiles" style={{ "--tile-columns": PROVINCE_TILE_GRID.columns, "--tile-rows": PROVINCE_TILE_GRID.rows }}>
      {Object.entries(PROVINCE_TILES).map(([provinceId, [column, row, code]]) => {
        const value = values.get(provinceId) ?? 0;
        const classIndex = classIndexFor(value, breaks);
        const isSelected = selected.has(provinceId);
        const label = describe(provinceId);
        return (
          <button key={provinceId} type="button"
            className={`stats-tile${classIndex >= 2 ? " stats-tile--dark" : ""}${isSelected ? " stats-tile--selected" : ""}${CANARY_TILE_IDS.has(provinceId) ? " stats-tile--canary" : ""}`}
            style={{ gridColumn: column + 1, gridRow: row + 1, background: classIndex < 0 ? CHOROPLETH_ZERO : CHOROPLETH_COLORS[classIndex] }}
            aria-pressed={isSelected} aria-label={label} title={label}
            onClick={() => onToggleProvince(provinceId)}>
            <span className="stats-tile-code" aria-hidden="true">{code}</span>
            <span className="stats-tile-value" aria-hidden="true">{formatValue(value)}</span>
          </button>
        );
      })}
    </div>
  );
}
