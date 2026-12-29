/**
 * Columnas para lo que va en el tiempo (meses, semanas): el tiempo se lee de izquierda a
 * derecha, y en barras horizontales enero quedaba arriba y diciembre abajo, como un ranking.
 *
 * Cada columna lleva su número encima (si caben) y su etiqueta debajo; el `title` y un texto
 * para lectores de pantalla dicen lo mismo, así que nada depende del color.
 *
 * `rows`: `{ key, label, title, up, down?, ghost?, selected?, onClick? }`.
 * - `down` hace la gráfica **divergente** (lo que entra arriba, lo que sale abajo, mismo eje).
 * - `ghost`: la misma columna sin los filtros que no son la base, en gris detrás.
 * - `labelEvery`: con muchas columnas, una etiqueta cada N (la primera y la última siempre).
 */
export function StatsColumns({ rows = [], max, ariaLabel, labelEvery = 1, showValues = rows.length <= 14, tone = "in" }) {
  const scale = Math.max(1, max ?? Math.max(...rows.map((row) => Math.max(row.up ?? 0, row.down ?? 0, row.ghost ?? 0))));
  const diverging = rows.some((row) => row.down != null);
  const height = (value) => `${value > 0 ? Math.max((value / scale) * 100, 2) : 0}%`;

  return (
    <ul className={`stats-columns${diverging ? " stats-columns--diverging" : ""}`} aria-label={ariaLabel}
      style={{ gridTemplateColumns: `repeat(${Math.max(1, rows.length)}, minmax(0, 1fr))` }}>
      {rows.map((row, position) => {
        const Tag = row.onClick ? "button" : "div";
        const labelled = position % labelEvery === 0 || position === rows.length - 1;
        return (
          <li key={row.key}>
            <Tag {...(row.onClick ? { type: "button", onClick: row.onClick, "aria-pressed": Boolean(row.selected) } : {})}
              className={`stats-column${row.selected ? " stats-column--selected" : ""}${row.onClick ? "" : " stats-column--static"}`}
              title={row.title}>
              <span className="stats-column-plot stats-column-plot--up" aria-hidden="true">
                {row.ghost != null && <span className="stats-column-ghost" style={{ height: height(row.ghost) }} />}
                <span className={`stats-column-fill stats-column-fill--${tone}`} style={{ height: height(row.up ?? 0) }}>
                  {showValues && row.up > 0 && <span className="stats-column-value">{diverging ? `+${row.up}` : row.up}</span>}
                </span>
              </span>
              {diverging && (
                <span className="stats-column-plot stats-column-plot--down" aria-hidden="true">
                  <span className="stats-column-fill stats-column-fill--out" style={{ height: height(row.down ?? 0) }}>
                    {showValues && row.down > 0 && <span className="stats-column-value">−{row.down}</span>}
                  </span>
                </span>
              )}
              <span className="stats-column-label" aria-hidden="true">{labelled ? row.label : ""}</span>
              <span className="is-sr-only">{row.title}</span>
            </Tag>
          </li>
        );
      })}
    </ul>
  );
}
