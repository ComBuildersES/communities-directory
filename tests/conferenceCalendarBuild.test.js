import { describe, expect, it } from "vitest";
import {
  buildConferenceCalendarJson,
  collectConferenceEditions,
  conferenceCoverage,
  holidayYearStatus,
  holidayYears,
  normalizeHolidays,
} from "../scripts/lib/conference-calendar.js";

const conf = { id: 1, communityType: "conference", status: "active", urls: [{ url: "https://a.org/feed.json", kind: "ote" }] };
const meetup = { id: 2, communityType: "tech-meetup", status: "active" };
const event = (overrides = {}) => ({ id: "e1", name: "Conf 2027", startDate: "2027-10-14", endDate: "2027-10-15", ...overrides });

describe("collectConferenceEditions", () => {
  const today = "2026-12-29";

  it("sólo conferencias y hackathones, desde hace un año, sin canceladas", () => {
    const editions = collectConferenceEditions([
      { community: conf, provinceIds: ["malaga"], feed: { events: [
        event(),
        event({ id: "old", name: "Conf 2024", startDate: "2024-10-10", endDate: null }),
        event({ id: "past", name: "Conf 2026", startDate: "2026-10-10", endDate: "2026-10-11", cfp: { closesAt: "2026-07-01" } }),
        event({ id: "x", name: "Cancelada", status: "cancelled" }),
      ] } },
      { community: meetup, feed: { events: [event({ id: "m", name: "Quedada" })] } },
    ], { today });
    expect(editions.map((e) => [e.name, e.past])).toEqual([["Conf 2026", true], ["Conf 2027", false]]);
    expect(editions[0]).toMatchObject({ provinceIds: ["malaga"], communityIds: [1], cfp: { opens: null, closes: "2026-07-01" } });
  });

  it("el mismo evento en dos feeds es una edición con las dos comunidades", () => {
    const other = { ...conf, id: 3 };
    const editions = collectConferenceEditions([
      { community: conf, feed: { events: [event()] } },
      { community: other, feed: { events: [event()] } },
    ], { today });
    expect(editions).toHaveLength(1);
    expect(editions[0].communityIds).toEqual([1, 3]);
  });
  it("mismo día y misma comunidad en dos feeds, con nombres distintos, es una edición", () => {
    const editions = collectConferenceEditions([
      { community: conf, feed: { events: [event({ id: "a", name: "TRG26" })] } },
      { community: conf, feed: { events: [event({ id: "b", name: "TRGCON 2027" })] } },
    ], { today: "2026-12-29" });
    expect(editions).toHaveLength(1);
  });
});

describe("festivos", () => {
  it("nacional = regions null; autonómico con ids del directorio; descarta lo que no es festivo", () => {
    expect(normalizeHolidays([
      { date: "2027-01-01", localName: "Año Nuevo", global: true, counties: null, types: ["Public"] },
      { date: "2027-03-01", localName: "Día de Andalucía", global: false, counties: ["ES-AN"], types: ["Public"] },
      { date: "2027-02-14", localName: "San Valentín", global: true, types: ["Observance"] },
    ])).toEqual([
      { date: "2027-01-01", name: "Año Nuevo", regions: null },
      { date: "2027-03-01", name: "Día de Andalucía", regions: ["andalucia"] },
    ]);
  });

  it("los del año siguiente son previsión hasta noviembre", () => {
    expect(holidayYearStatus(2026, "2026-06-01")).toBe("published");
    expect(holidayYearStatus(2027, "2026-06-01")).toBe("forecast");
    expect(holidayYearStatus(2027, "2026-11-02")).toBe("published");
    expect(holidayYearStatus(2028, "2026-11-02")).toBe("forecast");
  });

  it("cubre de hace un año al último año con ediciones, y avisa del que falta", () => {
    expect(holidayYears([{ end: "2028-03-01" }], { today: "2026-12-29" })).toEqual([2025, 2026, 2027, 2028]);
    const json = buildConferenceCalendarJson({
      holidaysByYear: { 2026: [{ date: "2026-01-01", localName: "Año Nuevo", global: true }], 2027: null, 2028: [] },
      today: "2026-12-29",
    });
    expect(json.holidays.years).toEqual({ 2026: { status: "published" }, 2027: { status: "missing" }, 2028: { status: "missing" } });
  });
});

describe("conferenceCoverage", () => {
  it("cuenta conferencias activas, con feed y leídas", () => {
    const noFeed = { id: 4, communityType: "hackathon", status: "active" };
    expect(conferenceCoverage([conf, meetup, noFeed], [{ community: conf }])).toEqual({ conferences: 2, withFeed: 1, loaded: 1 });
  });
});
