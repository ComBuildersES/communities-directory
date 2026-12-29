import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { STATS_NONE } from "../../lib/directoryStats.js";
import { describeChartInsight } from "../../lib/statsInsights.js";
import { assessChartSample, barGeometry, formatStatValue, visibleRows } from "../../lib/statsView.js";
import { SampleGuard } from "./SampleGuard.jsx";
import { ChartViewToggle } from "./ChartViewToggle.jsx";
import { useChartView } from "./useChartView.js";

/**
 * Barras horizontales ordenadas. Cada barra es un botón que alterna ese valor en los filtros
 * del directorio: lo que se pulsa aparece como chip en la barra de resultados.
 *
 * Es a la vez la gráfica y su tabla: cada fila lleva su etiqueta y su número en texto, así
 * que ningún valor depende del color ni de un tooltip para leerse.
 */
/**
 * `display` cambia la lectura sin cambiar la gráfica: la sección de territorio la usa para
 * pintar comunidades por 100.000 habitantes (`{ rows, geometry, format }`).
 *
 * Con filtros además de la base, cada barra lleva detrás su **fantasma** (la misma barra sin
 * esos filtros) y el orden es el del fantasma: al filtrar, las filas no se mueven, sólo
 * encogen, y se ve de un vistazo qué ha cambiado (`barGeometry`, `sortStatRows`).
 */
export function StatsBarChart({ field, stats, limit, labelFor, onToggle, metric, locale, display = null }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const titleId = useId();
  const view = useChartView(field);
  const allRows = display?.rows ?? stats.rows;
  const geometry = display?.geometry ?? ((row) => barGeometry(row, stats, { metric }));
  const format = display?.format ?? ((row) => formatStatValue(row.count, stats.total, { metric, locale }));
  const rows = visibleRows(allRows, { limit, expanded });
  const hiddenCount = allRows.length - rows.length;
  const hint = t(`stats.charts.${field}.hint`, { defaultValue: "" });
  // La conclusión y el color dicen lo mismo: las barras que nombra la frase van en el azul de
  // siempre y las demás, en uno claro. En tasa por habitante no se afirma nada: en provincias
  // pequeñas una comunidad mueve la tasa, y la frase lo convertiría en titular.
  const insight = display ? null : describeChartInsight(stats, field, { labelFor, locale });
  const emphasis = insight ? new Set(insight.highlight.map((value) => String(value).toLowerCase())) : null;

  return (
    <section className="stats-chart" aria-labelledby={titleId}>
      <div className="stats-chart-head">
        <h4 id={titleId} className="stats-chart-title">{t(`stats.charts.${field}.title`)}</h4>
        <ChartViewToggle field={field} />
      </div>
      {insight && <p className="stats-chart-insight">{t(`stats.insight.${insight.key}`, insight.values)}</p>}
      {hint && <p className="stats-chart-hint">{hint}</p>}
      <SampleGuard assessment={assessChartSample(stats, field)} hasSelection={stats.rows.some((row) => row.selected)}>
      {allRows.length === 0 ? (
        <p className="stats-chart-empty">{t("stats.chart.empty")}</p>
      ) : (
        <ul className={`stats-bars${view === "lollipop" ? " stats-bars--lollipop" : ""}`}>
          {rows.map((row) => {
            const label = labelFor(field, row.value);
            const { width, reference, marker } = geometry(row);
            const isNone = row.value === STATS_NONE;
            const soft = emphasis && !isNone && !row.selected && !emphasis.has(String(row.value).toLowerCase());
            return (
              <li key={row.value}>
                <button
                  type="button"
                  className={`stats-bar${row.selected ? " stats-bar--selected" : ""}${isNone ? " stats-bar--none" : ""}${soft ? " stats-bar--soft" : ""}`}
                  aria-pressed={row.selected}
                  disabled={row.count === 0 && !row.selected}
                  onClick={() => onToggle(field, row.value, row.selected)}
                  // El título lleva siempre las dos lecturas: con el porcentaje en la barra, el
                  // número sigue a un paso.
                  title={[
                    t(row.selected ? "stats.chart.remove" : "stats.chart.add", {
                      label, count: row.count, share: formatStatValue(row.count, stats.total, { metric: "share", locale }),
                    }),
                    stats.hasReference && t("stats.chart.reference", {
                      count: row.referenceCount,
                      share: formatStatValue(row.referenceCount, stats.referenceTotal, { metric: "share", locale }),
                    }),
                  ].filter(Boolean).join(" · ")}
                >
                  <span className="stats-bar-label">
                    {row.selected && <i className="fas fa-check" aria-hidden="true" />}
                    {label}
                  </span>
                  <span className="stats-bar-track" aria-hidden="true">
                    {reference != null && <span className="stats-bar-ghost" style={{ width: `${reference}%` }} />}
                    <span className="stats-bar-fill" style={{ width: `${width}%` }} />
                    {marker != null && <span className="stats-bar-marker" style={{ left: `${marker}%` }} />}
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
      </SampleGuard>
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
