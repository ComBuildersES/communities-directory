import { describe, expect, it } from "vitest";
import { readCommunities } from "../scripts/lib/communities-store.js";
import { buildInverseIndex } from "../src/data/invertedindex.js";
import { searchFaceted } from "../src/data/searchFaceted.js";
import { deriveStatsFields, STATS_NONE } from "../src/lib/directoryStats.js";
import { CONCENTRATION_FIELDS, describeChartInsight, describePeak } from "../src/lib/statsInsights.js";
import { buildChartStats, leadingUnion } from "../src/lib/statsView.js";

const row = (value, count, extra = {}) => ({ value, count, referenceCount: count, selected: false, ...extra });
const chart = (rows, extra = {}) => ({
  total: 100, missing: 0, generalists: 0, hasReference: false, referenceTotal: 100, rows, leading: null, ...extra,
});
const label = (_, value) => value.toUpperCase();
const plain = (text) => String(text).replace(/\s/g, " ");
// Intl separa el número del «%» con un espacio duro: se compara con uno normal.
const insightOf = (...args) => {
  const insight = describeChartInsight(...args);
  if (insight) for (const key of Object.keys(insight.values)) if (typeof insight.values[key] === "string") insight.values[key] = plain(insight.values[key]);
  return insight;
};

describe("leadingUnion: comunidades distintas, no barras sumadas", () => {
  it("quien tiene dos sedes cuenta una vez", () => {
    const communities = [
      { provinces: ["madrid", "barcelona"] },
      { provinces: ["madrid"] },
      { provinces: ["barcelona"] },
      { provinces: ["sevilla"] },
      { provinces: [STATS_NONE] },
    ];
    const rows = [row("madrid", 2), row("barcelona", 2), row("sevilla", 1), row(STATS_NONE, 1)];
    const { values, union } = leadingUnion(communities, { field: "provinces" }, rows);
    expect(values).toEqual(["barcelona", "madrid", "sevilla"]);
    // Sumando barras serían 2, 4 y 5.
    expect(union).toEqual([2, 3, 4]);
  });

  it("las generalistas entran desde la primera", () => {
    const communities = [{ tags: ["a"] }, { matchesAllTags: true, tags: [] }];
    const { union } = leadingUnion(communities, { field: "tags", matchesAllKey: "matchesAllTags" }, [row("a", 2)]);
    expect(union).toEqual([2]);
  });
});

