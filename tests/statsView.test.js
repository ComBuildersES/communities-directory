import { describe, expect, it } from "vitest";
import { buildInverseIndex } from "../src/data/invertedindex.js";
import { searchFaceted } from "../src/data/searchFaceted.js";
import { deriveStatsFields, STATS_DIMENSIONS, STATS_NONE } from "../src/lib/directoryStats.js";
import { parseDirectoryView } from "../src/lib/newsView.js";
import {
  DEFAULT_STATS_PANEL,
  STATS_PANELS,
  SEGMENT_ORDERS,
  barGeometry,
  buildChartStats,
  buildSegments,
  buildStatsSummary,
  hasReferenceGap,
  referenceFilters,
  domainFor,
  formatStatValue,
  parseStatsMetric,
  parseStatsPanel,
  percentOf,
  visibleRows,
  withoutFilter,
} from "../src/lib/statsView.js";

const community = (id, overrides = {}) => ({
  id,
  status: "active",
  communityType: "tech-meetup",
  eventFormat: "in-person",
  tags: [],
  targetAudience: [],
  ...overrides,
});

const raw = [
  community(1, { communityType: "conference", locations: [{ name: "Málaga" }], urls: [{ url: "https://www.meetup.com/a/" }] }),
  community(2, { locations: [{ name: "Sevilla" }], contactInfo: "a@b.c" }),
  community(3, { locations: [{ name: "Madrid" }], urls: [{ url: "https://eventos.wiki/a/feed.json", kind: "ote" }] }),
  community(4, { communityType: "conference", locations: [] }),
  community(5, { status: "inactive", locations: [{ name: "Málaga" }] }),
];
const data = raw.map((c) => ({ ...c, ...deriveStatsFields(c) }));
const index = buildInverseIndex(data);

describe("parseStatsPanel y la vista en la URL", () => {
  it("reconoce ?view=stats", () => {
    expect(parseDirectoryView("?view=stats")).toBe("stats");
  });

  it("cae al panel por defecto si no existe", () => {
    expect(parseStatsPanel("?panel=nope")).toBe(DEFAULT_STATS_PANEL);
    expect(parseStatsPanel("")).toBe(DEFAULT_STATS_PANEL);
  });

  it("cada gráfica de cada panel es una dimensión que se puede contar", () => {
    const fields = new Set(STATS_DIMENSIONS.map((d) => d.field));
    for (const panel of STATS_PANELS) {
      for (const section of panel.sections) {
        for (const chart of section.charts) expect(fields.has(chart.field)).toBe(true);
      }
    }
  });
});

describe("withoutFilter", () => {
  it("quita la dimensión y su modo «todas»", () => {
    expect(withoutFilter({ tags: ["a"], tagMatch: ["all"], status: ["active"] }, "tags")).toEqual({ status: ["active"] });
  });
});

