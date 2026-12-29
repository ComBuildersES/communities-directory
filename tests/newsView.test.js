import { describe, expect, it } from "vitest";

import {
  collapseRecurringEvents,
  filterAgendaByRegion,
  groupAgendaByMonth,
  formatRelativeTime,
  groupAgendaSources,
  isChangeLinkable,
  parseDirectoryView,
  resolveAgendaPublishers,
  selectRecentChanges,
  selectUpcomingAgenda,
  summarizeActivity,
} from "../src/lib/newsView.js";
import { AGENDA_JSON_PATH, buildAgendaJson, buildFeeds } from "../scripts/generate-feeds.js";
import { formatEventWhere, isUpcomingEvent } from "../src/components/CommunityModal/oteEvents.js";
import * as oteAgenda from "../scripts/lib/ote-agenda.js";
import es from "../src/i18n/locales/es.json";
import en from "../src/i18n/locales/en.json";

const NOW = new Date("2026-12-29T12:00:00Z");

function agendaEvent(overrides = {}) {
  return {
    id: "ev-1",
    name: "PyConES 2027",
    startDate: "2027-01-02T10:00",
    endDate: null,
    status: "scheduled",
    regionIds: ["andalucia"],
    source: { feedUrl: "https://eventos.wiki/organizations/python-espana/events.json", domain: "eventos.wiki", communities: [{ id: 1, slug: "python-espana", name: "Python España" }] },
    cfp: null,
    ...overrides,
  };
}

describe("parseDirectoryView", () => {
  it("la vista de Novedades es enlazable como el mapa", () => {
    expect(parseDirectoryView("?view=news")).toBe("news");
    expect(parseDirectoryView("?view=map")).toBe("map");
    expect(parseDirectoryView("?view=otra")).toBe("list");
    expect(parseDirectoryView("")).toBe("list");
  });
});

describe("selectUpcomingAgenda", () => {
  it("quita lo que terminó desde el build: agenda.json es una foto de hasta un día atrás", () => {
    const agenda = { events: [
      agendaEvent({ id: "ayer", startDate: "2026-12-28T18:00" }),
      agendaEvent({ id: "en-curso", startDate: "2026-12-28", endDate: "2026-12-30" }),
      agendaEvent({ id: "hoy", startDate: "2026-12-29T19:00" }),
      agendaEvent({ id: "cancelado", status: "cancelled" }),
    ] };
    expect(selectUpcomingAgenda(agenda, { now: NOW }).map((event) => event.id)).toEqual(["en-curso", "hoy"]);
  });

  it("oculta un CFP cuyo plazo venció después del build", () => {
    const agenda = { events: [
      agendaEvent({ id: "vencido", cfp: { url: "https://x", state: "open", at: "2026-12-28T23:59:00Z" } }),
      agendaEvent({ id: "vigente", cfp: { url: "https://y", state: "open", at: "2027-01-10T23:59:00Z" } }),
    ] };
    const [expired, open] = selectUpcomingAgenda(agenda, { now: NOW });
    expect(expired.cfp).toBeNull();
    expect(open.cfp.url).toBe("https://y");
  });

  it("sin agenda (build sin red, 404) no hay nada que pintar", () => {
    expect(selectUpcomingAgenda(null)).toEqual([]);
  });
});

describe("summarizeActivity", () => {
  const directory = {
    updated: "2026-12-21T12:00:00Z",
    events: [
      { type: "added", date: "2026-12-27T10:00:00Z" },
      { type: "added", date: "2026-12-28T10:00:00Z" },
      { type: "inactive", date: "2026-12-28T10:00:00Z" },
      { type: "added", date: "2026-12-10T10:00:00Z" },
    ],
  };
  const agenda = {
    generatedAt: "2026-12-29T04:30:00Z",
    events: [
      agendaEvent({ id: "a", startDate: "2027-01-02T10:00" }),
      agendaEvent({ id: "b", startDate: "2027-01-05" }),
      agendaEvent({ id: "c", startDate: "2027-02-01" }),
    ],
  };

  it("cuenta las altas de la semana y los eventos que empiezan en los próximos 7 días", () => {
    const activity = summarizeActivity({ directory, agenda, now: NOW });
    expect(activity.newCommunities).toBe(2);
    expect(activity.eventsThisWeek).toBe(2);
  });

  it("'actualizado' es lo más reciente entre el directorio y la lectura diaria de agendas", () => {
    expect(summarizeActivity({ directory, agenda, now: NOW }).updatedAt.toISOString()).toBe("2026-12-29T04:30:00.000Z");
    expect(summarizeActivity({ directory, agenda: null, now: NOW }).updatedAt.toISOString()).toBe("2026-12-21T12:00:00.000Z");
    expect(summarizeActivity({ now: NOW }).updatedAt).toBeNull();
  });
});

