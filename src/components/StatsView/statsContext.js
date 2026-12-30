import { createContext } from "react";

/** Lo que cualquier gráfica del panel puede pedir sin pasarlo por props: hoy, ir a completar datos. */
// `smallSelection`: la selección entera no llega a la muestra mínima. Lo dice una línea junto al
// número del raíl, y las gráficas no repiten el suyo (serían catorce avisos iguales).
// `views` / `onViewChange`: «Ver como» de cada gráfica (`?as=`, src/lib/statsChartViews.js).
export const StatsContext = createContext({
  onCompleteData: null, smallSelection: false, onShowList: null, views: {}, onViewChange: null,
});