describe("buildChartStats: cruce de filtros", () => {
  it("una gráfica ignora su propio filtro, para que se puedan ver y sumar las demás barras", () => {
    const filters = { status: ["active"], communityType: ["conference"] };
    const chart = buildChartStats({ data, index, filters, field: "communityType" });
    expect(chart.rows.map(({ value, count, selected }) => [value, count, selected])).toEqual([
      ["conference", 2, true],
      ["tech-meetup", 2, false],
    ]);
  });

  it("las demás gráficas sí respetan ese filtro", () => {
    const filters = { status: ["active"], communityType: ["conference"] };
    const chart = buildChartStats({ data, index, filters, field: "provinces" });
    const counts = Object.fromEntries(chart.rows.filter((r) => r.count > 0).map((r) => [r.value, r.count]));
    expect(counts).toEqual({ malaga: 1, [STATS_NONE]: 1 });
  });

  it("el número de cada barra es el del listado al pulsarla", () => {
    const filters = { status: ["active"], eventFormat: ["in-person"] };
    for (const field of ["communityType", "provinces", "regions", "eventPlatforms", "directContact"]) {
      const chart = buildChartStats({ data, index, filters, field });
      for (const row of chart.rows) {
        const listed = searchFaceted(data, index, { ...withoutFilter(filters, field), [field]: [row.value] }).length;
        expect([field, row.value, listed]).toEqual([field, row.value, row.count]);
      }
    }
  });

  it("enseña las provincias a cero (desiertos) y deja «sin provincia» al final", () => {
    const chart = buildChartStats({ data, index, filters: { status: ["active"] }, field: "provinces" });
    expect(chart.rows.find((r) => r.value === "soria")).toMatchObject({ count: 0 });
    expect(chart.rows.at(-1).value).toBe(STATS_NONE);
    expect(chart.max).toBe(1);
  });

  it("con una comunidad autónoma filtrada, sólo sus provincias a cero", () => {
    expect(domainFor("provinces", { regions: ["andalucia"] })).toEqual(
      ["almeria", "cadiz", "cordoba", "granada", "huelva", "jaen", "malaga", "sevilla"],
    );
    const chart = buildChartStats({ data, index, filters: { status: ["active"], regions: ["andalucia"] }, field: "provinces" });
    expect(chart.rows.some((r) => r.value === "soria")).toBe(false);
  });

  it("un valor seleccionado sale aunque cuente cero, para poder quitarlo", () => {
    const filters = { status: ["active"], communityType: ["hacklab"] };
    const chart = buildChartStats({ data, index, filters, field: "communityType" });
    expect(chart.rows.find((r) => r.value === "hacklab")).toMatchObject({ count: 0, selected: true });
  });
});

describe("visibleRows", () => {
  const rows = [
    { value: "a", count: 5 }, { value: "b", count: 4 }, { value: "c", count: 3, selected: true },
    { value: "d", count: 2 }, { value: STATS_NONE, count: 1 },
  ];

  it("plegada enseña las primeras, más lo seleccionado y el «sin dato»", () => {
    expect(visibleRows(rows, { limit: 2 }).map((r) => r.value)).toEqual(["a", "b", "c", STATS_NONE]);
  });

  it("desplegada, o sin límite, todas", () => {
    expect(visibleRows(rows, { limit: 2, expanded: true })).toHaveLength(5);
    expect(visibleRows(rows, {})).toHaveLength(5);
  });
});

describe("buildStatsSummary", () => {
  it("cuenta provincias distintas sin el «none», agenda OTE y contacto", () => {
    const active = data.filter((c) => c.status === "active");
    expect(buildStatsSummary(active)).toEqual({
      total: 4, provinces: 3, provincesTotal: 52, withAgenda: 1, withContact: 1,
    });
  });

  it("el total de provincias es el de la zona filtrada", () => {
    expect(buildStatsSummary([], { provincesTotal: domainFor("provinces", { regions: ["andalucia"] }).length }).provincesTotal).toBe(8);
  });

  it("percentOf no divide por cero", () => {
    expect(percentOf(1, 0)).toBe(0);
    expect(percentOf(1, 3)).toBe(33);
  });
});

describe("número o porcentaje", () => {
  it("lee la métrica de la URL y cae a número", () => {
    expect(parseStatsMetric("?metric=share")).toBe("share");
    expect(parseStatsMetric("?metric=otra")).toBe("count");
    expect(parseStatsMetric("")).toBe("count");
  });

  it("formatea número y porcentaje sobre la base de la gráfica", () => {
    expect(formatStatValue(1234, 2000, { metric: "count" })).toBe("1234");
    expect(formatStatValue(88, 402, { metric: "share", locale: "en" })).toBe("22%");
    expect(formatStatValue(88, 402, { metric: "share", locale: "es" }).replace(/\s/g, " ")).toBe("22 %");
  });

  it("por debajo del 1 % dice «<1 %», y sin base no divide por cero", () => {
    expect(formatStatValue(1, 402, { metric: "share", locale: "en" })).toBe("<1%");
    expect(formatStatValue(0, 402, { metric: "share", locale: "en" })).toBe("0%");
    expect(formatStatValue(3, 0, { metric: "share", locale: "en" })).toBe("0%");
  });
});

