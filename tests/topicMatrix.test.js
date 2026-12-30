import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readCommunities } from "../scripts/lib/communities-store.js";
import { buildInverseIndex } from "../src/data/invertedindex.js";
import { searchFaceted } from "../src/data/searchFaceted.js";
import { deriveStatsFields, prepareStatsRecord } from "../src/lib/directoryStats.js";
import { buildTagFamilyIndex } from "../src/lib/tagFamilies.js";
import { buildTopicRegionMatrix } from "../src/lib/topicMatrix.js";

const community = (id, overrides = {}) => ({
  id, status: "active", communityType: "tech-meetup", eventFormat: "in-person", tags: [], targetAudience: [],
  humanValidated: false, geographicScope: "unknown", ...overrides,
});
// Málaga (Andalucía): 12, 6 de seguridad. Madrid: 20, 2 de seguridad. Soria: 3, todas de seguridad.
const raw = [
  ...Array.from({ length: 12 }, (_, i) => community(i + 1, { locations: [{ name: "Málaga" }], fam: i < 6 ? ["security"] : ["languages"] })),
  ...Array.from({ length: 20 }, (_, i) => community(i + 20, { locations: [{ name: "Madrid" }], fam: i < 2 ? ["security"] : ["languages"] })),
  ...Array.from({ length: 3 }, (_, i) => community(i + 50, { locations: [{ name: "Soria" }], fam: ["security"] })),
  community(60, { locations: [{ name: "Málaga" }], fam: [], matchesAllTags: true }),
  community(61, { locations: [{ name: "Málaga" }], fam: [] }),
  community(62, { locations: [{ name: "Madrid" }], fam: ["security"], status: "inactive" }),
];
const data = raw.map(({ fam, ...c }) => ({ ...c, ...deriveStatsFields(c), tagFamilies: fam }));
const index = buildInverseIndex(data);

describe("buildTopicRegionMatrix", () => {
  const matrix = buildTopicRegionMatrix({ data, index, filters: { status: ["active"] } });
  const cell = (family, region) => matrix.rows.find((row) => row.value === family).cells.find((c) => c.region === region);

  it("cuenta las dedicadas, sin generalistas ni las que no tienen temática", () => {
    expect(matrix.total).toBe(35);
    expect(matrix.generalists).toBe(1);
    expect(matrix.untagged).toBe(1);
    expect(matrix.rows.map((row) => row.value)).toEqual(["languages", "security"]);
    expect(matrix.columns[0]).toMatchObject({ value: "madrid", total: 20, sample: true });
  });

  it("cociente frente a España: Andalucía por encima en seguridad, Madrid por debajo", () => {
    // Seguridad: 11 de 35 en España (31 %). Andalucía 6/12 = 50 % → ×1,6; Madrid 2/20 = 10 % → ×0,3.
    expect(cell("security", "andalucia")).toMatchObject({ count: 6, comparable: true, cls: 3 });
    expect(cell("security", "madrid")).toMatchObject({ count: 2, comparable: true, cls: 0 });
  });

  it("no compara zonas con menos de 10 dedicadas ni celdas donde no tocaría ni una", () => {
    expect(cell("security", "castilla-y-leon")).toMatchObject({ count: 3, comparable: false, cls: null });
    // Una zona sin ninguna dedicada no es columna: se nombra aparte.
    expect(matrix.columns.map((column) => column.value)).toEqual(["madrid", "andalucia", "castilla-y-leon"]);
    expect(matrix.emptyRegions).toContain("galicia");
  });

  it("no se cuenta con los filtros de territorio ni temática", () => {
    const filtered = buildTopicRegionMatrix({ data, index, filters: { status: ["active"], regions: ["andalucia"], tagFamilies: ["security"] } });
    expect(filtered.total).toBe(35);
    expect(filtered.columns.find((column) => column.value === "andalucia").selected).toBe(true);
    expect(filtered.rows.find((row) => row.value === "security").selected).toBe(true);
  });
});

// Cada celda es lo que lista el filtro familia + zona, quitando las generalistas.
describe("matriz sobre el dataset real", () => {
  const tagFamilyIndex = buildTagFamilyIndex(JSON.parse(readFileSync("public/data/tags.json", "utf8")));
  const real = readCommunities().filter((c) => c.id != null && c.hidden !== true).map((c) => prepareStatsRecord(c, { tagFamilyIndex }));
  const realIndex = buildInverseIndex(real);
  const filters = { status: ["active"] };

  it("cada celda cuadra con su filtro", () => {
    const matrix = buildTopicRegionMatrix({ data: real, index: realIndex, filters });
    expect(matrix.rows.length).toBeGreaterThan(5);
    for (const row of matrix.rows.slice(0, 5)) {
      for (const cell of row.cells.slice(0, 6)) {
        const listed = searchFaceted(real, realIndex, { ...filters, tagFamilies: [row.value], regions: [cell.region] })
          .filter((community) => !community.matchesAllTags);
        expect(cell.count, `${row.value} × ${cell.region}`).toBe(listed.length);
      }
    }
  });
});
