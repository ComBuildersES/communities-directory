import { describe, expect, it } from "vitest";

import {
  collectAgendaEvents,
  eventProvinceIds,
  formatEventWhen,
  isSameEventByName,
  isUpcomingEvent,
  parsePublishedDates,
  resolveAgendaDates,
} from "../scripts/lib/ote-agenda.js";
import { buildFeeds, readOteSources, todayInDirectoryZone } from "../scripts/generate-feeds.js";
import es from "../src/i18n/locales/es.json";
import { FEED_SCOPES, PROVINCE_LABEL_IDS, SPAIN_REGIONS, feedPath, feedSectionScope, fitScopeToSection } from "../src/lib/spainRegions.js";
import { COMMUNITY_TYPE_OPTIONS } from "../src/lib/communitySubmission.js";

const TODAY = "2026-12-29";
const NOW = new Date("2026-12-29T10:00:00Z");

const community = (overrides = {}) => ({ id: 1, name: "Codemotion Madrid", status: "active", locations: [{ name: "Madrid" }], ...overrides });

describe("isUpcomingEvent", () => {
  it("sigue en la agenda hasta el último día del evento", () => {
    expect(isUpcomingEvent({ name: "X", startDate: "2026-12-28", endDate: "2026-12-30" }, TODAY)).toBe(true);
    expect(isUpcomingEvent({ name: "X", startDate: "2026-12-28" }, TODAY)).toBe(false);
    expect(isUpcomingEvent({ name: "X", startDate: "2026-12-29T19:00" }, TODAY)).toBe(true);
  });

  it("descarta cancelados y eventos sin nombre", () => {
    expect(isUpcomingEvent({ name: "X", startDate: "2027-01-10", status: "cancelled" }, TODAY)).toBe(false);
    expect(isUpcomingEvent({ startDate: "2027-01-10" }, TODAY)).toBe(false);
  });

  it("decide 'hoy' en la zona del directorio, no en la del servidor", () => {
    expect(todayInDirectoryZone(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
  });
});

describe("eventProvinceIds", () => {
  it("usa la dirección del evento si la trae", () => {
    expect(eventProvinceIds({ location: { address: { locality: "Valencia" } } }, ["barcelona"])).toEqual(["valencia"]);
  });

  it("un evento sin dirección (online) hereda las sedes de la comunidad", () => {
    expect(eventProvinceIds({ attendanceMode: "online" }, ["sevilla"])).toEqual(["sevilla"]);
  });

  it("un evento presencial fuera de España no cae en la zona de la comunidad", () => {
    expect(eventProvinceIds({ attendanceMode: "in-person", location: { address: { locality: "Lisboa" } } }, ["madrid"])).toEqual([]);
  });
});

describe("collectAgendaEvents", () => {
  const wiki = {
    community: community({ id: 1 }),
    provinceIds: ["madrid"],
    feedUrl: "https://eventos.wiki/organizations/codemotion/events.json",
    feed: { updatedAt: "2026-12-29T09:00:00Z", events: [{ id: "https://eventos.wiki/ote/events/a", name: "Codemotion Madrid 2027", startDate: "2027-05-12T09:00", url: "https://eventos.wiki/events/2027/codemotion-madrid-2027" }] },
  };
  const confs = {
    community: community({ id: 1 }),
    provinceIds: ["madrid"],
    feedUrl: "https://confs.rauljimenez.info/conf/codemotion-madrid.json",
    feed: { events: [{ id: "https://confs.rauljimenez.info/e/codemotion-madrid-2027", name: "Codemotion Madrid 2027", startDate: "2027-05-12", cfp: { url: "https://sessionize.com/x", closesAt: "2027-02-01T23:59:00+01:00" } }] },
  };

  it("un evento que publican dos feeds sin enlazarse sale una vez, con la versión que trae CFP", () => {
    const items = collectAgendaEvents([wiki, confs], { today: TODAY, now: NOW });
    expect(items).toHaveLength(1);
    expect(items[0].cfp).toMatchObject({ url: "https://sessionize.com/x", state: "open" });
  });

  it("empareja nombres con una palabra de más el mismo día, no días distintos", () => {
    const a = { startDay: "2027-04-13", event: { name: "GenAI Summit EU 2027" } };
    expect(isSameEventByName(a, { startDay: "2027-04-13", event: { name: "GenAI Summit 2027" } })).toBe(true);
    expect(isSameEventByName(a, { startDay: "2027-04-14", event: { name: "GenAI Summit 2027" } })).toBe(false);
    expect(isSameEventByName({ startDay: "2027-01-10", event: { name: "Meetup 2027" } }, { startDay: "2027-01-10", event: { name: "Meetup Python 2027" } })).toBe(false);
  });

  it("ordena del más cercano al más lejano", () => {
    const later = { ...wiki, feed: { events: [{ id: "b", name: "Otra cosa distinta", startDate: "2027-09-01" }, { id: "c", name: "La primera de todas", startDate: "2027-01-05" }] } };
    expect(collectAgendaEvents([later], { today: TODAY }).map((item) => item.startDay)).toEqual(["2027-01-05", "2027-09-01"]);
  });
});

describe("fechas de la agenda", () => {
  it("conserva la fecha de aparición de la agenda ya publicada", () => {
    const xml = `<feed><entry>\n<id>https://e/a</id>\n<title>x</title>\n<published>2026-12-01T00:00:00.000Z</published>\n</entry><entry><id>https://e/b#cfp</id><published>2026-12-02T00:00:00.000Z</published></entry></feed>`;
    const previous = parsePublishedDates(xml);
    expect(previous.get("https://e/b#cfp")).toBe("2026-12-02T00:00:00.000Z");
    expect(resolveAgendaDates("https://e/a", { event: {} }, { previous, now: NOW })).toEqual({
      published: "2026-12-01T00:00:00.000Z",
      updated: "2026-12-01T00:00:00.000Z",
    });
  });

  it("lo que no estaba se fecha con el build; un cambio propio del evento sube `updated`", () => {
    expect(resolveAgendaDates("nuevo", { event: {} }, { now: NOW }).published).toBe(NOW.toISOString());
    const previous = new Map([["a", "2026-12-01T00:00:00.000Z"]]);
    expect(resolveAgendaDates("a", { event: { updatedAt: "2026-12-20T10:00:00Z" } }, { previous, now: NOW }).updated).toBe("2026-12-20T10:00:00.000Z");
  });

  it("formatea el día local del evento sin moverlo de zona", () => {
    expect(formatEventWhen({ startDate: "2027-05-12T09:00", endDate: "2027-05-13T18:30" }, "es")).toBe("12–13 may 2027, 09:00");
    expect(formatEventWhen({ startDate: "2027-01-27" }, "en")).toBe("Jan 27, 2027");
  });
});

describe("readOteSources", () => {
  it("un feed caído no tumba a los demás", async () => {
    const communities = [
      community({ id: 1, urls: [{ url: "https://ok.example/feed.json", kind: "ote" }] }),
      community({ id: 2, urls: [{ url: "https://down.example/feed.json", kind: "ote" }] }),
      community({ id: 3, status: "merged", urls: [{ url: "https://merged.example/feed.json", kind: "ote" }] }),
    ];
    const fetcher = async (url) => {
      if (url.includes("down")) throw new Error("timeout");
      return { events: [] };
    };
    const { sources, failures, total } = await readOteSources(communities, { fetcher });
    expect(total).toBe(2);
    expect(sources.map((source) => source.feedUrl)).toEqual(["https://ok.example/feed.json"]);
    expect(failures).toEqual([{ feedUrl: "https://down.example/feed.json", reason: "timeout" }]);
  });
});

describe("el selector de la guía sólo ofrece feeds que existen", () => {
  const outputs = buildFeeds([], { communities: [community({ id: 9 })], localeMessages: { es }, agendaItems: [] });
  const scopeValues = { region: SPAIN_REGIONS.map((region) => region.id), province: PROVINCE_LABEL_IDS, type: COMMUNITY_TYPE_OPTIONS, community: [9] };

  for (const [section, scopes] of Object.entries(FEED_SCOPES)) {
    it(`${section}: general y cada recorte`, () => {
      expect(outputs[feedPath("es", feedSectionScope(section))]).toBeDefined();
      for (const scope of scopes) {
        for (const value of scopeValues[scope]) {
          expect(outputs[feedPath("es", { ...feedSectionScope(section), [scope]: value })], `${section}/${scope}/${value}`).toBeDefined();
        }
      }
    });
  }

  it("al cambiar de sección, el recorte cae a lo más cercano que existe", () => {
    expect(fitScopeToSection("province:malaga", "cfp")).toBe("region:andalucia");
    expect(fitScopeToSection("province:malaga", "agenda")).toBe("province:malaga");
    expect(fitScopeToSection("type:conference", "agenda")).toBe("all");
    expect(fitScopeToSection("region:galicia", "news")).toBe("region:galicia");
  });

  it("sin leer los feeds OTE no publica una agenda vacía", () => {
    const offline = buildFeeds([], { communities: [], localeMessages: { es }, agendaItems: null });
    expect(offline[feedPath("es", { section: "agenda" })]).toBeUndefined();
  });
});