describe("formatRelativeTime", () => {
  it("en el idioma de lectura", () => {
    expect(formatRelativeTime("2026-12-29T09:00:00Z", { now: NOW, locale: "es" })).toMatch(/hace 3 h/);
    expect(formatRelativeTime("2026-12-27T12:00:00Z", { now: NOW, locale: "en" })).toMatch(/2 days ago/);
    expect(formatRelativeTime(null, { now: NOW })).toBeNull();
  });
});

describe("fuentes y publicadoras", () => {
  it("agrupa los eventos por feed, el que más trae primero", () => {
    const other = { feedUrl: "https://devbcn.com/feed.json", domain: "devbcn.com", communities: [{ id: 2, slug: "devbcn", name: "DevBcn" }] };
    const sources = groupAgendaSources([agendaEvent(), agendaEvent({ id: "x", source: other }), agendaEvent({ id: "y", source: other })]);
    expect(sources.map((source) => [source.domain, source.count])).toEqual([["devbcn.com", 2], ["eventos.wiki", 1]]);
  });

  it("publicadoras: con feed OTE y no fusionadas", () => {
    const communities = [
      { id: 1, name: "Zeta", status: "active", urls: [{ kind: "ote", url: "https://z.dev/feed.json" }] },
      { id: 2, name: "Alfa", status: "inactive", urls: [{ kind: "ote", url: "https://a.dev/feed.json" }] },
      { id: 3, name: "Fusionada", status: "merged", urls: [{ kind: "ote", url: "https://f.dev/feed.json" }] },
      { id: 4, name: "Sin feed", status: "active", urls: [{ url: "https://meetup.com/x" }] },
    ];
    expect(resolveAgendaPublishers(communities).map((entry) => entry.name)).toEqual(["Alfa", "Zeta"]);
  });

  it("filtra por zona", () => {
    const events = [agendaEvent(), agendaEvent({ id: "m", regionIds: ["madrid"] })];
    expect(filterAgendaByRegion(events, "madrid").map((event) => event.id)).toEqual(["m"]);
    expect(filterAgendaByRegion(events, null)).toHaveLength(2);
  });
});

describe("lo último en el directorio", () => {
  it("del más reciente al más antiguo, aunque el fichero llegue desordenado", () => {
    const changes = selectRecentChanges({ events: [{ id: "a", date: "2026-01-01" }, { id: "b", date: "2026-06-01" }] }, { limit: 1 });
    expect(changes.map((change) => change.id)).toEqual(["b"]);
  });

  it("una baja no enlaza a una ficha que ya no existe", () => {
    expect(isChangeLinkable({ type: "deleted", community: { slug: "x" } })).toBe(false);
    expect(isChangeLinkable({ type: "added", community: { slug: "x" } })).toBe(true);
  });
});

