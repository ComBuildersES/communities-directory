import { PROVINCE_GEOMETRY_URL } from "../../lib/infographicMap.js";

let geometryRequest = null;

/**
 * Contornos simplificados de las provincias (una petición por sesión, compartida por el mapa del
 * panel y la infografía). Si falla, se olvida para que el siguiente intento vuelva a pedirla.
 */
export function loadProvinceGeometry() {
  geometryRequest ??= fetch(PROVINCE_GEOMETRY_URL)
    .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
    .catch((error) => { geometryRequest = null; throw error; });
  return geometryRequest;
}
