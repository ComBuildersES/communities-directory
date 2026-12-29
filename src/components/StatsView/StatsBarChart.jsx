import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { STATS_NONE } from "../../lib/directoryStats.js";
import { formatStatValue, visibleRows } from "../../lib/statsView.js";

/**
 * Barras horizontales ordenadas. Cada barra es un botón que alterna ese valor en los filtros
 * del directorio: lo que se pulsa aparece como chip en la barra de resultados.
 *
 * Es a la vez la gráfica y su tabla: cada fila lleva su etiqueta y su número en texto, así
 * que ningún valor depende del color ni de un tooltip para leerse.
 */
/**
 * `display` cambia la lectura sin cambiar la gráfica: la sección de territorio la usa para
 * pintar comunidades por 100.000 habitantes (`{ rows, max, valueOf, format }`).
 */
export function StatsBarChart({ field, stats, limit, labelFor, onToggle, metric, locale, display = null }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const titleId = useId();
  const allRows = display?.rows ?? stats.rows;
  const max = display?.max ?? stats.max;
  const valueOf = display?.valueOf ?? ((row) => row.count);
  const format = display?.format ?? ((row) => formatStatValue(row.count, stats.total, { metric, locale }));
  const rows = visibleRows(allRows, { limit, expanded });
  const hiddenCount = allRows.length - rows.length;
  const hint = t(`stats.charts.${field}.hint`, { defaultValue: "" });

  return (
    <section className="stats-chart" aria-labelledby={titleId}>
      <h4 id={titleId} className="stats-chart-title">{t(`stats.charts.${field}.title`)}</h4>
      {hint && <p className="stats-chart-hint">{hint}</p>}
      {allRows.length === 0 ? (
        <p className="stats-chart-empty">{t("stats.chart.empty")}</p>
      ) : (
        <ul className="stats-bars">
          {rows.map((row) => {
            const label = labelFor(field, row.value);
            const value = valueOf(row);
            const width = max > 0 ? Math.max((value / max) * 100, value > 0 ? 1.5 : 0) : 0;
            const isNone = row.value === STATS_NONE;
            return (
              <li key={row.value}>
                <button
                  type="button"
                  className={`stats-bar${row.selected ? " stats-bar--selected" : ""}${isNone ? " stats-bar--none" : ""}`}
                  aria-pressed={row.selected}
                  disabled={row.count === 0 && !row.selected}
                  onClick={() => onToggle(field, row.value, row.selected)}
                  // El título lleva siempre las dos lecturas: con el porcentaje en la barra, el
                  // número sigue a un paso.
                  title={t(row.selected ? "stats.chart.remove" : "stats.chart.add", {
                    label, count: row.count, share: formatStatValue(row.count, stats.total, { metric: "share", locale }),
                  })}
                >
                  <span className="stats-bar-label">
                    {row.selected && <i className="fas fa-check" aria-hidden="true" />}
                    {label}
                  </span>
                  <span className="stats-bar-track" aria-hidden="true">
                    <span className="stats-bar-fill" style={{ width: `${width}%` }} />
                  </span>
                  <span className="stats-bar-count">{format(row)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {(hiddenCount > 0 || expanded) && (
        <button type="button" className="stats-chart-more" onClick={() => setExpanded((current) => !current)}
          aria-expanded={expanded}>
          {expanded ? t("stats.chart.showLess") : t("stats.chart.showAll", { count: allRows.length })}
        </button>
      )}
      <ChartNotes stats={stats} />
    </section>
  );
}

/**
 * Lo que la gráfica no enseña como barra, dicho en voz alta: un campo vacío no significa "no",
 * y las generalistas suman en todas las barras porque el filtro también las incluye.
 */
function ChartNotes({ stats }) {
  const { t } = useTranslation();
  const notes = [];
  if (stats.missing > 0) notes.push(t("stats.chart.missing", { count: stats.missing }));
  if (stats.generalists > 0) notes.push(t("stats.chart.generalists", { count: stats.generalists }));
  if (notes.length === 0) return null;
  return <p className="stats-chart-notes">{notes.join(" · ")}</p>;
}
