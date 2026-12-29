import { describe, expect, it } from "vitest";
import { buildInverseIndex } from "../src/data/invertedindex.js";
import { deriveStatsFields, STATS_NONE } from "../src/lib/directoryStats.js";
import {
  buildInfographicCharts,
  buildStatsShareUrl,
  defaultInfographicSelection,
  infographicChartOptions,
  INFOGRAPHIC_FORMATS,
  layoutInfographic,
  wrapText,
} from "../src/lib/statsInfographic.js";
import { buildChartStats } from "../src/lib/statsView.js";

const community = (id, overrides = {}) => ({
  id, status: "active", communityType: "tech-meetup", eventFormat: "in-person", tags: [], targetAudience: [],
  humanValidated: false, geographicScope: "unknown", ...overrides,
});
const raw = Array.from({ length: 30 }, (_, i) => community(i + 1, {
  communityType: i % 3 === 0 ? "conference" : "tech-meetup",
  locations: i % 5 === 0 ? [] : [{ name: i % 2 ? "Málaga" : "Madrid" }],
}));
const data = raw.map((c) => ({ ...c, ...deriveStatsFields(c) }));
const index = buildInverseIndex(data);
const filters = { status: ["active"] };
const charts = Object.fromEntries(["communityType", "provinces", "eventFormat", "openTo"].map((field) => [field, buildChartStats({ data, index, filters, field })]));
const common = {
  charts, metric: "count", locale: "es",
  options: infographicChartOptions("explore"),
  labelFor: (field, value) => `${field}:${value}`,
  titleFor: (field) => field,
  notesFor: ({ stats }) => (stats.missing ? [{ text: `${stats.missing} sin dato` }] : []),
  colorOf: () => "#000",
};

describe("buildStatsShareUrl", () => {
  it("URL de producción con los mismos filtros, panel y lectura", () => {
    expect(buildStatsShareUrl({ filters: { status: ["active"], communityType: ["conference"] }, panel: "organize", metric: "share", locale: "en" }))
      .toBe("https://directory.communitybuilders.dev/en/?ct=conference&view=stats&panel=organize&metric=share");
    expect(buildStatsShareUrl({ filters: { status: ["active"] } })).toBe("https://directory.communitybuilders.dev/es/?view=stats");
  });
});

describe("qué gráficas van en la imagen", () => {
  it("las del panel, sin repetir, y no propone de entrada las de muestra insuficiente", () => {
    const fields = infographicChartOptions("explore").map((option) => option.field);
    expect(new Set(fields).size).toBe(fields.length);
    expect(fields).toContain("eventFormat");
    // openTo: nadie lo ha declarado → insuficiente, no se propone.
    expect(defaultInfographicSelection(common.options.filter((o) => charts[o.field]), charts, { max: 10 })).not.toContain("openTo");
  });

  it("las N primeras más «sin dato» al final, y las notas siempre", () => {
    const [chart] = buildInfographicCharts({ ...common, fields: ["provinces"], rows: 1 });
    expect(chart.rows.map((row) => row.label)).toEqual(["provinces:madrid", `provinces:${STATS_NONE}`]);
    expect(chart.rows.at(-1).none).toBe(true);
    expect(chart.hidden).toBe(1);
    const [segments] = buildInfographicCharts({ ...common, fields: ["eventFormat"] });
    expect(segments.segments.map((s) => s.label)).toEqual(["eventFormat:in-person"]);
  });
});

describe("maquetación", () => {
  it("parte el texto por palabras, corta lo que no tiene espacios y pone «…» si se pasa de líneas", () => {
    const measure = (text) => text.length;
    expect(wrapText("uno dos tres", 7, { measure })).toEqual(["uno dos", "tres"]);
    expect(wrapText("abcdefghij", 4, { measure })).toEqual(["abcd", "efgh", "ij"]);
    expect(wrapText("uno dos tres cuatro", 7, { measure, maxLines: 1 })).toEqual(["uno do…"]);
  });

  const layout = (fields, format) => layoutInfographic({
    format,
    header: { brand: "Directorio", title: "Comunidades tech en España", subtitle: "", total: "30", totalCaption: "de 30" },
    footer: { source: "Datos a 29 dic 2026", url: buildStatsShareUrl({ filters }) },
    charts: buildInfographicCharts({ ...common, fields }),
  });

  it("todo dentro del lienzo y con la URL en el pie", () => {
    for (const format of Object.keys(INFOGRAPHIC_FORMATS)) {
      const result = layout(["communityType", "provinces"], format);
      expect(result.overflow).toBe(false);
      for (const element of result.elements) {
        expect(element.y).toBeLessThanOrEqual(result.height);
        expect(element.x).toBeGreaterThanOrEqual(0);
      }
      expect(result.elements.some((element) => element.text?.includes("view=stats"))).toBe(true);
    }
  });

  it("lo que no cabe se quita entero y nada pisa el pie", () => {
    const many = Array(8).fill("provinces");
    const result = layout(many, "landscape");
    expect(result.overflow).toBe(true);
    expect(result.dropped.length).toBeGreaterThan(0);
    const footerTop = Math.min(...result.elements.filter((element) => element.text?.includes("Datos a")).map((element) => element.y));
    const chartTexts = result.elements.filter((element) => element.type === "text" && !element.text.includes("Datos a") && !element.text.includes("view=stats"));
    for (const element of chartTexts) expect(element.y).toBeLessThan(footerTop - 20);
  });

  it("las N primeras son las del valor filtrado, no las de la base", () => {
    const withType = { ...filters, communityType: ["conference"] };
    const provinces = buildChartStats({ data, index, filters: withType, field: "provinces" });
    const [chart] = buildInfographicCharts({ ...common, charts: { provinces }, fields: ["provinces"] });
    const counts = chart.rows.filter((row) => !row.none).map((row) => Number(row.value));
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
  });
});

describe("describeInfographicFilters", () => {
  it("zona al título, resto al subtítulo y la base aparte", async () => {
    const { describeInfographicFilters } = await import("../src/lib/statsInfographic.js");
    const result = describeInfographicFilters(
      { status: ["active"], provinces: ["malaga", "sevilla"], communityType: ["conference"], tagMatch: ["all"] },
      { labelFor: (key, value) => value.toUpperCase(), categoryOf: (key) => key },
    );
    expect(result).toEqual({ zone: "MALAGA, SEVILLA", others: "communityType: CONFERENCE", base: "status: ACTIVE" });
  });
  it("sin zona ni filtros extra", async () => {
    const { describeInfographicFilters } = await import("../src/lib/statsInfographic.js");
    expect(describeInfographicFilters({}, { labelFor: (k, v) => v, categoryOf: (k) => k })).toEqual({ zone: null, others: "", base: "" });
  });
});

describe("defaultInfographicSelection con filtros", () => {
  it("no propone la gráfica del propio filtro ni las de una barra", () => {
    const options = infographicChartOptions("explore");
    const withFilter = { ...filters, communityType: ["conference"] };
    const filteredCharts = Object.fromEntries(["communityType", "provinces", "eventFormat"].map((field) => [field, buildChartStats({ data, index, filters: withFilter, field })]));
    const picked = defaultInfographicSelection(options, filteredCharts, { filters: withFilter });
    expect(picked).not.toContain("communityType");
    // eventFormat: todas presenciales → una sola barra.
    expect(picked).not.toContain("eventFormat");
    expect(picked).toContain("provinces");
  });
});