describe("describeChartInsight", () => {
  it("más de la mitad en un valor", () => {
    const stats = chart([row("a", 60), row("b", 40)], { leading: { values: ["a", "b"], union: [60, 100] } });
    const insight = insightOf(stats, "communityType", { labelFor: label });
    expect(insight.key).toBe("majority");
    expect(insight.values.label).toBe("A");
    expect(insight.highlight).toEqual(["a"]);
  });

  it("los primeros que llegan a la mitad, contando comunidades", () => {
    const stats = chart([row("madrid", 30), row("barcelona", 25), row("sevilla", 10)],
      { leading: { values: ["madrid", "barcelona", "sevilla"], union: [30, 52, 60] } });
    const insight = insightOf(stats, "provinces", { labelFor: label });
    expect(insight.key).toBe("half");
    expect(insight.values.labels).toBe("MADRID y BARCELONA");
    expect(insight.values.share).toBe("52 %");
    expect(insight.highlight).toEqual(["madrid", "barcelona"]);
  });

  it("sin llegar a la mitad, las tres primeras si suman al menos un cuarto", () => {
    const stats = chart([row("a", 15), row("b", 10), row("c", 8), row("d", 5)],
      { leading: { values: ["a", "b", "c"], union: [15, 25, 33] } });
    expect(insightOf(stats, "provinces", { labelFor: label }).key).toBe("top");
  });

  it("en temáticas no habla de concentración: lo más frecuente", () => {
    expect(CONCENTRATION_FIELDS.has("tags")).toBe(false);
    const stats = chart([row("wordpress", 14), row("security", 12)], { leading: { values: ["wordpress", "security"], union: [14, 60] } });
    const insight = insightOf(stats, "tags", { labelFor: label });
    expect(insight.key).toBe("leader");
    expect(insight.values).toMatchObject({ label: "WORDPRESS", share: "14 %" });
  });

  it("empate en cabeza", () => {
    const stats = chart([row("a", 12), row("b", 12), row("c", 3)]);
    expect(insightOf(stats, "tags", { labelFor: label })).toMatchObject({ key: "tie", highlight: ["a", "b"] });
  });

  it("«sin provincia» no encabeza el territorio", () => {
    const stats = chart([row(STATS_NONE, 20), row("madrid", 15), row("sevilla", 5)], { leading: { values: ["madrid", "sevilla"], union: [15, 20] } });
    expect(insightOf(stats, "provinces", { labelFor: label })).toMatchObject({ key: "leader", highlight: ["madrid"] });
  });

  it("«sin plataforma» no es lo más frecuente aunque sea la barra más larga", () => {
    const stats = chart([row(STATS_NONE, 215), row("meetup", 142), row("network", 26)], { total: 400 });
    expect(insightOf(stats, "signupPlatforms", { labelFor: label })).toMatchObject({ key: "leader", highlight: ["meetup"] });
  });

  it("con un valor seleccionado, cuánto es ese valor", () => {
    const stats = chart([row("a", 60), row("b", 8, { selected: true })]);
    expect(insightOf(stats, "communityType", { labelFor: label })).toMatchObject({
      key: "selected", values: { label: "B", count: 8, share: "8 %" }, highlight: ["b"],
    });
  });

  it("con filtros, la barra que más se aparta de la base", () => {
    const stats = chart(
      [row("conference", 20, { referenceCount: 40 }), row("tech-meetup", 30, { referenceCount: 300 })],
      { total: 60, hasReference: true, referenceTotal: 400 },
    );
    const insight = insightOf(stats, "communityType", { labelFor: label });
    // Meetups: 50 % frente a 75 % (25 puntos); conferencias: 33 % frente a 10 % (23).
    expect(insight).toMatchObject({ key: "below", values: { label: "TECH-MEETUP", share: "50 %", reference: "75 %" } });
  });

  it("una diferencia pequeña no es noticia", () => {
    const stats = chart([row("a", 52, { referenceCount: 200 }), row("b", 48, { referenceCount: 200 })],
      { hasReference: true, referenceTotal: 400 });
    expect(insightOf(stats, "tags", { labelFor: label }).key).toBe("leader");
  });

  it("una sola barra no tiene conclusión", () => {
    expect(insightOf(chart([row("andalucia", 33), row(STATS_NONE, 2)], { total: 35 }), "regions")).toBeNull();
  });

  it("«desconocido» no es titular", () => {
    const stats = chart([row("unknown", 30), row("local", 20), row("national", 15)], {
      total: 65, leading: { values: ["unknown", "local", "national"], union: [30, 50, 65] },
    });
    // Se calcula sobre lo declarado (35 de 65, más de la mitad): la muestra es «ok».
    expect(insightOf(stats, "geographicScope", { labelFor: label })).toMatchObject({ key: "leader", highlight: ["local"] });
  });

  it("con poco declarado tampoco: manda el aviso de muestra", () => {
    expect(insightOf(chart([row("speakers", 6), row("volunteers", 4)], { missing: 80 }), "openTo")).toBeNull();
  });

  it("con muestra insuficiente no afirma nada", () => {
    expect(insightOf(chart([row("a", 5)], { total: 5 }), "tags")).toBeNull();
    expect(insightOf(chart([], { total: 0 }), "tags")).toBeNull();
  });
});

describe("describePeak", () => {
  it("el mes con más, o los dos empatados", () => {
    const months = [{ label: "enero", count: 2 }, { label: "octubre", count: 9 }, { label: "mayo", count: 4 }];
    expect(describePeak(months)).toMatchObject({ key: "peak", values: { label: "octubre", count: 9 } });
    expect(describePeak([...months, { label: "noviembre", count: 9 }]).values.label).toBe("octubre y noviembre");
    expect(describePeak([{ label: "a", count: 0 }])).toBeNull();
  });
});

// «Madrid, Barcelona y Málaga reúnen el 36 %» tiene que ser lo que lista ese filtro.
describe("la concentración cuadra con el filtro (dataset real)", () => {
  const data = readCommunities()
    .filter((c) => c.id != null && c.hidden !== true)
    .map((c) => ({ ...c, geographicScope: c.geographicScope || "unknown", ...deriveStatsFields(c) }));
  const index = buildInverseIndex(data);
  for (const field of CONCENTRATION_FIELDS) {
    it(field, () => {
      const stats = buildChartStats({ data, index, filters: { status: ["active"] }, field });
      const { values, union } = stats.leading;
      values.forEach((_, rank) => {
        const listed = searchFaceted(data, index, { status: ["active"], [field]: values.slice(0, rank + 1) }).length;
        expect({ rank, count: listed }).toEqual({ rank, count: union[rank] });
      });
    });
  }
});
