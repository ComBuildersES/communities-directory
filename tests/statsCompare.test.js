import { describe, expect, it } from "vitest";
import { buildInverseIndex } from "../src/data/invertedindex.js";
import { searchFaceted } from "../src/data/searchFaceted.js";
import { deriveStatsFields } from "../src/lib/directoryStats.js";
import {
  buildCompareChart,
  buildGroups,
  compareAxis,
  compareMapCounts,
  describeCompareInsight,
  formatStatsSplit,
  groupFilters,
  isCompareChartVisible,
  isComparing,
  MAX_SPLIT_GROUPS,
  parseStatsSplit,
  toggleSplitValue,
} from "../src/lib/statsCompare.js";

const community = (id, overrides = {}) => ({
  id, status: "active", communityType: "tech-meetup", eventFormat: "in-person", tags: [], targetAudience: [],
  humanValidated: false, geographicScope: "unknown", ...overrides,
});
// 12 en Málaga (4 online), 12 en Sevilla (todas presenciales, 6 conferencias), 1 inactiva.
const raw = [
  ...Array.from({ length: 12 }, (_, i) => community(i + 1, { locations: [{ name: "Málaga" }], eventFormat: i < 4 ? "online" : "in-person", tags: i < 3 ? ["python"] : [] })),
  ...Array.from({ length: 12 }, (_, i) => community(i + 20, { locations: [{ name: "Sevilla" }], communityType: i < 6 ? "conference" : "tech-meetup", tags: i < 2 ? ["python"] : [] })),
  community(40, { locations: [{ name: "Málaga" }], status: "inactive" }),
  community(41, { locations: [{ name: "Sevilla" }], matchesAllTags: true }),
];
const data = raw.map((c) => ({ ...c, ...deriveStatsFields(c), tagFamilies: c.tags.length ? ["languages"] : [] }));
const index = buildInverseIndex(data);
const shortKeys = { provinces: "pr", communityType: "ct", tags: "t" };

describe("split en la URL", () => {
  it("lee la clave corta y no pasa de 4 grupos", () => {
    expect(parseStatsSplit("?split=pr:malaga,sevilla", { shortKeys })).toEqual({ field: "provinces", values: ["malaga", "sevilla"] });
    expect(parseStatsSplit("?split=pr:a,b,c,d,e", { shortKeys }).values).toHaveLength(MAX_SPLIT_GROUPS);
    expect(parseStatsSplit("?split=nope:a,b", { shortKeys })).toBeNull();
    expect(formatStatsSplit({ field: "provinces", values: ["malaga", "sevilla"] }, { shortKeys })).toBe("pr:malaga,sevilla");
  });

  it("añadir y quitar; cambiar de dimensión empieza de cero", () => {
    let split = toggleSplitValue(null, "provinces", "malaga");
    expect(isComparing(split)).toBe(false);
    split = toggleSplitValue(split, "provinces", "sevilla");
    expect(isComparing(split)).toBe(true);
    expect(toggleSplitValue(split, "communityType", "conference")).toEqual({ field: "communityType", values: ["conference"] });
    expect(toggleSplitValue({ field: "tags", values: ["a"] }, "tags", "a")).toBeNull();
  });
});

describe("grupos", () => {
  const filters = { status: ["active"], provinces: ["madrid"] };
  const split = { field: "provinces", values: ["malaga", "sevilla"] };

  it("cada grupo son los filtros actuales con su valor en la dimensión partida", () => {
    expect(groupFilters(filters, "provinces", "malaga")).toEqual({ status: ["active"], provinces: ["malaga"] });
    const { groups } = buildGroups({ data, index, filters, split });
    expect(groups.map((group) => group.total)).toEqual([12, 13]);
  });

  it("al partir por temática las generalistas no entran, y se dice cuántas", () => {
    const { groups, generalistsExcluded } = buildGroups({ data, index, filters: { status: ["active"] }, split: { field: "tags", values: ["python"] } });
    expect(groups[0].total).toBe(5);
    expect(generalistsExcluded).toBe(1);
  });

  it("cuenta las que están en más de un grupo", () => {
    const { overlap } = buildGroups({ data, index, filters: { status: ["active"] }, split: { field: "communityType", values: ["conference", "tech-meetup"] } });
    expect(overlap).toBe(0);
    const multi = [{ id: 1, status: "active", tags: ["a", "b"] }, { id: 2, status: "active", tags: ["a"] }, { id: 3, status: "active", tags: ["b"] }];
    const both = buildGroups({ data: multi, index: buildInverseIndex(multi), filters: {}, split: { field: "tags", values: ["a", "b"] } });
    expect(both.groups.map((group) => group.total)).toEqual([2, 2]);
    expect(both.overlap).toBe(1);
  });

  it("la gráfica de la propia dimensión (o la ligada) no se compara", () => {
    expect(isCompareChartVisible("provinces", split)).toBe(false);
    expect(isCompareChartVisible("regions", split)).toBe(false);
    expect(isCompareChartVisible("eventFormat", split)).toBe(true);
    expect(isCompareChartVisible("tagFamilies", { field: "tags", values: [] })).toBe(false);
  });
});

