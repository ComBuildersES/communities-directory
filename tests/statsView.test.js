import { describe, expect, it } from "vitest";
import { buildInverseIndex } from "../src/data/invertedindex.js";
import { searchFaceted } from "../src/data/searchFaceted.js";
import { deriveStatsFields, STATS_DIMENSIONS, STATS_NONE } from "../src/lib/directoryStats.js";
import { parseDirectoryView } from "../src/lib/newsView.js";
import {
  DEFAULT_STATS_PANEL,
  STATS_PANELS,
  SEGMENT_ORDERS,
  assessChartSample,
  assessSample,
  STATS_COVERAGE_FIELDS,
  buildCoverageByZone,
  buildCoverageByProvince,
  buildCoverageRows,
  buildTopicGaps,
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
  visibleSectionCharts,
} from "../src/lib/statsView.js";

const community = (id, overrides = {}) => ({
  id,
  status: "active",
  communityType: "tech-meetup",
  eventFormat: "in-person",
  tags: [],
  targetAudience: [],
  humanValidated: false,
  // El store rellena `unknown` al cargar (CLAUDE.md, «Ámbito geográfico»).
  geographicScope: "unknown",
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
    for (const field of ["communityType", "provinces", "regions", "eventPlatforms", "signupPlatforms", "directContact"]) {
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
  it("con una zona filtrada sólo cuenta sus provincias (no «8 de 4»)", () => {
    const multi = [{ provinces: ["barcelona", "madrid"] }, { provinces: ["girona"] }];
    const summary = buildStatsSummary(multi, { provinceDomain: ["barcelona", "girona", "lleida", "tarragona"] });
    expect(summary).toMatchObject({ provinces: 2, provincesTotal: 4 });
  });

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
    const multi = new Set(["langs", "tags", "targetAudience", "openTo", "channels", "eventPlatforms", "signupPlatforms", "provinces", "regions"]);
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

describe("paneles por persona", () => {
  it("hay cuatro, con ids únicos, y cada sección sabe pintarse", () => {
    expect(STATS_PANELS.map((panel) => panel.id)).toEqual(["explore", "organize", "support", "maintain"]);
    expect(parseStatsPanel("?panel=maintain")).toBe("maintain");
    const kinds = new Set([undefined, "territory", "gaps", "calendar", "coverage", "coverageByZone", "history", "agenda", "matrix"]);
    for (const panel of STATS_PANELS) {
      const ids = panel.sections.map((section) => section.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const section of panel.sections) expect(kinds.has(section.kind)).toBe(true);
    }
  });
});

describe("buildTopicGaps", () => {
  const tagged = [
    ...[1, 2, 3, 4, 5, 6].map((id) => community(100 + id, { locations: [{ name: "Madrid" }], tags: ["python", "kubernetes"] })),
    ...[1, 2, 3, 4].map((id) => community(200 + id, { locations: [{ name: "Madrid" }], tags: ["python"] })),
    community(301, { locations: [{ name: "Sevilla" }], tags: ["python"] }),
    community(302, { locations: [{ name: "Sevilla" }], tags: ["javascript"] }),
    community(303, { locations: [{ name: "Sevilla" }], matchesAllTags: true }),
  ];
  const tData = tagged.map((c) => ({ ...c, ...deriveStatsFields(c) }));
  const tIndex = buildInverseIndex(tData);

  it("sin zona filtrada no calcula nada", () => {
    expect(buildTopicGaps({ data: tData, index: tIndex, filters: { status: ["active"] } })).toMatchObject({ needsZone: true });
  });

  it("enseña lo que la zona tendría por tamaño y no tiene, sin contar generalistas", () => {
    const gaps = buildTopicGaps({ data: tData, index: tIndex, filters: { status: ["active"], provinces: ["sevilla"] } });
    // Sevilla: 3 de 13. Python: 11 en España → ~2,5 esperadas, 1 dedicada (hueco 1,5).
    // Kubernetes: 6 → ~1,4 esperadas, 0 dedicadas (hueco 1,4). Va por tamaño del hueco.
    expect(gaps.rows.map((row) => row.value)).toEqual(["python", "kubernetes"]);
    const kubernetes = gaps.rows.find((row) => row.value === "kubernetes");
    expect(kubernetes).toMatchObject({ count: 0, national: 6 });
    expect(kubernetes.expected).toBeCloseTo(6 * 3 / 13);
    expect(gaps.generalists).toBe(1);
  });

  it("no cuenta como hueco lo que la zona ya tiene de sobra ni lo que no llega a una esperada", () => {
    const gaps = buildTopicGaps({ data: tData, index: tIndex, filters: { status: ["active"], provinces: ["madrid"] } });
    expect(gaps.rows.map((row) => row.value)).not.toContain("python");
    expect(gaps.rows.map((row) => row.value)).not.toContain("javascript");
  });

  it("filtrar una temática no cambia la lista de huecos", () => {
    const before = buildTopicGaps({ data: tData, index: tIndex, filters: { status: ["active"], provinces: ["sevilla"] } });
    const after = buildTopicGaps({ data: tData, index: tIndex, filters: { status: ["active"], provinces: ["sevilla"], tags: ["kubernetes"] } });
    expect(after.rows.map((row) => row.value)).toEqual(before.rows.map((row) => row.value));
    expect(after.rows.find((row) => row.value === "kubernetes").selected).toBe(true);
  });
});

describe("cobertura de datos", () => {
  it("lo que falta en cada campo es lo que lista su filtro", () => {
    const filters = { status: ["active"] };
    for (const row of buildCoverageRows({ data, index, filters })) {
      expect(row.filled + row.missingCount).toBe(row.total);
      if (!row.missing) continue;
      const listed = searchFaceted(data, index, { ...filters, [row.missing.field]: [row.missing.value] }).length;
      expect([row.id, listed]).toEqual([row.id, row.missingCount]);
    }
  });

  it("con una provincia filtrada, la provincia no se cruza (sería la cifra de toda España)", () => {
    const rows = buildCoverageRows({ data, index, filters: { status: ["active"], provinces: ["malaga"] } });
    expect(rows.find((row) => row.id === "location")).toMatchObject({ total: 1, filled: 1, missing: null });
  });

  it("cada campo con filtro de «falta» usa una dimensión del panel", () => {
    const fields = new Set(STATS_DIMENSIONS.map((d) => d.field));
    for (const entry of STATS_COVERAGE_FIELDS) if (entry.missing) expect(fields.has(entry.missing.field)).toBe(true);
  });

  it("por comunidad autónoma, ordenado por lo que falta y con «sin comunidad autónoma» al final", () => {
    const { rows } = buildCoverageByZone({ data, index, filters: { status: ["active"] }, coverageId: "contact" });
    expect(rows.at(-1).value).toBe(STATS_NONE);
    const andalucia = rows.find((row) => row.value === "andalucia");
    expect(andalucia).toMatchObject({ total: 2, filled: 1, missingCount: 1 });
    const listed = searchFaceted(data, index, { status: ["active"], regions: ["andalucia"] }).length;
    expect(listed).toBe(andalucia.total);
  });
});

describe("buildCoverageByProvince: el mapa de lo que falta", () => {
  it("cada provincia cuenta lo que lista su filtro, con o sin el dato; sin provincia aparte", () => {
    const filters = { status: ["active"] };
    for (const coverageId of ["reviewed", "contact"]) {
      const { rows, none } = buildCoverageByProvince({ data, index, filters, coverageId });
      for (const row of rows) {
        expect(row.filled + row.missingCount).toBe(row.total);
        const listed = searchFaceted(data, index, { ...filters, provinces: [row.value] }).length;
        expect([row.value, listed]).toEqual([row.value, row.total]);
      }
      expect(none.filled + none.missingCount).toBe(none.total);
    }
  });

  it("se cuenta sin el filtro de provincia, y con una comunidad autónoma sólo salen sus provincias", () => {
    const all = buildCoverageByProvince({ data, index, filters: { status: ["active"] } });
    const picked = buildCoverageByProvince({ data, index, filters: { status: ["active"], provinces: ["malaga"] } });
    expect(picked.rows.map((row) => [row.value, row.total])).toEqual(all.rows.map((row) => [row.value, row.total]));
    expect(picked.rows.find((row) => row.value === "malaga").selected).toBe(true);
    const zone = buildCoverageByProvince({ data, index, filters: { status: ["active"], regions: ["andalucia"] } });
    expect(zone.rows).toHaveLength(8);
  });
});

describe("assessSample: cuándo la muestra no da para leer la gráfica", () => {
  it("menos de 10 con dato: insuficiente; menos de la mitad declarado: baja por cobertura; menos de 30: baja", () => {
    expect(assessSample({ known: 9, total: 400 })).toMatchObject({ level: "insufficient", reason: "count" });
    expect(assessSample({ known: 40, total: 400 })).toMatchObject({ level: "low", reason: "coverage" });
    expect(assessSample({ known: 20, total: 25 })).toMatchObject({ level: "low", reason: "count" });
    expect(assessSample({ known: 300, total: 400 })).toMatchObject({ level: "ok", reason: null });
  });

  it("descuenta vacíos y «desconocido», pero no el «sin dato» de los derivados", () => {
    const scope = { total: 40, missing: 0, rows: [{ value: "unknown", count: 35 }, { value: "local", count: 5 }] };
    expect(assessChartSample(scope, "geographicScope")).toMatchObject({ known: 5, level: "insufficient" });
    const platforms = { total: 40, missing: 0, rows: [{ value: STATS_NONE, count: 30 }, { value: "meetup", count: 10 }] };
    expect(assessChartSample(platforms, "eventPlatforms")).toMatchObject({ known: 40, level: "ok" });
  });
});

describe("visibleSectionCharts", () => {
  const section = {
    id: "what",
    charts: [{ field: "communityType" }, { field: "tags", secondary: true }, { field: "langs", secondary: true }],
  };

  it("esconde las secundarias hasta que se abre la sección", () => {
    const closed = visibleSectionCharts(section, {});
    expect(closed.shown.map((c) => c.field)).toEqual(["communityType"]);
    expect(closed.hidden.map((c) => c.field)).toEqual(["tags", "langs"]);
    const open = visibleSectionCharts(section, {}, true);
    expect(open.shown).toHaveLength(3);
    expect(open.hidden).toEqual([]);
  });

  it("enseña una secundaria con su filtro puesto: el chip no se queda sin barra", () => {
    const { shown, hidden } = visibleSectionCharts(section, { langs: ["ca"] });
    expect(shown.map((c) => c.field)).toEqual(["communityType", "langs"]);
    expect(hidden.map((c) => c.field)).toEqual(["tags"]);
  });

  it("en Explorar, «Qué son y de qué tratan» deja tres gráficas a la vista", () => {
    const what = STATS_PANELS[0].sections.find((entry) => entry.id === "what");
    expect(visibleSectionCharts(what, {}).shown.map((c) => c.field)).toEqual(["communityType", "eventFormat", "tagFamilies"]);
  });
});
