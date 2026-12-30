import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { formatRatio, RELATIVE_CLASS_KEYS } from "../../lib/population.js";
import { buildTopicRegionMatrix } from "../../lib/topicMatrix.js";
import { RELATIVE_COLORS } from "./statsMapColors.js";

// En los dos extremos de la divergente el número va en blanco; en los claros, en el del texto.
const DARK_CLASSES = new Set([0, 4]);

/**
 * Familia de temática × comunidad autónoma (`buildTopicRegionMatrix`): en cada celda cuántas hay
 * y, por color, si es más o menos de lo que pesa la familia en España. Mismos cinco tramos y
 * colores que «frente a la media»: el gris es «como en España». Rayada: no se compara (zona con
 * pocas dedicadas, o donde no tocaría ni una).
 *
 * Es una tabla de verdad (`<table>`): se lee con lector de pantalla fila a fila, y cada celda es
 * un botón que filtra familia + zona. En móvil no cabe (17 columnas) y lo dice.
 */
export function StatsTopicMatrix({ data, index, filters, labelFor, onToggle, locale }) {
  const { t } = useTranslation();
  const matrix = useMemo(() => buildTopicRegionMatrix({ data, index, filters }), [data, index, filters]);
  const number = (value) => new Intl.NumberFormat(locale).format(value);
  const percent = (value) => new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(value);

  if (matrix.rows.length === 0) return <p className="stats-panel-note">{t("stats.matrix.empty")}</p>;

  const select = (family, region) => {
    const row = matrix.rows.find((entry) => entry.value === family);
    const column = matrix.columns.find((entry) => entry.value === region);
    const both = row.selected && column.selected;
    // Pulsar la celda ya filtrada la quita; si no, deja esa familia y esa zona.
    if (both || !row.selected) onToggle("tagFamilies", family, row.selected);
    if (both || !column.selected) onToggle("regions", region, column.selected);
  };

  return (
    <section className="stats-chart stats-chart--wide stats-matrix" aria-labelledby="stats-matrix-title">
      <h4 id="stats-matrix-title" className="stats-chart-title">{t("stats.matrix.title")}</h4>
      <p className="stats-chart-hint">{t("stats.matrix.hint", { total: number(matrix.total) })}</p>
      <p className="stats-matrix-mobile stats-panel-note">{t("stats.matrix.mobile", { count: matrix.columns.length })}</p>
      <div className="stats-matrix-scroll">
        <table className="stats-matrix-table">
          <caption className="is-sr-only">{t("stats.matrix.caption")}</caption>
          <thead>
            <tr>
              <th scope="col" className="stats-matrix-corner"><span className="is-sr-only">{t("stats.matrix.corner")}</span></th>
              {matrix.columns.map((column) => (
                <th key={column.value} scope="col" className={`stats-matrix-col${column.selected ? " stats-matrix-col--selected" : ""}`}
                  title={t("stats.matrix.columnTitle", { zone: labelFor("regions", column.value), count: column.total })}>
                  <span className="stats-matrix-col-label">{labelFor("regions", column.value)}</span>
                  <span className="stats-matrix-col-total">{column.total}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.rows.map((row) => (
              <tr key={row.value} className={row.selected ? "stats-matrix-row--selected" : undefined}>
                <th scope="row" className="stats-matrix-row">
                  {labelFor("tagFamilies", row.value)} <span className="stats-matrix-row-share">{percent(row.share)}</span>
                </th>
                {row.cells.map((cell) => {
                  const zone = labelFor("regions", cell.region);
                  const family = labelFor("tagFamilies", row.value);
                  const reading = cell.comparable
                    ? t("stats.matrix.cellTitle", { count: cell.count, zone, family, share: percent(cell.share), national: percent(row.share), ratio: formatRatio(cell.share, row.share, locale), level: t(`stats.map.relative.${RELATIVE_CLASS_KEYS[cell.cls]}`) })
                    : t("stats.matrix.cellTitleWeak", { count: cell.count, zone, family });
                  const selected = row.selected && matrix.columns.find((column) => column.value === cell.region)?.selected;
                  return (
                    <td key={cell.region}>
                      <button type="button" aria-pressed={Boolean(selected)} title={reading} aria-label={reading}
                        className={`stats-matrix-cell${cell.comparable ? "" : " stats-matrix-cell--weak"}${selected ? " stats-matrix-cell--selected" : ""}`}
                        style={cell.comparable ? { background: RELATIVE_COLORS[cell.cls], color: DARK_CLASSES.has(cell.cls) ? "#fff" : "#1f2a37" } : undefined}
                        onClick={() => select(row.value, cell.region)}>
                        {/* Un 0 comparable es un dato (tocaría alguna); sin comparar, la celda vacía basta. */}
                        {cell.count > 0 || cell.comparable ? cell.count : ""}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="stats-matrix-legend" aria-label={t("stats.matrix.legend")}>
        {RELATIVE_COLORS.map((color, position) => (
          <li key={color}><span className="stats-matrix-swatch" style={{ background: color }} aria-hidden="true" />{t(`stats.map.relative.${RELATIVE_CLASS_KEYS[position]}`)}</li>
        ))}
        <li><span className="stats-matrix-swatch stats-matrix-cell--weak" aria-hidden="true" />{t("stats.matrix.weak", { min: matrix.minSample })}</li>
      </ul>
      <p className="stats-chart-notes">
        {t("stats.matrix.note", { generalists: matrix.generalists, untagged: matrix.untagged })}
        {matrix.emptyRegions.length > 0 && <> {t("stats.matrix.emptyRegions", { list: new Intl.ListFormat(locale, { type: "conjunction" }).format(matrix.emptyRegions.map((value) => labelFor("regions", value))) })}</>}
      </p>
    </section>
  );
}