describe("gráfica comparada", () => {
  const filters = { status: ["active"] };
  const split = { field: "provinces", values: ["malaga", "sevilla"] };

  it("porcentaje sobre cada grupo, y el total de referencia", () => {
    const chart = buildCompareChart({ data, index, filters, split, field: "eventFormat" });
    const online = chart.rows.find((row) => row.value === "online");
    expect(online.counts).toEqual([4, 0]);
    expect(online.shares[0]).toBeCloseTo(4 / 12);
    expect(chart.groups.map((group) => group.total)).toEqual([12, 13]);
    expect(online.referenceShare).toBeCloseTo(4 / 25);
  });

  it("cada recuento es lo que lista el filtro del grupo", () => {
    const { groups } = buildGroups({ data, index, filters, split });
    const chart = buildCompareChart({ data, index, filters, split, field: "communityType", groups });
    for (const row of chart.rows) {
      groups.forEach((group, position) => {
        const listed = searchFaceted(data, index, { ...group.filters, communityType: [row.value] }).length;
        expect(listed).toBe(row.counts[position]);
      });
    }
  });

  it("la conclusión es la fila donde más se separan", () => {
    const chart = buildCompareChart({ data, index, filters, split, field: "communityType" });
    const insight = describeCompareInsight(chart, { groupLabel: (value) => value.toUpperCase() });
    expect(insight.key).toBe("spread");
    expect(insight.values).toMatchObject({ label: "tech-meetup", highGroup: "MALAGA", lowGroup: "SEVILLA" });
  });

  it("«desconocido» nunca es la conclusión", () => {
    const chart = {
      field: "geographicScope",
      groups: [{ value: "a", sample: { level: "ok" } }, { value: "b", sample: { level: "ok" } }],
      rows: [
        { value: "unknown", shares: [0.9, 0.2], counts: [90, 20] },
        { value: "local", shares: [0.05, 0.4], counts: [5, 40] },
      ],
    };
    expect(describeCompareInsight(chart).values.label).toBe("local");
  });

  it("sin dos grupos con muestra no hay conclusión", () => {
    const tiny = buildCompareChart({ data, index, filters, split: { field: "provinces", values: ["malaga", "madrid"] }, field: "communityType" });
    expect(describeCompareInsight(tiny)).toBeNull();
  });
});

// Cada punto de una gráfica comparada es lo que listaría el filtro de su grupo (sin generalistas).
describe("comparación sobre el dataset real", async () => {
  const { readFileSync } = await import("node:fs");
  const { readCommunities } = await import("../scripts/lib/communities-store.js");
  const { prepareStatsRecord } = await import("../src/lib/directoryStats.js");
  const { buildTagFamilyIndex } = await import("../src/lib/tagFamilies.js");
  const tagFamilyIndex = buildTagFamilyIndex(JSON.parse(readFileSync("public/data/tags.json", "utf8")));
  const real = readCommunities().filter((c) => c.id != null && c.hidden !== true).map((c) => prepareStatsRecord(c, { tagFamilyIndex }));
  const realIndex = buildInverseIndex(real);
  const filters = { status: ["active"] };

  for (const split of [{ field: "tagFamilies", values: ["security", "hardware", "devops"] }, { field: "provinces", values: ["madrid", "barcelona"] }]) {
    it(`partir por ${split.field}`, () => {
      const { groups } = buildGroups({ data: real, index: realIndex, filters, split });
      for (const field of ["communityType", "eventFormat", "eventPlatforms"]) {
        const chart = buildCompareChart({ data: real, index: realIndex, filters, split, field, groups });
        for (const row of chart.rows) {
          groups.forEach((group, position) => {
            const listed = searchFaceted(real, realIndex, { ...group.filters, [field]: [row.value] })
              .filter((community) => split.field !== "tagFamilies" || !community.matchesAllTags).length;
            expect({ field, value: row.value, group: group.value, count: listed }).toEqual({ field, value: row.value, group: group.value, count: row.counts[position] });
          });
        }
      }
    });
  }
});

describe("compareMapCounts: mapas pequeños con la misma escala", () => {
  it("porcentaje de cada grupo en tantos por mil, sin «sin dato» y con un máximo común", () => {
    const chart = {
      groups: [{ value: "a", total: 10 }, { value: "b", total: 4 }],
      rows: [
        { value: "malaga", shares: [0.5, 0.25] },
        { value: "sevilla", shares: [0.1, 0.75] },
        { value: "none", shares: [0.4, 0] },
      ],
    };
    const { perGroup, sizeMax } = compareMapCounts(chart);
    expect([...perGroup[0]]).toEqual([["malaga", 500], ["sevilla", 100]]);
    expect([...perGroup[1]]).toEqual([["malaga", 250], ["sevilla", 750]]);
    expect(sizeMax).toBe(750);
  });
});

describe("compareAxis", () => {
  it("paso redondo, como mucho 5 tramos, y la escala acaba en una marca", () => {
    expect(compareAxis(0.22)).toEqual({ scale: 0.25, ticks: [0, 0.05, 0.1, 0.15, 0.2, 0.25] });
    expect(compareAxis(0.92)).toEqual({ scale: 1, ticks: [0, 0.2, 0.4, 0.6, 0.8, 1] });
    expect(compareAxis(0.16)).toEqual({ scale: 0.2, ticks: [0, 0.05, 0.1, 0.15, 0.2] });
    // Exactamente en una marca: no añade otra vacía.
    expect(compareAxis(0.2).scale).toBe(0.2);
    // Pista estrecha: menos tramos, y más redondos.
    expect(compareAxis(0.97, { maxTicks: 2 })).toEqual({ scale: 1, ticks: [0, 0.5, 1] });
    // Con todo a cero, un mínimo legible.
    expect(compareAxis(0)).toEqual({ scale: 0.05, ticks: [0, 0.01, 0.02, 0.03, 0.04, 0.05] });
  });
});

describe("buildGroups: total de la raya gris", () => {
  it("es la base (estado), no los filtros ni la suma de los grupos", () => {
    const split = { field: "communityType", values: ["conference"] };
    const { referenceTotal } = buildGroups({ data: data, index: index, filters: { status: ["active"], eventFormat: ["online"] }, split });
    expect(referenceTotal).toBe(data.filter((c) => c.status === "active").length);
  });
});
