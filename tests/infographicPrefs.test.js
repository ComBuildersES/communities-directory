import { describe, expect, it } from "vitest";
import {
  DEFAULT_INFOGRAPHIC_PREFS,
  INFOGRAPHIC_PREFS_KEY,
  readInfographicPrefs,
  sanitizeInfographicPrefs,
  writeInfographicPrefs,
} from "../src/lib/infographicPrefs.js";

const memoryStorage = () => {
  const data = new Map();
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)), data };
};

describe("preferencias de la infografía", () => {
  it("ida y vuelta: lo guardado es lo que se lee", () => {
    const storage = memoryStorage();
    const prefs = { destination: "linkedin", formatKey: "wide", custom: { width: 1500, height: 900 }, rows: 8, includeQr: true, numbered: false, highlight: true };
    writeInfographicPrefs(prefs, storage);
    expect(readInfographicPrefs(storage)).toEqual(prefs);
  });

  it("sin nada guardado o con un valor ilegible, los de siempre", () => {
    const storage = memoryStorage();
    expect(readInfographicPrefs(storage)).toEqual(DEFAULT_INFOGRAPHIC_PREFS);
    storage.setItem(INFOGRAPHIC_PREFS_KEY, "{roto");
    expect(readInfographicPrefs(storage)).toEqual(DEFAULT_INFOGRAPHIC_PREFS);
  });

  it("descarta lo que ya no es una opción: destino, formato de otro destino, barras, medidas", () => {
    const prefs = sanitizeInfographicPrefs({ destination: "myspace", rows: 7, includeQr: "sí", custom: { width: 99999, height: "x" } });
    expect(prefs.destination).toBe(DEFAULT_INFOGRAPHIC_PREFS.destination);
    expect(prefs.rows).toBe(DEFAULT_INFOGRAPHIC_PREFS.rows);
    expect(prefs.includeQr).toBe(false);
    expect(prefs.custom).toEqual({ width: 4096, height: 1200 });
    expect(sanitizeInfographicPrefs({ destination: "x", formatKey: "story" }).formatKey).toBeNull();
  });

  it("sin localStorage (bloqueado) no rompe", () => {
    const broken = { getItem: () => { throw new Error("bloqueado"); }, setItem: () => { throw new Error("bloqueado"); } };
    expect(readInfographicPrefs(broken)).toEqual(DEFAULT_INFOGRAPHIC_PREFS);
    expect(() => writeInfographicPrefs(DEFAULT_INFOGRAPHIC_PREFS, broken)).not.toThrow();
  });
});
