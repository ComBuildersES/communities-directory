import { describe, expect, it } from "vitest";
import { PROVINCE_LABEL_IDS } from "../src/lib/spainRegions.js";
import { FILTER_KEY_SHORT } from "../src/lib/communitySubmission.js";
import { STATS_PANELS } from "../src/lib/statsView.js";
import {
  buildWaffleCells,
  chartViewsFor,
  formatChartViews,
  MAP_VIEW_KEY,
  parseChartViews,
  PROVINCE_TILE_GRID,
  PROVINCE_TILES,
  resolveChartView,
  setChartView,
} from "../src/lib/statsChartViews.js";

describe("formas válidas por gráfica", () => {
  it("cuadrícula sólo en barras al 100 % no ordinales", () => {
    expect(chartViewsFor("status", "segments")).toEqual(["segments", "waffle"]);
    expect(chartViewsFor("geographicScope", "segments")).toEqual([]);
    expect(chartViewsFor("tags")).toEqual(["bars", "lollipop"]);
    expect(chartViewsFor(MAP_VIEW_KEY)).toEqual(["map", "tiles"]);
  });

  it("ninguna gráfica multivalor ofrece cuadrícula (las partes suman más del 100 %)", () => {
    const multi = new Set(["langs", "tags", "tagFamilies", "targetAudience", "openTo", "channels", "eventPlatforms", "signupPlatforms", "provinces", "regions", "oteHosting"]);
    for (const panel of STATS_PANELS) {
      for (const section of panel.sections) {
        for (const chart of section.charts) {
          if (multi.has(chart.field)) expect([chart.field, chartViewsFor(chart.field, chart.kind).includes("waffle")]).toEqual([chart.field, false]);
        }
      }
    }
  });

  it("una forma que no vale para esa gráfica cae en la de siempre", () => {
    expect(resolveChartView({ tags: "waffle" }, "tags")).toBe("bars");
    expect(resolveChartView({ status: "waffle" }, "status", "segments")).toBe("waffle");
    expect(resolveChartView({ geographicScope: "waffle" }, "geographicScope", "segments")).toBeNull();
  });
});

describe("?as= en la URL", () => {
  it("ida y vuelta con claves cortas, y la forma de siempre no se escribe", () => {
    const views = { status: "waffle", provinces: "lollipop", map: "tiles" };
    const text = formatChartViews(views, { shortKeys: FILTER_KEY_SHORT });
    expect(text).toBe("map:tiles,pr:lollipop,s:waffle");
    expect(parseChartViews(`?as=${text}`, { shortKeys: FILTER_KEY_SHORT })).toEqual(views);
    expect(formatChartViews({ status: "segments" })).toBe("");
  });

  it("lo desconocido se descarta", () => {
    expect(parseChartViews("?as=s:pie,,x,tags:lollipop", { shortKeys: FILTER_KEY_SHORT })).toEqual({ tags: "lollipop" });
  });

  it("volver a la forma de siempre la quita", () => {
    expect(setChartView({ status: "waffle" }, "status", "segments", "segments")).toEqual({});
    expect(setChartView({}, "tags", "lollipop")).toEqual({ tags: "lollipop" });
  });
});

describe("buildWaffleCells", () => {
  const seg = (value, count) => ({ value, count });

  it("suma siempre 100, por mayor resto", () => {
    const cells = buildWaffleCells([seg("a", 1), seg("b", 1), seg("c", 1)]);
    expect(cells.map((c) => c.cells)).toEqual([34, 33, 33]);
  });

  it("lo que no llega al 1 % tiene al menos una celda", () => {
    const cells = buildWaffleCells([seg("active", 400), seg("merged", 1), seg("unknown", 0)]);
    expect(cells.map((c) => [c.value, c.cells])).toEqual([["active", 99], ["merged", 1]]);
  });

  it("sin nada, sin celdas", () => {
    expect(buildWaffleCells([seg("a", 0)])).toEqual([]);
  });
});

describe("rejilla de teselas", () => {
  it("tiene las 52 provincias, sin dos en la misma celda y dentro de la rejilla", () => {
    expect(Object.keys(PROVINCE_TILES).sort()).toEqual([...PROVINCE_LABEL_IDS].sort());
    const seen = new Set();
    for (const [id, [col, row, code]] of Object.entries(PROVINCE_TILES)) {
      const cell = `${col},${row}`;
      expect([id, seen.has(cell)]).toEqual([id, false]);
      seen.add(cell);
      expect(col).toBeLessThan(PROVINCE_TILE_GRID.columns);
      expect(row).toBeLessThan(PROVINCE_TILE_GRID.rows);
      expect(code).toMatch(/^[A-Z]{1,2}$/);
    }
  });
});
