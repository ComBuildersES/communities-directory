import { useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { STATS_NONE } from "../../lib/directoryStats.js";
import { compareAxis, describeCompareInsight, GROUP_STYLES, MAX_SPLIT_GROUPS, SPLIT_FIELDS } from "../../lib/statsCompare.js";
import { buildChartStats, visibleRows } from "../../lib/statsView.js";

const percent = (value, locale) => new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(value);

/**
 * Marca de un grupo: color **y** forma. Con cuatro grupos el color solo no basta (el cuarto sólo
 * es legal con codificación secundaria), y en una fila de puntos se ven todos a la vez. Hueco si
 * el grupo tiene muestra insuficiente: se pinta, pero no se lee como un dato firme.
 */
export function GroupMarker({ position, size = 12, hollow = false }) {
  const { color, shape } = GROUP_STYLES[position] ?? GROUP_STYLES[0];
  const stroke = hollow ? { fill: "#fff", stroke: color, strokeWidth: 2 } : { fill: color, stroke: "#fff", strokeWidth: 1.5 };
  const half = size / 2;
  const inner = half - 1.5;
  let mark;
  if (shape === "square") mark = <rect x={half - inner * 0.85} y={half - inner * 0.85} width={inner * 1.7} height={inner * 1.7} {...stroke} />;
  else if (shape === "triangle") mark = <polygon points={`${half},${half - inner} ${half + inner},${half + inner * 0.8} ${half - inner},${half + inner * 0.8}`} {...stroke} />;
  else if (shape === "diamond") mark = <polygon points={`${half},${half - inner} ${half + inner},${half} ${half},${half + inner} ${half - inner},${half}`} {...stroke} />;
  else mark = <circle cx={half} cy={half} r={inner} {...stroke} />;
  return <svg className="stats-group-marker" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">{mark}</svg>;
}

/**
 * Gráfica comparada: una fila por valor, un punto por grupo sobre la misma escala, la raya gris
 * del total y, entre el menor y el mayor, una línea (con dos grupos es una gráfica de pesas). La
 * lectura en texto va debajo de cada fila: la gráfica es también su tabla.
 */
export function StatsCompareChart({ field, chart, limit, labelFor, groupLabel, onToggle, locale }) {
  const { t } = useTranslation();
  const titleId = useId();
  const [expanded, setExpanded] = useState(false);
  const rows = visibleRows(chart.rows, { limit, expanded });
  const hidden = chart.rows.length - rows.length;
  // El eje se escribe: sin números la posición sólo se comparaba a ojo (`compareAxis`).
  const { scale, ticks } = compareAxis(Math.max(0, ...chart.rows.map((row) => Math.max(row.referenceShare, ...row.shares))));
  // El punto se centra en su valor: en los extremos el carril reserva medio punto a cada lado.
  const position = (share) => `calc(6px + (100% - 12px) * ${Math.min(1, share / scale)})`;
  const insight = describeCompareInsight(chart, { labelFor, groupLabel, locale });
  const weak = chart.groups.map((group) => group.sample.level === "insufficient");
  const hint = t(`stats.charts.${field}.hint`, { defaultValue: "" });

  return (
    <section className="stats-chart stats-compare-chart" aria-labelledby={titleId}>
      <h4 id={titleId} className="stats-chart-title">{t(`stats.charts.${field}.title`)}</h4>
      {insight && <p className="stats-chart-insight">{t(`stats.compare.${insight.key}`, insight.values)}</p>}
      {hint && <p className="stats-chart-hint">{hint}</p>}
      {chart.rows.length === 0 ? (
        <p className="stats-chart-empty">{t("stats.chart.empty")}</p>
      ) : (
        <>
        <div className="stats-compare-axis" aria-hidden="true">
          <span className="stats-compare-axis-track">
            {ticks.map((tick) => <span key={tick} className="stats-compare-axis-tick" style={{ left: position(tick) }}>{percent(tick, locale)}</span>)}
          </span>
        </div>
        <ul className="stats-compare-rows">
          {rows.map((row) => {
            const label = labelFor(field, row.value);
            const min = Math.min(...row.shares);
            const max = Math.max(...row.shares);
            const reading = `${chart.groups.map((group, index) => `${groupLabel(group.value)}: ${percent(row.shares[index], locale)} (${row.counts[index]})`).join(" · ")} · ${t("stats.compare.reference")}: ${percent(row.referenceShare, locale)}`;
            return (
              <li key={row.value}>
                <button type="button" aria-pressed={row.selected}
                  className={`stats-compare-row${row.selected ? " stats-compare-row--selected" : ""}${row.value === STATS_NONE ? " stats-compare-row--none" : ""}`}
                  onClick={() => onToggle(field, row.value, row.selected)}
                  title={`${t(row.selected ? "stats.chart.remove" : "stats.compare.add", { label })} · ${reading}`}>
                  <span className="stats-compare-label">
                    {row.selected && <i className="fas fa-check" aria-hidden="true" />}
                    {label}
                  </span>
                  <span className="stats-compare-track" aria-hidden="true">
                    {ticks.map((tick) => <span key={tick} className="stats-compare-grid" style={{ left: position(tick) }} />)}
                    <span className="stats-compare-range" style={{ left: position(min), width: `calc((100% - 12px) * ${Math.min(1, max / scale) - Math.min(1, min / scale)})` }} />
                    <span className="stats-compare-total" style={{ left: position(row.referenceShare) }} />
                    {row.shares.map((share, index) => (
                      <span key={chart.groups[index].value} className="stats-compare-dot" style={{ left: position(share) }}>
                        <GroupMarker position={index} hollow={weak[index]} />
                      </span>
                    ))}
                  </span>
                  {/* Columnas fijas: una por grupo, en su orden, y la del total al final. Así se
                      baja por la columna de un grupo y se leen sus cifras, como en una tabla. */}
                  <span className="stats-compare-values" style={{ "--stats-compare-columns": chart.groups.length + 1 }}>
                    {row.shares.map((share, index) => (
                      <span key={chart.groups[index].value} className="stats-compare-value">
                        <GroupMarker position={index} size={11} hollow={weak[index]} /> {percent(share, locale)}
                      </span>
                    ))}
                    <span className="stats-compare-value stats-compare-value--reference">
                      <span className="stats-compare-reference-mark stats-compare-reference-mark--small" aria-hidden="true" /> {percent(row.referenceShare, locale)}
                    </span>
                  </span>
                  <span className="is-sr-only">{reading}</span>
                </button>
              </li>
            );
          })}
        </ul>
        </>
      )}
      {(hidden > 0 || expanded) && (
        <button type="button" className="stats-chart-more" onClick={() => setExpanded((current) => !current)} aria-expanded={expanded}>
          {expanded ? t("stats.chart.showLess") : t("stats.chart.showAll", { count: chart.rows.length })}
        </button>
      )}
      {chart.groups.some((group) => group.missing > 0) && (
        <p className="stats-chart-notes">
          {t("stats.compare.missing", { list: chart.groups.filter((group) => group.missing > 0).map((group) => `${groupLabel(group.value)} ${group.missing}`).join(" · ") })}
        </p>
      )}
    </section>
  );
}

/**
 * Lo que queda bajo la barra mientras se compara: una línea con los grupos (✕ para quitar uno, el
 * número abre su lista), el total y «Dejar de comparar» (cambiar los grupos es el botón de la barra). El selector
 * va en un diálogo: desplegado en la página empujaba el mapa media pantalla.
 */
export function StatsCompareSummary({ split, groups, labelFor, referenceTotal = 0, overlap = 0, generalistsExcluded = 0, onRemove, onShowGroup, onStop }) {
  const { t } = useTranslation();
  const comparing = groups.length >= 2;
  const notes = [
    t("stats.compare.note"),
    overlap > 0 ? t("stats.compare.overlap", { count: overlap }) : null,
    generalistsExcluded > 0 ? t("stats.compare.generalists", { count: generalistsExcluded }) : null,
    groups.some((group) => group.sample.level === "insufficient") ? t("stats.compare.small") : null,
  ].filter(Boolean);
  return (
    <div className="stats-compare-summary" aria-label={t("stats.compare.title")} role="group">
      {comparing ? (
        <ul className="stats-compare-summary-groups">
          {groups.map((group, position) => (
            <li key={group.value} className="stats-compare-summary-group">
              <GroupMarker position={position} hollow={group.sample.level === "insufficient"} />
              <span>{labelFor(split.field, group.value)}</span>
              <button type="button" className="stats-compare-group-count" onClick={() => onShowGroup(group)}
                title={t("stats.compare.showGroup", { count: group.total, label: labelFor(split.field, group.value) })}>
                {group.total}
              </button>
              <button type="button" className="stats-compare-group-remove" onClick={() => onRemove(group.value)}
                aria-label={t("stats.compare.remove", { label: labelFor(split.field, group.value) })}>
                <i className="fas fa-times" aria-hidden="true" />
              </button>
            </li>
          ))}
          <li className="stats-compare-summary-group stats-compare-summary-group--reference">
            <span className="stats-compare-reference-mark" aria-hidden="true" />
            <span>{t("stats.compare.reference")}</span>
            <span className="stats-compare-group-count stats-compare-group-count--static">{referenceTotal}</span>
          </li>
          <li>
            <span className="stats-compare-summary-info" tabIndex={0} title={notes.join(" ")} aria-label={notes.join(" ")}>
              <i className="fas fa-circle-info" aria-hidden="true" />
            </span>
          </li>
        </ul>
      ) : (
        <p className="stats-compare-note">{t("stats.compare.pickAnother")}</p>
      )}
      <span className="stats-compare-summary-actions">
        <button type="button" className="stats-rail-clear" onClick={onStop}>{t("stats.compare.stop")}</button>
      </span>
    </div>
  );
}

/**
 * «Comparar grupos», en un diálogo que abre la barra de herramientas: por qué se parte y qué valores (2 a 4). Los valores que se
 * ofrecen son los de esa dimensión con los filtros actuales, de más a menos.
 */
export function StatsComparePicker({ data, index, filters, split, labelFor, onChange, groups, overlap, generalistsExcluded, referenceTotal = 0, onShowGroup, inDialog = false, onDone = null }) {
  const { t, i18n } = useTranslation();
  const [field, setField] = useState(split?.field ?? "");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(!split);
  const values = useMemo(() => {
    if (!field) return [];
    const stats = buildChartStats({ data, index, filters, field });
    return [...stats.rows]
      .filter((row) => row.count > 0 && row.value !== STATS_NONE && !["unknown"].includes(String(row.value)))
      .sort((a, b) => b.count - a.count || String(a.value).localeCompare(String(b.value)));
  }, [field, data, index, filters]);
  const chosen = split?.field === field ? split.values : [];
  const normalizedQuery = query.trim().toLocaleLowerCase(i18n.resolvedLanguage);
  const shown = normalizedQuery
    ? values.filter((row) => labelFor(field, row.value).toLocaleLowerCase(i18n.resolvedLanguage).includes(normalizedQuery))
    : values;
  const toggleValue = (value) => {
    const next = chosen.includes(value) ? chosen.filter((entry) => entry !== value) : [...chosen, value].slice(0, MAX_SPLIT_GROUPS);
    onChange(next.length ? { field, values: next } : null);
  };
  const comparing = groups.length >= 2;

  return (
    <div className={`stats-rail-block stats-compare-picker${inDialog ? " stats-compare-picker--dialog" : ""}`}>
      <div className="stats-rail-block-head">
        <span className="stats-rail-caption">{t("stats.compare.title")}</span>
        {/* En el diálogo, dejar de comparar está en la línea de grupos de debajo de la barra. */}
        {split && !inDialog && (
          <button type="button" className="stats-rail-clear" onClick={() => { onChange(null); setEditing(true); }}>{t("stats.compare.stop")}</button>
        )}
      </div>

      {comparing && (
        <ul className="stats-compare-groups">
          {groups.map((group, position) => (
            <li key={group.value} className="stats-compare-group">
              <GroupMarker position={position} hollow={group.sample.level === "insufficient"} />
              <span className="stats-compare-group-label">{labelFor(split.field, group.value)}</span>
              <button type="button" className="stats-compare-group-count" onClick={() => onShowGroup(group)}
                title={t("stats.compare.showGroup", { count: group.total, label: labelFor(split.field, group.value) })}>
                {group.total}
              </button>
              <button type="button" className="stats-compare-group-remove" onClick={() => toggleValue(group.value)}
                aria-label={t("stats.compare.remove", { label: labelFor(split.field, group.value) })}>
                <i className="fas fa-times" aria-hidden="true" />
              </button>
            </li>
          ))}
          <li className="stats-compare-group stats-compare-group--reference">
            <span className="stats-compare-reference-mark" aria-hidden="true" />
            <span className="stats-compare-group-label">{t("stats.compare.reference")}</span>
            <span className="stats-compare-group-count stats-compare-group-count--static">{referenceTotal}</span>
          </li>
        </ul>
      )}
      {comparing && (
        <p className="stats-compare-note">
          {t("stats.compare.note")}
          {overlap > 0 && <> {t("stats.compare.overlap", { count: overlap })}</>}
          {generalistsExcluded > 0 && <> {t("stats.compare.generalists", { count: generalistsExcluded })}</>}
          {groups.some((group) => group.sample.level === "insufficient") && <> {t("stats.compare.small")}</>}
        </p>
      )}
      {split && !comparing && <p className="stats-compare-note">{t("stats.compare.pickAnother")}</p>}

      {comparing && !editing && !inDialog ? (
        <button type="button" className="stats-rail-filters" onClick={() => setEditing(true)}>
          <i className="fas fa-pen" aria-hidden="true" /> {t("stats.compare.edit")}
        </button>
      ) : (
        <>
          <label className="stats-select stats-compare-field">
            <span>{t("stats.compare.by")}</span>
            <span className="select is-small">
              <select value={field} onChange={(event) => { setField(event.target.value); setQuery(""); }}>
                <option value="">{t("stats.compare.choose")}</option>
                {SPLIT_FIELDS.map((option) => <option key={option} value={option}>{t(`stats.charts.${option}.title`)}</option>)}
              </select>
            </span>
          </label>
          {field && (
            <>
              {values.length > 12 && (
                <input type="search" className="input is-small stats-compare-search" value={query}
                  onChange={(event) => setQuery(event.target.value)} placeholder={t("stats.compare.search")}
                  aria-label={t("stats.compare.search")} />
              )}
              <ul className="stats-compare-options" aria-label={t("stats.compare.values", { max: MAX_SPLIT_GROUPS })}>
                {shown.map((row) => {
                  const checked = chosen.includes(row.value);
                  const position = chosen.indexOf(row.value);
                  return (
                    <li key={row.value}>
                      <label className={`stats-compare-option${checked ? " stats-compare-option--checked" : ""}`}>
                        <input type="checkbox" checked={checked} disabled={!checked && chosen.length >= MAX_SPLIT_GROUPS}
                          onChange={() => toggleValue(row.value)} />
                        {checked && <GroupMarker position={position} size={10} />}
                        <span className="stats-compare-option-label">{labelFor(field, row.value)}</span>
                        <span className="stats-compare-option-count">{row.count}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              <p className="stats-compare-note">{t("stats.compare.max", { max: MAX_SPLIT_GROUPS })}</p>
              {comparing && !inDialog && (
                <button type="button" className="stats-rail-filters" onClick={() => setEditing(false)}>{t("stats.compare.done")}</button>
              )}
            </>
          )}
        </>
      )}
      {inDialog && (
        <div className="stats-compare-dialog-actions">
          <button type="button" className="button is-link is-small" onClick={onDone}>{t("stats.compare.done")}</button>
        </div>
      )}
    </div>
  );
}
