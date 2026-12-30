/**
 * Población por provincia, para leer el territorio por habitante (`public/data/population.json`).
 *
 * Contado a secas, Madrid y Barcelona ganan siempre y el mapa sólo dice dónde vive más gente.
 * Por habitante sale otra cosa: Málaga, A Coruña o La Rioja por delante de provincias mucho más
 * grandes. El fichero es estático y versionado: son 52 números que cambian una vez al año.
 *
 * Fuente: cifras oficiales del Padrón (INE) que fija cada año un Real Decreto, con su anexo
 * provincial en el BOE. El fichero es también la tabla de cruce código INE ↔ id de provincia,
 * que es lo que necesita el mapa: la capa de provincias del IGN viene con `CODINE_PRO`.
 */

import { SPAIN_REGIONS } from "./spainRegions.js";
import { STATS_NONE } from "./directoryStats.js";

/** Comunidades por cada 100.000 habitantes: con menos, las cifras eran todas "0,0…". */
export const RATE_BASE = 100000;

/**
 * Día a partir del cual las cifras ya tienen sustituto. El Real Decreto del año siguiente sale
 * a primeros de diciembre y entra en vigor el 31: hasta entonces, las de referencia son las
 * vigentes. Ojo: no se adivina la fecha exacta, se da el margen de todo diciembre.
 */
export function populationStaleAfter(referenceDate) {
  const year = Number(String(referenceDate ?? "").slice(0, 4));
  return Number.isFinite(year) && year > 0 ? `${year + 1}-12-31` : null;
}

/** ¿Hay ya cifras oficiales más nuevas que estas? Avisa, nunca bloquea. */
export function isPopulationStale(population, now = new Date()) {
  const staleAfter = populationStaleAfter(population?.referenceDate);
  if (!staleAfter) return true;
  return now.toISOString().slice(0, 10) > staleAfter;
}

export function provincePopulation(population, provinceId) {
  return population?.provinces?.[provinceId]?.population ?? null;
}

export function regionPopulation(population, regionId) {
  const region = SPAIN_REGIONS.find((entry) => entry.id === regionId);
  if (!region) return null;
  let total = 0;
  for (const provinceId of region.provinces) {
    const value = provincePopulation(population, provinceId);
    if (value == null) return null;
    total += value;
  }
  return total;
}

export function populationOf(population, field, value) {
  if (field === "provinces") return provincePopulation(population, value);
  if (field === "regions") return regionPopulation(population, value);
  return null;
}

/** Comunidades por 100.000 habitantes. `null` si no hay población con la que dividir. */
export function ratePer100k(count, inhabitants) {
  return inhabitants > 0 ? (count / inhabitants) * RATE_BASE : null;
}

/**
 * Barras de una gráfica de territorio leídas por habitante: el `none` sale (no tiene
 * población), cada fila lleva su `rate` y se reordena por ella. Lo seleccionado se queda,
 * aunque no tenga población, para poder quitarlo.
 */
export function toPerCapitaRows(rows = [], field, population, { byReference = false } = {}) {
  const result = [];
  for (const row of rows) {
    const inhabitants = populationOf(population, field, row.value);
    const rate = ratePer100k(row.count, inhabitants);
    if (rate == null && !row.selected) continue;
    if (row.value === STATS_NONE && !row.selected) continue;
    const referenceRate = ratePer100k(row.referenceCount ?? row.count, inhabitants) ?? 0;
    result.push({ ...row, inhabitants, rate: rate ?? 0, referenceRate });
  }
  // Con filtros además de la base, el orden es el de la referencia (ver `sortStatRows`).
  const key = byReference ? "referenceRate" : "rate";
  result.sort((a, b) => b[key] - a[key] || (byReference ? 0 : b.count - a.count) || String(a.value).localeCompare(String(b.value)));
  return {
    rows: result,
    max: Math.max(0, ...result.map((row) => row.rate)),
    referenceMax: Math.max(0, ...result.map((row) => row.referenceRate)),
  };
}

/** Tasa con un decimal en el idioma de quien lee ("3,1"). */
export function formatRate(rate, locale = "es") {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(rate ?? 0);
}

/**
 * Clases para la coropleta: cuantiles sobre los valores **mayores que cero**, y el cero aparte.
 * Con cuantiles sobre todo, la mitad de las provincias (las de 0 o 1 comunidad) se comerían las
 * clases bajas y Madrid quedaría sola en la última sin que se distinga nada más.
 *
 * Devuelve `[{ min, max }]` ordenadas, sin clases repetidas: con pocos valores distintos hay
 * menos clases, no clases vacías.
 */
