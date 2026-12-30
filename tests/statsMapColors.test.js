import { describe, expect, it } from "vitest";
import { buildClashMapClasses, CLASH_ANNOUNCED_CLASS, CLASH_LAST_YEAR_CLASS, buildCoverageMapClasses, buildTerritoryMapClasses, coverageClassFor, EMPTY_PROVINCE_CLASS, OUTSIDE_ZONE_CLASS, VENUE_GROUPS, venueGroupOf } from "../src/components/StatsView/statsMapColors.js";
import { COMMUNITY_TYPE_OPTIONS } from "../src/lib/communitySubmission.js";

const population = { provinces: {
  malaga: { population: 1000000 }, sevilla: { population: 2000000 }, madrid: { population: 7000000 },
} };
// Con filtros además de la base, la gráfica trae a cero las provincias del resto (fantasma).
const stats = { total: 30, missing: 0, rows: [
  { value: "malaga", count: 20 }, { value: "sevilla", count: 10 }, { value: "madrid", count: 0 },
] };

describe("buildTerritoryMapClasses", () => {
  it("con una zona, la media es la de sus provincias, y las de fuera se pintan aparte", () => {
    const result = buildTerritoryMapClasses({
      mode: "relative", stats, population, domain: ["malaga", "sevilla"],
      relativeLabel: (index) => `c${index}`, outsideLabel: "Fuera de Andalucía",
    });
    expect(result.reference).toEqual({ count: 30, inhabitants: 3000000, rate: 1 });
    expect(result.classOf("malaga")).toBe(4); // ×2
    expect(result.classOf("sevilla")).toBe(1); // ×0,5
    expect(result.classOf("madrid")).toBe(OUTSIDE_ZONE_CLASS);
    expect(result.classes.at(-1)).toEqual({ value: OUTSIDE_ZONE_CLASS, label: "Fuera de Andalucía", color: "#ffffff" });
  });

  it("los cortes por habitante sólo miran la zona", () => {
    const result = buildTerritoryMapClasses({ mode: "rate", stats, population, domain: ["malaga", "sevilla"] });
    expect(result.classes.map((entry) => entry.value)).not.toContain(OUTSIDE_ZONE_CLASS);
    expect(result.classOf("madrid")).toBe(OUTSIDE_ZONE_CLASS);
    expect(result.classOf("malaga")).toBeGreaterThan(result.classOf("sevilla"));
  });

  it("por número no hay clases", () => {
    expect(buildTerritoryMapClasses({ mode: "count", stats, population, domain: ["malaga"] }).classes).toBeNull();
  });
});

describe("buildTerritoryMapClasses en especialización", async () => {
  const { buildTopicSpecialization } = await import("../src/lib/topicSpecialization.js");
  const { SMALL_SAMPLE_CLASS } = await import("../src/components/StatsView/statsMapColors.js");
  const many = (n, provinces, tagFamilies) => Array.from({ length: n }, () => ({ provinces, tagFamilies }));
  const specialization = buildTopicSpecialization([
    ...many(8, ["malaga"], ["security"]), ...many(4, ["malaga"], ["data"]),
    ...many(2, ["madrid"], ["security"]), ...many(18, ["madrid"], ["data"]),
    ...many(3, ["soria"], ["security"]),
  ], { families: ["security"], domain: ["malaga", "madrid", "soria"] });
  const result = buildTerritoryMapClasses({
    mode: "specialization", stats: { rows: [] }, population, domain: ["malaga", "madrid", "soria"],
    specialization, relativeLabel: (i) => `c${i}`, smallSampleLabel: "pocas",
  });

  it("colorea por el peso de la familia, raya las de poca muestra y deja fuera lo demás", () => {
    expect(result.classOf("malaga")).toBe(3); // 8/12 frente a 13/35: ×1,8
    expect(result.classOf("madrid")).toBe(0);
    expect(result.classOf("soria")).toBe(SMALL_SAMPLE_CLASS);
    expect(result.classOf("cuenca")).toBe(OUTSIDE_ZONE_CLASS);
    expect(result.classes.find((entry) => entry.value === SMALL_SAMPLE_CLASS)).toMatchObject({ label: "pocas", pattern: "hatch" });
  });
});

describe("venueGroupOf", () => {
  it("cada tipo cae en un grupo, conferencias y hackathones juntos, y lo minoritario en «otros»", () => {
    expect(venueGroupOf("tech-meetup")).toBe("meetup");
    expect(venueGroupOf("conference")).toBe("bigEvents");
    expect(venueGroupOf("hackathon")).toBe("bigEvents");
    expect(venueGroupOf("hacklab")).toBe("hacklab");
    expect(venueGroupOf("mutual-aid")).toBe("other");
    const ids = VENUE_GROUPS.map((group) => group.id);
    for (const type of COMMUNITY_TYPE_OPTIONS) expect(ids).toContain(venueGroupOf(type));
  });

  it("«otros» va en gris y los colores no se repiten", () => {
    const colors = VENUE_GROUPS.map((group) => group.color);
    expect(new Set(colors).size).toBe(colors.length);
    expect(VENUE_GROUPS.at(-1).id).toBe("other");
  });
});

describe("buildCoverageMapClasses", () => {
  it("tramos fijos de 20 %, sin comunidades en gris y fuera de la zona aparte", () => {
    expect([0, 0.19, 0.2, 0.79, 0.8, 1].map(coverageClassFor)).toEqual([0, 0, 1, 3, 4, 4]);
    expect(coverageClassFor(null)).toBe(EMPTY_PROVINCE_CLASS);
    const { classes, classOf } = buildCoverageMapClasses({
      rows: [{ value: "malaga", share: 0.5 }, { value: "soria", share: null }],
      emptyLabel: "Sin comunidades", outsideLabel: "Fuera",
    });
    expect(classes[0].label).toMatch(/0.*20/);
    expect(classOf("malaga")).toBe(2);
    expect(classOf("soria")).toBe(EMPTY_PROVINCE_CLASS);
    expect(classOf("madrid")).toBe(OUTSIDE_ZONE_CLASS);
    expect(classes.map((entry) => entry.value)).toContain(OUTSIDE_ZONE_CLASS);
  });
});

describe("buildClashMapClasses", () => {
  it("anunciado manda sobre hace un año, y sin nada va en gris", () => {
    const byProvince = new Map([
      ["malaga", { announced: [{}], lastYear: [{}] }],
      ["sevilla", { announced: [], lastYear: [{}] }],
    ]);
    const { classOf, classes } = buildClashMapClasses({ byProvince, labels: { announced: "a", lastYear: "b", none: "c" } });
    expect([classOf("malaga"), classOf("sevilla"), classOf("madrid")]).toEqual([CLASH_ANNOUNCED_CLASS, CLASH_LAST_YEAR_CLASS, EMPTY_PROVINCE_CLASS]);
    expect(classes).toHaveLength(3);
  });
});
