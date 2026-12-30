import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PROVINCE_LABEL_IDS, SPAIN_REGIONS } from "../src/lib/spainRegions.js";
import { STATS_NONE } from "../src/lib/directoryStats.js";
import {
  buildChoroplethBreaks,
  buildIneCodeIndex,
  classIndexFor,
  formatBreakLabel,
  formatRate,
  isPopulationStale,
  populationStaleAfter,
  ratePer100k,
  regionPopulation,
  toPerCapitaRows,
} from "../src/lib/population.js";

const population = JSON.parse(readFileSync(new URL("../public/data/population.json", import.meta.url), "utf8"));

describe("public/data/population.json", () => {
  it("cubre las 52 provincias del directorio, con código INE y población", () => {
    expect(Object.keys(population.provinces).sort()).toEqual([...PROVINCE_LABEL_IDS].sort());
    for (const entry of Object.values(population.provinces)) {
      expect(entry.ineCode).toMatch(/^\d{2}$/);
      expect(entry.population).toBeGreaterThan(0);
    }
  });

  it("el total declarado es la suma de las provincias", () => {
    const sum = Object.values(population.provinces).reduce((total, entry) => total + entry.population, 0);
    expect(population.total).toBe(sum);
  });

  it("los códigos INE no se repiten y cada comunidad autónoma suma sus provincias", () => {
    expect(buildIneCodeIndex(population).size).toBe(52);
    expect(buildIneCodeIndex(population).get(28)).toBe("madrid");
    const sumRegions = SPAIN_REGIONS.reduce((total, region) => total + regionPopulation(population, region.id), 0);
    expect(sumRegions).toBe(population.total);
  });

  it("declara de dónde salen las cifras y a qué fecha se refieren", () => {
    expect(population.source).toMatch(/INE/);
    expect(population.sourceUrl).toMatch(/^https:\/\/www\.boe\.es\//);
    expect(population.referenceDate).toMatch(/^\d{4}-01-01$/);
  });
});

describe("caducidad de las cifras", () => {
  it("valen hasta que entra en vigor el decreto del año siguiente (31 de diciembre)", () => {
    expect(populationStaleAfter("2026-01-01")).toBe("2027-12-31");
    expect(isPopulationStale({ referenceDate: "2026-01-01" }, new Date("2027-12-31T12:00:00Z"))).toBe(false);
    expect(isPopulationStale({ referenceDate: "2026-01-01" }, new Date("2028-01-01T12:00:00Z"))).toBe(true);
  });

  it("sin fecha de referencia se da por caducado: mejor avisar de más", () => {
    expect(isPopulationStale({})).toBe(true);
  });
});

describe("por habitante", () => {
  const tiny = { provinces: { soria: { population: 100000 }, madrid: { population: 7000000 } } };

  it("tasa por 100.000 y sin dividir por cero", () => {
    expect(ratePer100k(7, 7000000)).toBeCloseTo(0.1);
    expect(ratePer100k(3, 0)).toBeNull();
  });

  it("reordena por tasa y saca el «sin provincia», que no tiene población", () => {
    const { rows, max } = toPerCapitaRows([
      { value: "madrid", count: 70 },
      { value: "soria", count: 2 },
      { value: STATS_NONE, count: 40 },
    ], "provinces", tiny);
    expect(rows.map((row) => row.value)).toEqual(["soria", "madrid"]);
    expect(max).toBeCloseTo(2);
  });

  it("formatea con un decimal en el idioma de quien lee", () => {
    expect(formatRate(3.14159, "es")).toBe("3,1");
    expect(formatRate(3.14159, "en")).toBe("3.1");
  });
});

describe("clases de la coropleta", () => {
  it("cuantiles sobre lo positivo, con el cero aparte", () => {
    const breaks = buildChoroplethBreaks([0, 0, 1, 1, 2, 3, 5, 8, 13, 21, 34, 70], 5);
    expect(breaks[0].min).toBe(0);
    expect(breaks.at(-1).max).toBe(70);
    expect(classIndexFor(0, breaks)).toBe(-1);
    expect(classIndexFor(70, breaks)).toBe(breaks.length - 1);
  });

  it("con pocos valores distintos hay menos clases, no clases vacías", () => {
    expect(buildChoroplethBreaks([1, 1, 1, 2], 5)).toEqual([{ min: 0, max: 1 }, { min: 1, max: 2 }]);
    expect(buildChoroplethBreaks([0, 0])).toEqual([]);
  });
});

describe("validatePopulationFreshness (validador)", async () => {
  const { validatePopulationFreshness } = await import("../scripts/validate-community-data.js");

  it("avisa, sin dar error, cuando ya hay cifras oficiales más nuevas", () => {
    const issues = { errors: [], warnings: [] };
    validatePopulationFreshness(issues, { now: new Date("2028-01-02T00:00:00Z") });
    expect(issues.errors).toEqual([]);
    expect(issues.warnings[0].message).toMatch(/Real Decreto/);
  });

  it("no dice nada mientras las cifras siguen vigentes", () => {
    const issues = { errors: [], warnings: [] };
    validatePopulationFreshness(issues, { now: new Date("2027-06-01T00:00:00Z") });
    expect(issues.warnings).toEqual([]);
  });
});

describe("formatBreakLabel", () => {
  it("en número, las clases no se solapan", () => {
    expect(formatBreakLabel({ min: 0, max: 3 }, 0)).toBe("1–3");
    expect(formatBreakLabel({ min: 3, max: 8 }, 1)).toBe("4–8");
    expect(formatBreakLabel({ min: 8, max: 9 }, 2)).toBe("9");
  });

  it("por habitante, la primera es «hasta»", () => {
    expect(formatBreakLabel({ min: 0, max: 0.4 }, 0, { byRate: true })).toBe("≤ 0,4");
    expect(formatBreakLabel({ min: 0.4, max: 1.2 }, 1, { byRate: true, locale: "en" })).toBe("0.4–1.2");
  });
});

describe("toPerCapitaRows con referencia", () => {
  it("ordena por la tasa de referencia para que las filas no salten al filtrar", () => {
    const population = { provinces: { a: { population: 100000 }, b: { population: 100000 } } };
    const { rows, referenceMax } = toPerCapitaRows([
      { value: "a", count: 3, referenceCount: 3 },
      { value: "b", count: 1, referenceCount: 5 },
    ], "provinces", population, { byReference: true });
    expect(rows.map((row) => row.value)).toEqual(["b", "a"]);
    expect(referenceMax).toBe(5);
  });
});


describe("lectura frente a la media", async () => {
  const { referenceRate, relativeClassFor, formatRatio, RELATIVE_BREAKS } = await import("../src/lib/population.js");
  const population = { provinces: { madrid: { population: 1000000 }, soria: { population: 100000 } } };

  it("la referencia cuenta comunidades distintas, no la suma de barras", () => {
    const stats = { total: 12, missing: 0, rows: [
      { value: "madrid", count: 10 }, { value: "soria", count: 3 }, { value: "none", count: 1 },
    ] };
    // 12 comunidades, 1 sin provincia → 11 (Madrid + Soria suman 13: dos tienen sede en las dos).
    expect(referenceRate(stats, population)).toEqual({ count: 11, inhabitants: 1100000, rate: 1 });
  });

  it("sin población de alguna provincia, no hay media", () => {
    expect(referenceRate({ total: 1, rows: [{ value: "atlantida", count: 1 }] }, population)).toBeNull();
  });

  it("clases simétricas: la mitad y el doble a la misma distancia del centro", () => {
    expect(RELATIVE_BREAKS).toEqual([0.5, 0.8, 1.25, 2]);
    expect(relativeClassFor(0, 1)).toBe(0);
    expect(relativeClassFor(0.5, 1)).toBe(1);
    expect(relativeClassFor(1, 1)).toBe(2);
    expect(relativeClassFor(1.25, 1)).toBe(3);
    expect(relativeClassFor(2.4, 1)).toBe(4);
    expect(relativeClassFor(1, 0)).toBeNull();
  });

  it("formatea la proporción", () => {
    expect(formatRatio(1.4, 1, "es")).toBe("×1,4");
    expect(formatRatio(1, 0)).toBe("–");
  });
});
