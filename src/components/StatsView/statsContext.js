import { createContext } from "react";

/** Lo que cualquier gráfica del panel puede pedir sin pasarlo por props: hoy, ir a completar datos. */
// `smallSelection`: la selección entera no llega a la muestra mínima. Lo dice un único aviso
// arriba, y las gráficas no repiten el suyo (serían catorce avisos iguales).
export const StatsContext = createContext({ onCompleteData: null, smallSelection: false, onShowList: null });
