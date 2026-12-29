import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { assessSample, buildTopicGaps } from "../../lib/statsView.js";
import { SampleGuard } from "./SampleGuard.jsx";

/**
 * Huecos de temática en la zona filtrada (`buildTopicGaps`). Cada fila: la barra es lo que hay,
 * la marca es lo que tocaría por tamaño. Pulsar una temática la filtra: el mapa y las
 * provincias, que no se cuentan con su propio filtro, enseñan entonces dónde sí la hay.
 */
export function StatsTopicGaps({ data, index, filters, labelFor, onToggle, locale }) {
  const { t } = useTranslation();
  const gaps = useMemo(() => buildTopicGaps({ data, index, filters }), [data, index, filters]);
  const number = (value, digits = 0) => new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value);

  if (gaps.needsZone) {
    return <p className="stats-panel-note">{t("stats.gaps.needsZone")}</p>;
  }

  return (
    <section className="stats-chart stats-chart--wide" aria-labelledby="stats-gaps-title">
      <h4 id="stats-gaps-title" className="stats-chart-title">{t("stats.gaps.title")}</h4>
      <p className="stats-chart-hint">
        {t("stats.gaps.hint", { zone: number(gaps.zoneTotal), national: number(gaps.nationalTotal) })}
      </p>
      <SampleGuard assessment={assessSample({ known: gaps.zoneTagged, total: gaps.zoneTotal })} hasSelection={gaps.rows.some((row) => row.selected)}>
      {gaps.rows.length === 0 ? (
        <p className="stats-chart-empty">{t("stats.gaps.none")}</p>
      ) : (
        <ul className="stats-bars">
          {gaps.rows.map((row) => {
            const label = labelFor("tags", row.value);
            const width = gaps.max > 0 && row.count > 0 ? Math.max((row.count / gaps.max) * 100, 1.5) : 0;
            const marker = gaps.max > 0 ? (row.expected / gaps.max) * 100 : null;
            return (
              <li key={row.value}>
                <button type="button" aria-pressed={row.selected}
                  className={`stats-bar stats-bar--gap${row.selected ? " stats-bar--selected" : ""}`}
                  onClick={() => onToggle("tags", row.value, row.selected)}
                  title={t("stats.gaps.rowTitle", { label, count: row.count, expected: number(row.expected, 1), national: row.national })}>
                  <span className="stats-bar-label">
                    {row.selected && <i className="fas fa-check" aria-hidden="true" />}
                    {label}
                  </span>
                  <span className="stats-bar-track" aria-hidden="true">
                    <span className="stats-bar-ghost" style={{ width: `${marker}%` }} />
                    <span className="stats-bar-fill" style={{ width: `${width}%` }} />
                    {marker != null && <span className="stats-bar-marker" style={{ left: `${marker}%` }} />}
                  </span>
                  <span className="stats-bar-count">{t("stats.gaps.value", { count: row.count, expected: number(row.expected) })}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      </SampleGuard>
      <p className="stats-chart-notes">
        {[
          gaps.total > gaps.rows.length && t("stats.gaps.more", { count: gaps.total - gaps.rows.length }),
          gaps.generalists > 0 && t("stats.gaps.generalists", { count: gaps.generalists }),
          t("stats.gaps.caveat"),
        ].filter(Boolean).join(" · ")}
      </p>
    </section>
  );
}
