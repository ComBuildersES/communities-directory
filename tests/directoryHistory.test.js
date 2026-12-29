import { describe, expect, it } from "vitest";
import {
  buildAgendaByMonth,
  buildDirectoryHistory,
  DIRECTORY_HISTORY_START,
  resolveHistorySince,
} from "../src/lib/directoryHistory.js";

const fact = (type, date, id) => ({ type, date, community: { id } });

describe("resolveHistorySince", () => {
  it("es el corte mientras la ventana del build no lo pase", () => {
    expect(resolveHistorySince(new Date("2026-12-29T10:00:00Z"))).toBe(DIRECTORY_HISTORY_START);
  });
  it("después, el día 1 del mes de inicio de la ventana", () => {
    expect(resolveHistorySince(new Date("2028-08-15T10:00:00Z"))).toBe("2027-02-01");
  });
});

describe("buildDirectoryHistory", () => {
  const events = [
    fact("added", "2026-11-05T22:00:00Z", 1),
    fact("added", "2026-11-06T10:00:00Z", 2),
    fact("inactive", "2026-11-20T10:00:00Z", 3),
    fact("merged", "2026-11-20T11:00:00Z", 4),
    fact("deleted", "2026-12-01T10:00:00Z", 5),
    fact("reactivated", "2026-12-02T10:00:00Z", 6),
    fact("added", "2026-10-01T10:00:00Z", 7), // antes del corte
  ];
  const now = new Date("2026-12-29T12:00:00Z");

  it("semanas desde el corte, con las vacías, y totales", () => {
    const history = buildDirectoryHistory(events, { now });
    expect(history.granularity).toBe("week");
    expect(history.periods[0].start).toBe("2026-11-02");
    expect(history.periods.at(-1).start).toBe("2026-12-28");
    expect(history.periods).toHaveLength(9);
    expect(history.periods.some((period) => period.in === 0 && period.out === 0)).toBe(true);
    expect(history.totals).toMatchObject({ added: 2, inactive: 1, merged: 1, deleted: 1, reactivated: 1, in: 3, out: 3, net: 0 });
    expect(history.addedIds).toEqual([1, 2]);
  });

  it("con filtros cuenta por id y deja fuera las bajas, diciéndolo", () => {
    const history = buildDirectoryHistory(events, { now, ids: new Set([1, 3]) });
    expect(history.totals).toMatchObject({ added: 1, inactive: 1, in: 1, out: 1 });
    expect(history.deletedExcluded).toBe(1);
  });

  it("pasa a meses con más de medio año", () => {
    const history = buildDirectoryHistory(events, { now: new Date("2027-09-01T00:00:00Z") });
    expect(history.granularity).toBe("month");
    expect(history.periods[0].start).toBe("2026-11-01");
    expect(history.periods[0].in).toBe(2);
  });
});

describe("buildAgendaByMonth", () => {
  const event = (startDate, ids, extra = {}) => ({ name: "Evento", startDate, endDate: null, status: "scheduled", source: { communities: ids.map((id) => ({ id })) }, ...extra });
  const agenda = { events: [
    event("2026-12-10", [1]), // ya pasado
    event("2026-12-30T19:00", [1]),
    event("2027-01-15", [2], { attendanceMode: "online" }),
    event("2027-01-20", [1, 2]),
    event("2027-03-01", [3], { status: "cancelled" }),
    event("2028-02-01", [1]), // fuera de la ventana
  ] };

  it("lo anunciado por mes, con los meses vacíos y sin lo pasado ni cancelado", () => {
    const result = buildAgendaByMonth(agenda, { today: "2026-12-29" });
    expect(result.rows).toHaveLength(12);
    expect(result.rows[0]).toMatchObject({ month: "2026-12", count: 1 });
    expect(result.rows[1]).toMatchObject({ month: "2027-01", count: 2, online: 1 });
    expect(result.rows[2].count).toBe(0);
    expect(result.total).toBe(3);
  });

  it("cuenta si alguna comunidad de la fuente cumple los filtros", () => {
    const result = buildAgendaByMonth(agenda, { today: "2026-12-29", ids: new Set([2]), referenceIds: null });
    expect(result.rows[1]).toMatchObject({ count: 2, referenceCount: 2 });
    expect(result.total).toBe(2);
    expect(result.referenceTotal).toBe(3);
  });
});