describe("referencia (barra fantasma) y orden estable", () => {
  it("la base es el estado y la lista de favoritas; lo demás es lo que se mira", () => {
    expect(referenceFilters({ status: ["active"], id: ["3"], tags: ["js"] })).toEqual({ status: ["active"], id: ["3"] });
    expect(hasReferenceGap({ status: ["active"] }, "communityType")).toBe(false);
    expect(hasReferenceGap({ status: ["active"], communityType: ["conference"] }, "communityType")).toBe(false);
    expect(hasReferenceGap({ status: ["active"], communityType: ["conference"] }, "provinces")).toBe(true);
    expect(hasReferenceGap({ status: ["active"], tags: [], tagMatch: ["all"] }, "provinces")).toBe(false);
  });

  it("sin filtros además de la base no hay fantasma", () => {
    const chart = buildChartStats({ data, index, filters: { status: ["active"] }, field: "communityType" });
    expect(chart.hasReference).toBe(false);
    expect(chart.rows.every((row) => row.referenceCount === row.count)).toBe(true);
  });

  it("con un filtro de otra gráfica, la referencia es la base sin él y el orden no cambia", () => {
    const base = buildChartStats({ data, index, filters: { status: ["active"] }, field: "communityType" });
    const filtered = buildChartStats({ data, index, filters: { status: ["active"], provinces: ["madrid"] }, field: "communityType" });
    expect(filtered.hasReference).toBe(true);
    expect(filtered.referenceTotal).toBe(base.total);
    expect(filtered.rows.map((row) => row.value)).toEqual(base.rows.map((row) => row.value));
    // Conferencia se queda a cero con Madrid, pero no desaparece: sigue en su sitio con su fantasma.
    expect(filtered.rows.find((row) => row.value === "conference")).toMatchObject({ count: 0, referenceCount: 2 });
  });

  it("la barra cabe en su fantasma (en número) y la marca es la cuota de referencia (en porcentaje)", () => {
    const chart = buildChartStats({ data, index, filters: { status: ["active"], provinces: ["madrid"] }, field: "communityType" });
    const meetup = chart.rows.find((row) => row.value === "tech-meetup");
    const count = barGeometry(meetup, chart, { metric: "count" });
    expect(count.reference).toBe(100);
    expect(count.width).toBe(50);
    const share = barGeometry(meetup, chart, { metric: "share" });
    expect(share.width).toBe(100);
    expect(share.marker).toBe(50);
    const none = barGeometry(chart.rows.find((row) => row.value === "conference"), chart, { metric: "count" });
    expect(none.width).toBe(0);
  });
});

describe("barras al 100 %", () => {
  it("orden fijo y color por valor, con lo desconocido en gris", () => {
    const rows = [
      { value: "online", count: 2 },
      { value: "unknown", count: 1 },
      { value: "in-person", count: 5, selected: true },
    ];
    const segments = buildSegments(rows, "eventFormat");
    expect(segments.map((s) => [s.value, s.colorIndex, s.neutral])).toEqual([
      ["in-person", 0, false],
      ["online", 2, false],
      ["unknown", null, true],
    ]);
    expect(segments[0]).toMatchObject({ share: 5 / 8, selected: true });
  });

  it("reparte la referencia si se pide", () => {
    const segments = buildSegments([{ value: "true", count: 1, referenceCount: 3 }, { value: "false", count: 1, referenceCount: 1 }], "humanValidated", { key: "referenceCount" });
    expect(segments.map((s) => s.share)).toEqual([0.75, 0.25]);
  });

  it("cada gráfica segmentada es de un solo valor por comunidad", () => {
    const multi = new Set(["langs", "tags", "targetAudience", "openTo", "channels", "eventPlatforms", "provinces", "regions"]);
    for (const panel of STATS_PANELS) {
      for (const section of panel.sections) {
        for (const chart of section.charts) {
          if (chart.kind !== "segments") continue;
          expect(multi.has(chart.field)).toBe(false);
          expect(SEGMENT_ORDERS[chart.field]).toBeDefined();
        }
      }
    }
  });
});
