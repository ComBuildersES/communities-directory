import { useContext, useState } from "react";
import { useTranslation } from "react-i18next";
import { StatsContext } from "./statsContext.js";

/**
 * Aviso de muestra (`assessSample`). Con una muestra insuficiente la gráfica se pliega y hay
 * que pedirla, salvo que tenga algo seleccionado: un filtro activo sin su barra no se podría
 * quitar desde aquí. Con poco declarado se avisa y se invita a completar los datos: la gráfica
 * enseña lo que podría decir, no lo que dice el directorio.
 */
export function SampleGuard({ assessment, hasSelection = false, children }) {
  const { t, i18n } = useTranslation();
  const { onCompleteData, smallSelection } = useContext(StatsContext);
  const [revealed, setRevealed] = useState(false);
  if (!assessment || assessment.level === "ok") return children;
  // Con toda la selección por debajo del mínimo, el aviso es uno, arriba, y no se pliega nada:
  // con dos comunidades lo que se ve es qué hay, no un reparto. Lo de poco declarado sí se dice.
  if (smallSelection && assessment.reason !== "coverage") return children;

  const percent = new Intl.NumberFormat(i18n.resolvedLanguage, { style: "percent", maximumFractionDigits: 0 }).format(assessment.coverage);
  const key = assessment.level === "insufficient" ? "insufficient" : `low_${assessment.reason}`;
  const collapsed = assessment.level === "insufficient" && !revealed && !hasSelection;

  return (
    <>
      <p className={`stats-sample stats-sample--${assessment.level}`}>
        <i className={`fas ${assessment.level === "insufficient" ? "fa-circle-exclamation" : "fa-circle-info"}`} aria-hidden="true" />
        <span>
          {t(`stats.sample.${key}`, { known: assessment.known, total: assessment.total, percent })}
          {assessment.reason === "coverage" && onCompleteData && (
            <> <button type="button" className="stats-sample-action" onClick={onCompleteData}>{t("stats.sample.complete")}</button></>
          )}
        </span>
      </p>
      {collapsed ? (
        <button type="button" className="stats-chart-more" onClick={() => setRevealed(true)}>
          {t("stats.sample.reveal")}
        </button>
      ) : children}
    </>
  );
}
