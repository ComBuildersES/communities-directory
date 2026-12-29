import { useContext } from "react";
import { resolveChartView } from "../../lib/statsChartViews.js";
import { StatsContext } from "./statsContext.js";

/** La forma con la que se pinta una gráfica («Ver como»), leída del contexto del panel. */
export function useChartView(field, kind = null) {
  const { views = {} } = useContext(StatsContext);
  return resolveChartView(views, field, kind);
}
