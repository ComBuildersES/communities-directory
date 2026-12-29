import { useId } from "react";
import { useTranslation } from "react-i18next";
import { describeChartInsight } from "../../lib/statsInsights.js";
import { assessChartSample, buildSegments, formatStatValue } from "../../lib/statsView.js";
import { buildWaffleCells } from "../../lib/statsChartViews.js";
import { SampleGuard } from "./SampleGuard.jsx";
import { ChartViewToggle } from "./ChartViewToggle.jsx";
import { useChartView } from "./useChartView.js";
import { segmentColor } from "./statsMapColors.js";

/**
 * Barra al 100 %: para dimensiones de un valor por comunidad y pocas categorías (formato,
 * estado, ámbito…), donde la pregunta es el reparto y no el ranking. Con filtros además de la
 * base salen dos barras, lo que se mira encima de la base, para comparar repartos.
 *
 * Los controles son las entradas de la leyenda (etiqueta, número y color). Los segmentos
 * también se pueden pulsar con el ratón, pero quedan fuera del orden de tabulación: serían el
 * mismo botón dos veces.
 */
export function StatsSegmentedBar({ field, stats, labelFor, onToggle, metric, locale }) {
  const { t } = useTranslation();
  const titleId = useId();
  const view = useChartView(field, "segments");
  const hint = t(`stats.charts.${field}.hint`, { defaultValue: "" });
  const current = buildSegments(stats.rows, field);
  // Aquí la frase no cambia colores: en una barra al 100 % el color es el del valor.
  const insight = describeChartInsight(stats, field, { labelFor, locale });
  const reference = stats.hasReference ? buildSegments(stats.rows, field, { key: "referenceCount" }) : null;
  const shareText = (count, total) => formatStatValue(count, total, { metric: "share", locale });
  const valueText = (count, total) => formatStatValue(count, total, { metric, locale });

  const renderBar = (segments, total, label, isReference = false) => (
    <div className="stats-stack-row">
      {label && <span className="stats-stack-label">{label}</span>}
      <div className="stats-stack" aria-hidden="true">
        {segments.filter((segment) => segment.count > 0).map((segment) => (
          <button key={segment.value} type="button" tabIndex={-1}
            className={`stats-stack-segment${segment.selected && !isReference ? " stats-stack-segment--selected" : ""}`}
            style={{ flexGrow: segment.count, background: segmentColor(field, segment) }}
            title={`${labelFor(field, segment.value)}: ${segment.count} (${shareText(segment.count, total)})`}
            onClick={() => onToggle(field, segment.value, segment.selected)} />
        ))}
      </div>
    </div>
  );

  // Cuadrícula de 100: una celda por cada 1 %, en el mismo orden y color que la barra. Como la
  // barra, es la figura; los controles siguen siendo la leyenda.
  const renderWaffle = (segments, label) => {
    const cells = buildWaffleCells(segments);
    return (
      <figure className="stats-waffle-figure">
        <div className="stats-waffle" aria-hidden="true">
          {cells.flatMap((segment) => Array.from({ length: segment.cells }, (_, index) => (
            <span key={`${segment.value}-${index}`} className="stats-waffle-cell"
              style={{ background: segmentColor(field, segment) }} />
          )))}
        </div>
        {label && <figcaption className="stats-stack-label">{label}</figcaption>}
      </figure>
    );
  };

  return (
    <section className="stats-chart stats-chart--stack" aria-labelledby={titleId}>
      <div className="stats-chart-head">
        <h4 id={titleId} className="stats-chart-title">{t(`stats.charts.${field}.title`)}</h4>
        <ChartViewToggle field={field} kind="segments" />
      </div>
      {insight && <p className="stats-chart-insight">{t(`stats.insight.${insight.key}`, insight.values)}</p>}
      {hint && <p className="stats-chart-hint">{hint}</p>}
      <SampleGuard assessment={assessChartSample(stats, field)} hasSelection={stats.rows.some((row) => row.selected)}>
      {stats.total === 0 && !reference ? (
        <p className="stats-chart-empty">{t("stats.chart.empty")}</p>
      ) : view === "waffle" ? (
        <div className="stats-waffles">
          {renderWaffle(current, reference ? t("stats.chart.stackCurrent") : null)}
          {reference && renderWaffle(reference, t("stats.chart.stackReference"))}
        </div>
      ) : (
        <div className="stats-stack-bars">
          {renderBar(current, stats.total, reference ? t("stats.chart.stackCurrent") : null)}
          {reference && renderBar(reference, stats.referenceTotal, t("stats.chart.stackReference"), true)}
        </div>
      )}
      <ul className="stats-stack-legend">
        {current.map((segment) => {
          const label = labelFor(field, segment.value);
          const referenceSegment = reference?.find((entry) => entry.value === segment.value);
          if (segment.count === 0 && !segment.selected && !referenceSegment?.count) return null;
          return (
            <li key={segment.value}>
              <button type="button" aria-pressed={segment.selected}
                className={`stats-stack-item${segment.selected ? " stats-stack-item--selected" : ""}`}
                disabled={segment.count === 0 && !segment.selected}
                onClick={() => onToggle(field, segment.value, segment.selected)}
                title={t(segment.selected ? "stats.chart.remove" : "stats.chart.add", {
                  label, count: segment.count, share: shareText(segment.count, stats.total),
                })}>
                <span className="stats-stack-swatch" style={{ background: segmentColor(field, segment) }} aria-hidden="true" />
                <span className="stats-stack-item-label">
                  {segment.selected && <i className="fas fa-check" aria-hidden="true" />}
                  {label}
                </span>
                <span className="stats-stack-item-value">
                  {valueText(segment.count, stats.total)}
                  {referenceSegment && (
                    <small> {t("stats.chart.referenceShort", { value: valueText(referenceSegment.count, stats.referenceTotal) })}</small>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      </SampleGuard>
    </section>
  );
}
