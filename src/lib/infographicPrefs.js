/**
 * Preferencias de formato de la infografía, guardadas en el navegador (`localStorage`).
 *
 * Sólo lo que es de quien publica y no de lo que se mira: destino, tamaño, barras por gráfica,
 * QR, numeración y cifra destacada. Gráficas, orden, titular y lectura del mapa dependen de los
 * filtros y de la pestaña, así que se proponen de nuevo en cada apertura.
 *
 * Nada de esto sale del navegador. Un valor ilegible o fuera de las opciones se descarta (cae al
 * de siempre): un destino que se retire de la lista no puede dejar el diálogo sin formatos.
 */
import {
  CUSTOM_SIZE_LIMITS,
  DEFAULT_INFOGRAPHIC_DESTINATION,
  DEFAULT_INFOGRAPHIC_ROWS,
  INFOGRAPHIC_DESTINATIONS,
  INFOGRAPHIC_ROW_OPTIONS,
} from "./statsInfographic.js";

export const INFOGRAPHIC_PREFS_KEY = "directory-stats-infographic-prefs";

export const DEFAULT_INFOGRAPHIC_PREFS = {
  destination: DEFAULT_INFOGRAPHIC_DESTINATION,
  formatKey: null,
  custom: { width: 1200, height: 1200 },
  rows: DEFAULT_INFOGRAPHIC_ROWS,
  includeQr: false,
  numbered: true,
  highlight: false,
};

const clampSize = (value, fallback) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.round(Math.min(CUSTOM_SIZE_LIMITS.max, Math.max(CUSTOM_SIZE_LIMITS.min, number)));
};

/** Deja sólo lo que vale; lo demás, al valor de siempre. */
export function sanitizeInfographicPrefs(raw) {
  const prefs = { ...DEFAULT_INFOGRAPHIC_PREFS, custom: { ...DEFAULT_INFOGRAPHIC_PREFS.custom } };
  if (!raw || typeof raw !== "object") return prefs;
  const destination = INFOGRAPHIC_DESTINATIONS.find((entry) => entry.id === raw.destination);
  if (destination) {
    prefs.destination = destination.id;
    if (destination.formats.includes(raw.formatKey)) prefs.formatKey = raw.formatKey;
  }
  if (raw.custom && typeof raw.custom === "object") {
    prefs.custom = {
      width: clampSize(raw.custom.width, prefs.custom.width),
      height: clampSize(raw.custom.height, prefs.custom.height),
    };
  }
  if (INFOGRAPHIC_ROW_OPTIONS.includes(raw.rows)) prefs.rows = raw.rows;
  for (const key of ["includeQr", "numbered", "highlight"]) {
    if (typeof raw[key] === "boolean") prefs[key] = raw[key];
  }
  return prefs;
}

export function readInfographicPrefs(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(INFOGRAPHIC_PREFS_KEY);
    return sanitizeInfographicPrefs(raw ? JSON.parse(raw) : null);
  } catch {
    return sanitizeInfographicPrefs(null);
  }
}

export function writeInfographicPrefs(prefs, storage = globalThis.localStorage) {
  try {
    storage?.setItem(INFOGRAPHIC_PREFS_KEY, JSON.stringify(sanitizeInfographicPrefs(prefs)));
  } catch {
    // Almacenamiento bloqueado o lleno: se sigue sin recordar, no se rompe el diálogo.
  }
}
