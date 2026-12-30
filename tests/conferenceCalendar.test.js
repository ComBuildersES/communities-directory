import { describe, expect, it } from "vitest";
import { buildMonthlyEditions, clashesByProvince, findClashes, holidaysNear, nextMidMonth } from "../src/lib/conferenceCalendar.js";

const edition = (name, start, end = start, overrides = {}) => ({ name, start, end, communityIds: [1], past: false, cfp: null, ...overrides });

describe("buildMonthlyEditions", () => {
  it("cuenta conferencias por mes, no ediciones, y separa celebradas de anunciadas", () => {
    const rows = buildMonthlyEditions([
      edition("A 2026", "2026-10-10", "2026-10-11", { past: true }),
      edition("A 2027", "2027-10-14", "2027-10-15", { cfp: { closes: "2027-06-30" } }),
      edition("B 2027", "2027-10-20", "2027-10-20", { communityIds: [2] }),
      edition("C 2027", "2027-04-01", "2027-04-01", { communityIds: [3] }),
    ], new Set([1, 2]), { referenceIds: new Set([1, 2, 3]) });
    expect(rows).toHaveLength(12);
    expect(rows[9]).toMatchObject({ month: 10, count: 2, held: 1, announced: 2, referenceCount: 2 });
    expect(rows[3]).toMatchObject({ count: 0, referenceCount: 1 });
    expect(rows[5].cfpCloses).toBe(1);
  });
});

describe("findClashes", () => {
  const editions = [
    edition("Otra 2026", "2026-10-12", "2026-10-13", { communityIds: [5], past: true }),
    edition("A 2026", "2026-10-10", "2026-10-11", { past: true }),
    edition("A 2027", "2027-10-14", "2027-10-15"),
    edition("Lejos", "2027-11-30", "2027-11-30", { communityIds: [9] }),
  ];

  it("anunciadas a ±7 días y, de hace un año, las que no han anunciado aún", () => {
    const { announced, lastYear } = findClashes(editions, "2027-10-16", { ids: new Set([1]), today: "2026-12-29" });
    expect(announced.map((e) => [e.name, e.distance, e.matches])).toEqual([["A 2027", -1, true]]);
    expect(lastYear.map((e) => [e.name, e.matches])).toEqual([["Otra 2026", false]]);
  });

  it("sin fecha válida no devuelve nada", () => {
    expect(findClashes(editions, "")).toEqual({ announced: [], lastYear: [] });
  });
});

describe("holidaysNear", () => {
  const holidays = {
    years: { 2027: { status: "forecast" } },
    items: [
      { date: "2027-10-12", name: "Fiesta Nacional", regions: null },
      { date: "2027-10-09", name: "Día de la Comunitat", regions: ["comunitat-valenciana"] },
      { date: "2027-10-25", name: "Lejos", regions: null },
    ],
  };

  it("nacionales siempre; autonómicos de la zona pedida", () => {
    expect(holidaysNear(holidays, "2027-10-14", { regions: ["madrid"] }).items.map((h) => h.name)).toEqual(["Fiesta Nacional"]);
    expect(holidaysNear(holidays, "2027-10-14").items.map((h) => h.name)).toEqual(["Día de la Comunitat", "Fiesta Nacional"]);
  });

  it("dice el estado de cada año que toca la ventana, y «missing» si no hay datos", () => {
    expect(holidaysNear(holidays, "2027-12-29").years).toEqual([{ year: 2027, status: "forecast" }, { year: 2028, status: "missing" }]);
  });
});

it("nextMidMonth: el 15 de la próxima vez que llegue ese mes", () => {
  expect(nextMidMonth(10, "2026-12-29")).toBe("2027-10-15");
  expect(nextMidMonth(12, "2026-12-10")).toBe("2026-12-15");
});

describe("clashesByProvince", () => {
  it("reparte lo anunciado y lo de hace un año por provincia, y cuenta aparte lo que no tiene", () => {
    const { byProvince, unplaced } = clashesByProvince({
      announced: [{ name: "A", provinceIds: ["malaga"] }, { name: "B", provinceIds: ["malaga", "sevilla"] }, { name: "C", provinceIds: [] }],
      lastYear: [{ name: "D", provinceIds: ["sevilla"] }],
    });
    expect(byProvince.get("malaga").announced.map((e) => e.name)).toEqual(["A", "B"]);
    expect(byProvince.get("sevilla")).toMatchObject({ announced: [{ name: "B" }], lastYear: [{ name: "D" }] });
    expect(unplaced).toBe(1);
  });
});