export function buildChoroplethBreaks(values = [], classCount = 5) {
  const positive = values.filter((value) => value > 0).sort((a, b) => a - b);
  if (positive.length === 0) return [];
  const breaks = [];
  let previous = 0;
  for (let index = 1; index <= classCount; index += 1) {
    const position = Math.ceil((positive.length * index) / classCount) - 1;
    const max = positive[Math.min(position, positive.length - 1)];
    if (max > previous) {
      breaks.push({ min: previous, max });
      previous = max;
    }
  }
  return breaks;
}

/** Clase de un valor (índice en `breaks`), o -1 para el cero. */
export function classIndexFor(value, breaks = []) {
  if (!(value > 0)) return -1;
  const index = breaks.findIndex((entry) => value <= entry.max);
  return index === -1 ? breaks.length - 1 : index;
}

/** Código INE (`"28"`) → id de provincia (`"madrid"`). */
export function buildIneCodeIndex(population) {
  const index = new Map();
  for (const [provinceId, entry] of Object.entries(population?.provinces ?? {})) {
    if (entry?.ineCode) index.set(Number(entry.ineCode), provinceId);
  }
  return index;
}

/**
 * Etiqueta de una clase de la leyenda. Las clases son `(min, max]`, así que escribir "1–3" y
 * después "3–8" haría que el 3 estuviera en dos sitios. En número de comunidades (enteros)
 * la clase empieza en `min + 1`; por habitante, la primera es "hasta X".
 */
export function formatBreakLabel(entry, index, { byRate = false, locale = "es" } = {}) {
  if (byRate) {
    return index === 0 ? `≤ ${formatRate(entry.max, locale)}` : `${formatRate(entry.min, locale)}–${formatRate(entry.max, locale)}`;
  }
  const number = new Intl.NumberFormat(locale);
  const low = Math.floor(entry.min) + 1;
  return low >= entry.max ? number.format(entry.max) : `${number.format(low)}–${number.format(entry.max)}`;
}

/**
 * Tasa de referencia para comparar provincias: comunidades con alguna provincia entre la
 * población de las provincias que reparte la gráfica. Sin zona filtrada es la de España; con una
 * comunidad autónoma filtrada, la de esa comunidad (la gráfica sólo trae sus provincias).
 *
 * Se cuentan **comunidades distintas** (`total` menos "sin provincia"), no la suma de las barras:
 * quien tiene sedes en Madrid y Barcelona contaría dos veces y subiría la media. `null` si falta
 * población de alguna provincia (una media sobre parte del territorio no es "la media").
 */
export function referenceRate(stats, population, domain = null) {
  if (!stats || !population) return null;
  // Las provincias de la zona: con filtros además de la base, la gráfica trae a cero también las
  // del resto de España (las de la barra fantasma), y sumar su población hundía la media.
  const provinces = domain ?? (stats.rows ?? []).map((row) => row.value).filter((value) => value !== STATS_NONE);
  if (provinces.length === 0) return null;
  let inhabitants = 0;
  for (const provinceId of provinces) {
    const value = provincePopulation(population, provinceId);
    if (value == null) return null;
    inhabitants += value;
  }
  const none = (stats.rows ?? []).find((row) => row.value === STATS_NONE)?.count ?? 0;
  const count = Math.max(0, (stats.total ?? 0) - none - (stats.missing ?? 0));
  return { count, inhabitants, rate: ratePer100k(count, inhabitants) };
}

/**
 * Cortes de la lectura "frente a la media": proporción tasa / referencia, simétricos en escala
 * logarítmica (×0,5 y ×2, ×0,8 y ×1,25), para que "el doble" y "la mitad" pesen lo mismo. La
 * clase central es "en la media" y va en gris: lo que no se aparta no tiene que llamar la atención.
 */
export const RELATIVE_BREAKS = [0.5, 0.8, 1.25, 2];
export const RELATIVE_CLASS_KEYS = ["muchLower", "lower", "around", "higher", "muchHigher"];

/** Clase (0–4) de una tasa frente a la referencia; `null` sin referencia. El cero cae en la 0. */
export function relativeClassFor(rate, reference) {
  if (!(reference > 0)) return null;
  const ratio = (rate ?? 0) / reference;
  return RELATIVE_BREAKS.filter((limit) => ratio >= limit).length;
}

/** "×1,4" en el idioma de quien lee. */
export function formatRatio(rate, reference, locale = "es") {
  if (!(reference > 0)) return "–";
  return `×${new Intl.NumberFormat(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format((rate ?? 0) / reference)}`;
}