describe("agenda.json (build)", () => {
  const item = {
    event: {
      id: "https://example.org/e/1",
      name: "  Biznaga   Fest 2027 ",
      textLanguage: "es",
      translations: { en: { name: "Biznaga Fest 2027", description: "no viaja" } },
      startDate: "2027-03-10",
      attendanceMode: "in-person",
      location: { venue: "La Térmica", address: { locality: "Málaga", region: "Andalucía", country: "ES" } },
      description: "no viaja",
    },
    feedUrl: "https://www.biznagafest.dev/feed.json",
    communities: [{ id: 9, name: "GDG Málaga" }],
    startDay: "2027-03-10",
    provinceIds: ["malaga"],
    cfp: { url: "https://cfp.example.org", state: "open", at: new Date("2027-01-15T23:59:00Z") },
  };

  it("cada evento nombra su fuente: feed, dominio y comunidad", () => {
    const json = buildAgendaJson([item], { now: NOW });
    expect(json.generatedAt).toBe(NOW.toISOString());
    const [event] = json.events;
    expect(event.source).toEqual({
      feedUrl: "https://www.biznagafest.dev/feed.json",
      domain: "biznagafest.dev",
      communities: [{ id: 9, slug: "gdg-malaga", name: "GDG Málaga" }],
    });
    expect(event.name).toBe("Biznaga Fest 2027");
    expect(event.regionIds).toEqual(["andalucia"]);
    expect(event.cfp).toEqual({ url: "https://cfp.example.org", state: "open", at: "2027-01-15T23:59:00.000Z" });
  });

  it("conserva la forma OTE de la ubicación, para pintarla con las funciones de la ficha", () => {
    const [event] = buildAgendaJson([item], { now: NOW }).events;
    expect(formatEventWhere(event)).toBe("La Térmica");
    expect(event.translations).toEqual({ en: { name: "Biznaga Fest 2027" } });
    expect(event).not.toHaveProperty("description");
  });

  it("la fecha de aparición es la misma que la del Atom", () => {
    const previous = new Map([["https://example.org/e/1", "2026-12-01T00:00:00.000Z"]]);
    expect(buildAgendaJson([item], { previous, now: NOW }).events[0].published).toBe("2026-12-01T00:00:00.000Z");
  });

  it("sin feeds leídos no se publica (igual que el Atom)", () => {
    expect(buildFeeds([], { localeMessages: { es, en } })).not.toHaveProperty(AGENDA_JSON_PATH);
    expect(buildFeeds([], { localeMessages: { es, en }, agendaItems: [item], now: NOW })).toHaveProperty(AGENDA_JSON_PATH);
  });
});

describe("una sola decisión de 'por venir'", () => {
  it("el build reutiliza la de la ficha", () => {
    expect(oteAgenda.isUpcomingEvent).toBe(isUpcomingEvent);
  });
});

describe("textos de la vista", () => {
  it("existen en los dos locales con las mismas claves", () => {
    const keys = (node, prefix = "") => Object.entries(node).flatMap(([key, value]) =>
      value && typeof value === "object" ? keys(value, `${prefix}${key}.`) : [`${prefix}${key}`]);
    expect(keys(en.news).sort()).toEqual(keys(es.news).sort());
  });
});

describe("collapseRecurringEvents", () => {
  const cb = { feedUrl: "https://communitybuilders.dev/events/feed.json", communities: [] };
  it("junta mismo nombre exacto y misma fuente, con todas las fechas en orden", () => {
    const rows = collapseRecurringEvents([
      agendaEvent({ id: "1", name: "Encuentro mensual", startDate: "2027-01-26", source: cb }),
      agendaEvent({ id: "2", name: "BilboStack 2027", startDate: "2027-01-28" }),
      agendaEvent({ id: "3", name: "Encuentro  mensual ", startDate: "2027-02-23", source: cb, cfp: { url: "https://c" } }),
    ]);
    expect(rows.map((row) => row.id)).toEqual(["1", "2"]);
    expect(rows[0].occurrences.map((event) => event.id)).toEqual(["1", "3"]);
    expect(rows[0].cfp).toEqual({ url: "https://c" });
  });

  it("no junta nombres parecidos ni el mismo nombre de otra fuente", () => {
    const rows = collapseRecurringEvents([
      agendaEvent({ id: "1", name: "BilboStack 2027" }),
      agendaEvent({ id: "2", name: "BilboStack 2027 — La Previa" }),
      agendaEvent({ id: "3", name: "BilboStack 2027", source: cb }),
    ]);
    expect(rows).toHaveLength(3);
  });
});

describe("groupAgendaByMonth", () => {
  it("agrupa por el mes de la primera fecha, en orden", () => {
    const months = groupAgendaByMonth([
      agendaEvent({ id: "a", startDate: "2027-01-02" }),
      agendaEvent({ id: "b", startDate: "2027-01-30" }),
      agendaEvent({ id: "c", startDate: "2027-02-01" }),
    ]);
    expect(months.map((month) => [month.key, month.events.length])).toEqual([["2027-01", 2], ["2027-02", 1]]);
  });
});
