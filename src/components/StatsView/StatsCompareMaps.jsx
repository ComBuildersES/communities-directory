import { lazy, Suspense, useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { buildIneCodeIndex } from "../../lib/population.js";
import { provinceLabel } from "../../lib/spainRegions.js";
import { compareMapCounts, GROUP_STYLES } from "../../lib/statsCompare.js";
import { GroupMarker } from "./StatsCompare.jsx";

/** Sin coropleta: constante, para que el mapa no recalcule en cada render. */
const NO_CLASS = () => -1;

// ArcGIS pesa: sólo se descarga cuando alguien compara.
const StatsMap = lazy(() => import("./StatsMap.jsx").then((m) => ({ default: m.StatsMap })));

/**
 * Comparar grupos en el territorio: un mapa pequeño por grupo, **misma escala** en todos (el
 * círculo mide lo mismo para el mismo porcentaje) y el color del grupo, que es el de sus puntos
 * en las gráficas comparadas. En porcentaje sobre cada grupo, como el resto de la comparación:
 * 70 comunidades frente a 2 no se comparan. Sin números dentro (a este tamaño se pisan): los da
 * el tooltip, y la gráfica de provincias comparada va debajo.
 */
export function StatsCompareMaps({ chart, groupLabel, selectedProvinces, population, onToggle, locale }) {
  const { t } = useTranslation();
  const ineIndex = useMemo(() => buildIneCodeIndex(population), [population]);
  const { perGroup, sizeMax } = useMemo(() => compareMapCounts(chart), [chart]);
  const [stops, setStops] = useState([]);
  // El mapa avisa de su escala tras cada repintado: sólo se guarda si cambia, o sería un bucle.
  const onScale = useCallback((next) => {
    setStops((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
  }, []);
  const percent = useMemo(() => new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }), [locale]);
  const formatSize = useCallback((permille) => percent.format(permille / 1000), [percent]);
  const number = new Intl.NumberFormat(locale);
  // Tres círculos de muestra, desde el 1 %: por debajo, la etiqueta diría «0 %» de algo que se ve.
  const readable = stops.filter((stop) => stop.value >= 10);
  const legendStops = readable.length
    ? [...new Map([readable.at(-1), readable[Math.floor(readable.length / 2)], readable[0]].map((stop) => [stop.value, stop])).values()]
    : [];

  return (
    <section className="stats-chart stats-chart--wide stats-compare-maps" aria-labelledby="stats-compare-maps-title">
      <h4 id="stats-compare-maps-title" className="stats-chart-title">{t("stats.compare.maps.title")}</h4>
      <p className="stats-chart-hint">{t("stats.compare.maps.hint")}</p>
      <div className={`stats-compare-maps-grid stats-compare-maps-grid--${chart.groups.length}`}>
        {chart.groups.map((group, position) => {
          const hollow = group.total < 10;
          const describe = (provinceId) => {
            const row = chart.rows.find((entry) => entry.value === provinceId);
            const count = row?.counts[position] ?? 0;
            return `${provinceLabel(provinceId, locale)}\n${t("stats.compare.maps.tooltip", {
              group: groupLabel(group.value), count: number.format(count), total: number.format(group.total),
              percent: percent.format(row?.shares[position] ?? 0),
            })}`;
          };
          return (
            <figure key={group.value} className="stats-compare-map">
              <figcaption className="stats-compare-map-head">
                <GroupMarker position={position} hollow={hollow} />
                <strong>{groupLabel(group.value)}</strong>
                <span>{t("stats.compare.maps.groupTotal", { count: group.total, formatted: number.format(group.total) })}</span>
              </figcaption>
              <Suspense fallback={<div className="stats-map stats-map--loading" />}>
                <StatsMap counts={perGroup[position]} rates={null} colorClasses={null} classOf={NO_CLASS}
                  selected={selectedProvinces} ineIndex={ineIndex} locale={locale} describe={describe}
                  circleColor={GROUP_STYLES[position]?.color} sizeMax={sizeMax} formatSize={formatSize}
                  showLegend={false} labels={false} onScale={position === 0 ? onScale : null}
                  onToggleProvince={(provinceId) => onToggle("provinces", provinceId)} />
              </Suspense>
            </figure>
          );
        })}
      </div>
      {legendStops.length > 0 && (
        <div className="stats-compare-maps-legend" aria-hidden="true">
          <span>{t("stats.compare.maps.legend")}</span>
          {legendStops.map((stop) => (
            <span key={stop.value} className="stats-compare-maps-legend-item">
              <svg width={stop.size + 2} height={stop.size + 2}>
                <circle cx={stop.size / 2 + 1} cy={stop.size / 2 + 1} r={stop.size / 2} fill="none" stroke="#5b6b80" strokeWidth="1.25" />
              </svg>
              {formatSize(stop.value)}
            </span>
          ))}
        </div>
      )}
      <p className="stats-chart-notes">{t("stats.compare.maps.note")}</p>
    </section>
  );
}
