import { useContext } from "react";
import { useTranslation } from "react-i18next";
import { chartViewsFor } from "../../lib/statsChartViews.js";
import { StatsContext } from "./statsContext.js";
import { useChartView } from "./useChartView.js";

const VIEW_ICONS = {
  bars: "fa-bars-staggered",
  lollipop: "fa-ellipsis",
  segments: "fa-grip-lines",
  waffle: "fa-table-cells",
  map: "fa-map",
  tiles: "fa-border-all",
};

/**
 * «Ver como»: sólo las formas válidas para esa gráfica (`chartViewsFor`). Botones con
 * `aria-pressed`, con icono y nombre en el `title` y en el `aria-label`: el icono solo no dice
 * qué forma es.
 */
export function ChartViewToggle({ field, kind = null, className = "" }) {
  const { t } = useTranslation();
  const { onViewChange } = useContext(StatsContext);
  const options = chartViewsFor(field, kind);
  const current = useChartView(field, kind);
  if (!onViewChange || options.length < 2) return null;
  return (
    <div className={`stats-view-toggle ${className}`} role="group" aria-label={t("stats.view.label")}>
      {options.map((option) => (
        <button key={option} type="button" aria-pressed={current === option}
          className={`stats-view-toggle-option${current === option ? " stats-view-toggle-option--active" : ""}`}
          title={t(`stats.view.${option}`)} aria-label={t(`stats.view.${option}`)}
          onClick={() => onViewChange(field, option, kind)}>
          <i className={`fas ${VIEW_ICONS[option]}`} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
