import { describe, expect, it } from "vitest";

import {
  buildEventGuid,
  classifyCommitChanges,
  classifyStatusChange,
  collectCommunityEvents,
  sortEventsNewestFirst,
} from "../scripts/lib/community-events.js";
import { buildCommunitiesOpml, resolveFollowOptions } from "../src/lib/feedSubscriptions.js";
import {
  EVENTS_JSON_PATH,
  buildAtomFeed,
  buildFeeds,
  communityRegionIds,
  escapeXml,
  parseFirstParentLog,
} from "../scripts/generate-feeds.js";
import es from "../src/i18n/locales/es.json";
import { PROVINCE_IDS } from "../src/lib/provinceNormalization.js";
import { PROVINCE_LABEL_IDS, SPAIN_REGIONS, feedPath, regionFeedUrl, regionIdForProvince, regionIdsForProvinces } from "../src/lib/spainRegions.js";

const P = (slug) => `data/communities/${slug}.json`;
const D = (slug) => `data/deleted-communities/${slug}.json`;

function community(overrides = {}) {
  return {
    id: 1,
    name: "Python Sevilla",
    status: "active",
    communityType: "tech-meetup",
    eventFormat: "in-person",
    locations: [{ name: "Sevilla", latLon: { lat: 37.39, lon: -5.98 } }],
    tags: [],
    ...overrides,
  };
}

describe("spainRegions", () => {
  it("cada provincia pertenece a exactamente una comunidad autónoma", () => {
    const assigned = SPAIN_REGIONS.flatMap((region) => region.provinces);
    expect(new Set(assigned).size).toBe(assigned.length);
    expect([...assigned].sort()).toEqual([...PROVINCE_IDS].sort());
  });

  it("hay etiqueta para cada provincia", () => {
    expect([...PROVINCE_LABEL_IDS].sort()).toEqual([...PROVINCE_IDS].sort());
  });

  it("una sola definición de cada ruta de feed", () => {
    expect(feedPath("es")).toBe("feeds/es/all.xml");
    expect(feedPath("es", { region: "galicia" })).toBe("feeds/es/region/galicia.xml");
    expect(feedPath("en", { province: "soria" })).toBe("feeds/en/province/soria.xml");
    expect(feedPath("es", { type: "conference" })).toBe("feeds/es/type/conference.xml");
    expect(feedPath("es", { community: 42 })).toBe("feeds/es/community/42.xml");
  });

  it("agrupa sin repetir y en orden", () => {
    expect(regionIdForProvince("sevilla")).toBe("andalucia");
    expect(regionIdsForProvinces(["sevilla", "malaga", "madrid"])).toEqual(["andalucia", "madrid"]);
  });

  it("la URL del feed coincide con la que escribe el generador", () => {
    expect(regionFeedUrl("es", "andalucia")).toBe("https://directory.communitybuilders.dev/feeds/es/region/andalucia.xml");
    expect(regionFeedUrl("en")).toBe("https://directory.communitybuilders.dev/feeds/en/all.xml");
    expect(regionFeedUrl("es", "atlantida")).toBe("https://directory.communitybuilders.dev/feeds/es/all.xml");
  });

  it("deduce la zona de todas las sedes", () => {
    const multi = community({ locations: [{ name: "Barcelona" }, { name: "Bilbao" }] });
    expect(communityRegionIds(multi)).toEqual(["catalunya", "pais-vasco"]);
    expect(communityRegionIds(community({ locations: [] }))).toEqual([]);
  });
});

describe("classifyStatusChange", () => {
  it("anuncia parar, fusionarse y volver", () => {
    expect(classifyStatusChange({ status: "active" }, { status: "inactive" })).toBe("inactive");
    expect(classifyStatusChange({ status: "active" }, { status: "merged" })).toBe("merged");
    expect(classifyStatusChange({ status: "inactive" }, { status: "active" })).toBe("reactivated");
    expect(classifyStatusChange({ status: "unknown" }, { status: "active" })).toBe("reactivated");
  });

  it("no anuncia el paso a unknown: no afirma nada", () => {
    expect(classifyStatusChange({ status: "active" }, { status: "unknown" })).toBeNull();
    expect(classifyStatusChange({ status: "active" }, { status: "active" })).toBeNull();
  });
});

describe("classifyCommitChanges", () => {
  it("un alta nueva con id null es un alta", () => {
    const record = community({ id: null });
    const { events } = classifyCommitChanges({
      changes: [{ status: "A", path: P("python-sevilla") }],
      after: new Map([[P("python-sevilla"), record]]),
    });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: "added", slug: "python-sevilla", id: null });
  });

  it("la migración a un fichero por comunidad no es un alta (el id ya existía)", () => {
    const { events } = classifyCommitChanges({
      changes: [{ status: "A", path: P("python-sevilla") }],
      after: new Map([[P("python-sevilla"), community({ id: 7 })]]),
      parentHasId: (id) => id === 7,
    });
    expect(events).toEqual([]);
  });

  it("no anuncia el alta de una comunidad ya inactiva", () => {
    const { events } = classifyCommitChanges({
      changes: [{ status: "A", path: P("vieja") }],
      after: new Map([[P("vieja"), community({ id: null, name: "Vieja", status: "inactive" })]]),
    });
    expect(events).toEqual([]);
  });

  it("un renombrado no es alta ni baja", () => {
    const { events } = classifyCommitChanges({
      changes: [
        { status: "D", path: P("old-name") },
        { status: "A", path: P("new-name") },
      ],
      before: new Map([[P("old-name"), community({ id: 3, name: "Old name" })]]),
      after: new Map([[P("new-name"), community({ id: 3, name: "New name" })]]),
    });
    expect(events).toEqual([]);
  });

  it("un renombrado que además la para cuenta como inactiva", () => {
    const { events } = classifyCommitChanges({
      changes: [
        { status: "D", path: P("old-name") },
        { status: "A", path: P("new-name") },
      ],
      before: new Map([[P("old-name"), community({ id: 3, name: "Old name" })]]),
      after: new Map([[P("new-name"), community({ id: 3, name: "New name", status: "inactive" })]]),
    });
    expect(events.map((event) => event.type)).toEqual(["inactive"]);
  });

  it("una baja solo es baja si queda registrada en deleted-communities", () => {
    const before = new Map([[P("des"), community({ id: 134, name: "DES" })]]);
    const withTombstone = classifyCommitChanges({
      changes: [
        { status: "D", path: P("des") },
        { status: "A", path: D("des") },
      ],
      before,
      after: new Map([[D("des"), { id: 134, name: "DES", removalReason: "No es tech" }]]),
    });
    expect(withTombstone.events).toHaveLength(1);
    expect(withTombstone.events[0]).toMatchObject({ type: "deleted", tombstone: { removalReason: "No es tech" } });

    const withoutTombstone = classifyCommitChanges({ changes: [{ status: "D", path: P("des") }], before });
    expect(withoutTombstone.events).toEqual([]);
  });

  it("una edición sin cambio de estado no es novedad", () => {
    const { events } = classifyCommitChanges({
      changes: [{ status: "M", path: P("python-sevilla") }],
      before: new Map([[P("python-sevilla"), community({ tags: [] })]]),
      after: new Map([[P("python-sevilla"), community({ tags: ["python"], lastReviewed: "29/12/2026" })]]),
    });
    expect(events).toEqual([]);
  });

  it("no publica fichas ocultas", () => {
    const { events } = classifyCommitChanges({
      changes: [{ status: "A", path: P("oculta") }],
      after: new Map([[P("oculta"), community({ id: null, hidden: true })]]),
    });
    expect(events).toEqual([]);
  });
});

describe("collectCommunityEvents", () => {
  it("resuelve el id del alta con la asignación posterior en master", () => {
    const path = P("python-sevilla");
    const events = collectCommunityEvents([
      {
        hash: "aaaaaaaaaaaaaaaa",
        date: "2026-12-01T10:00:00.000Z",
        changes: [{ status: "A", path }],
        before: new Map(),
        after: new Map([[path, community({ id: null })]]),
      },
      {
        hash: "bbbbbbbbbbbbbbbb",
        date: "2026-12-01T10:05:00.000Z",
        changes: [{ status: "M", path }],
        before: new Map([[path, community({ id: null })]]),
        after: new Map([[path, community({ id: 700 })]]),
      },
    ]);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: "added", id: 700, date: "2026-12-01T10:00:00.000Z" });
    expect(events[0].guid).toBe(buildEventGuid("added", "python-sevilla", "aaaaaaaaaaaaaaaa"));
  });

  it("ordena del más reciente al más antiguo", () => {
    const sorted = sortEventsNewestFirst([
      { guid: "a", date: "2026-11-01T00:00:00.000Z" },
      { guid: "b", date: "2026-12-01T00:00:00.000Z" },
    ]);
    expect(sorted.map((event) => event.guid)).toEqual(["b", "a"]);
  });
});

describe("parseFirstParentLog", () => {
  it("lee commits con cambios y normaliza la fecha a UTC", () => {
    const output = [
      "\x1ebbbb\taaaa\t2026-12-21T13:13:22+01:00\n\nA\tdata/communities/kernel-panic.json\nM\tdata/communities/x.json\n",
      "\x1eaaaa\t\t2026-01-01T00:00:00+00:00\n\nA\tdata/communities/root.json\n",
    ].join("");
    const commits = parseFirstParentLog(output);
    // El commit raíz no tiene padre con el que comparar: fuera.
    expect(commits).toHaveLength(1);
    expect(commits[0]).toMatchObject({ hash: "bbbb", parent: "aaaa", date: "2026-12-21T12:13:22.000Z" });
    expect(commits[0].changes.map((change) => change.status)).toEqual(["A", "M"]);
  });
});

describe("buildFeeds", () => {
  const sevilla = community({ id: 700, name: "Python Sevilla", tags: ["python"], shortDescription: "Quedadas de Python" });
  const target = community({ id: 2, name: "MurciaTech", locations: [{ name: "Murcia" }] });
  const events = [
    {
      type: "added",
      slug: "python-sevilla",
      id: 700,
      record: sevilla,
      date: "2026-12-01T10:00:00.000Z",
      guid: buildEventGuid("added", "python-sevilla", "aaaa"),
    },
    {
      type: "merged",
      slug: "gamedev-murcia",
      id: 9,
      record: community({ id: 9, name: "GameDev Murcia", status: "merged", mergedIntoId: 2, locations: [{ name: "Murcia" }] }),
      date: "2026-11-01T10:00:00.000Z",
      guid: buildEventGuid("merged", "gamedev-murcia", "bbbb"),
    },
  ];
  const outputs = buildFeeds(events, {
    communities: [sevilla, target],
    localeMessages: { es },
    tagLabelsByLocale: { es: new Map([["python", "Python"]]) },
  });

  it("publica el feed general y uno por comunidad autónoma en cada locale", () => {
    expect(Object.keys(outputs)).toContain("feeds/es/all.xml");
    expect(Object.keys(outputs)).toContain("feeds/en/all.xml");
    expect(Object.keys(outputs)).toContain("feeds/es/region/andalucia.xml");
    expect(Object.keys(outputs).filter((key) => key.startsWith("feeds/es/region/"))).toHaveLength(SPAIN_REGIONS.length);
  });

  it("cada hecho va al feed de la zona de sus sedes y no a otras", () => {
    expect(outputs["feeds/es/region/andalucia.xml"]).toContain("Nueva en el directorio: Python Sevilla");
    expect(outputs["feeds/es/region/andalucia.xml"]).not.toContain("GameDev Murcia");
    expect(outputs["feeds/es/region/murcia.xml"]).toContain("GameDev Murcia continúa en MurciaTech");
  });

  it("enlaza la ficha por slug y describe la comunidad", () => {
    const all = outputs["feeds/es/all.xml"];
    expect(all).toContain('href="https://directory.communitybuilders.dev/es/?community=python-sevilla"');
    expect(all).toContain("Tech Meetup · Presencial · Sevilla");
    expect(all).toContain("Temáticas: Python");
  });

  it("la fecha del feed es la del último hecho, no la del build", () => {
    expect(outputs["feeds/es/all.xml"]).toMatch(/<feed[^>]*>\s*<id>[^<]+<\/id>[\s\S]*?<updated>2026-12-01T10:00:00.000Z<\/updated>/);
  });

  it("el feed vacío es estable entre builds", () => {
    const empty = buildAtomFeed({ locale: "es", title: "t", subtitle: "s", selfPath: "feeds/es/all.xml", alternateUrl: "x", entries: [] });
    expect(empty).toContain("<updated>2026-11-05T00:00:00.000Z</updated>");
    expect(empty).not.toContain("<entry>");
  });
});

describe("buildFeeds: provincias, tipos, comunidades y JSON", () => {
  const sevilla = community({ id: 700, name: "Python Sevilla" });
  const gone = { id: 134, name: "DES", communityType: "conference", locations: [{ name: "Madrid" }] };
  const events = [
    { type: "added", slug: "python-sevilla", id: 700, record: sevilla, date: "2026-12-01T10:00:00.000Z", guid: "g1" },
    { type: "deleted", slug: "des", id: 134, record: gone, tombstone: { removalReason: "No es tech" }, date: "2026-11-11T10:00:00.000Z", guid: "g2" },
  ];
  const outputs = buildFeeds(events, { communities: [sevilla, community({ id: 5, name: "Sin novedades" })], localeMessages: { es } });

  it("publica un feed por provincia aunque esté vacío", () => {
    expect(outputs["feeds/es/province/soria.xml"]).toBeDefined();
    expect(outputs["feeds/es/province/soria.xml"]).not.toContain("<entry>");
    expect(outputs["feeds/es/province/sevilla.xml"]).toContain("Python Sevilla");
    expect(outputs["feeds/es/province/malaga.xml"]).not.toContain("Python Sevilla");
  });

  it("publica un feed por tipo", () => {
    expect(outputs["feeds/es/type/tech-meetup.xml"]).toContain("Python Sevilla");
    expect(outputs["feeds/es/type/conference.xml"]).toContain("DES sale del directorio");
    expect(outputs["feeds/es/type/conference.xml"]).not.toContain("Python Sevilla");
  });

  it("publica un feed por comunidad, también sin novedades y también para las que salieron", () => {
    expect(outputs["feeds/es/community/700.xml"]).toContain("Nueva en el directorio: Python Sevilla");
    expect(outputs["feeds/es/community/5.xml"]).not.toContain("<entry>");
    expect(outputs["feeds/es/community/134.xml"]).toContain("DES sale del directorio");
  });

  it("publica los hechos en JSON con lo necesario para filtrar", () => {
    const json = JSON.parse(outputs[EVENTS_JSON_PATH]);
    expect(json.updated).toBe("2026-12-01T10:00:00.000Z");
    expect(json.events.map((event) => event.type)).toEqual(["added", "deleted"]);
    expect(json.events[0].community).toMatchObject({ id: 700, slug: "python-sevilla", provinceIds: ["sevilla"], regionIds: ["andalucia"], communityType: "tech-meetup" });
    expect(json.events[1]).toMatchObject({ removalReason: "No es tech", community: { url: null } });
  });
});

describe("buildCommunitiesOpml", () => {
  const withOte = community({ id: 7, name: "DevBcn", urls: [{ url: "https://devbcn.com/feed.json", kind: "ote" }] });
  const plain = community({ id: 8, name: "QA&TEST" });
  const opml = buildCommunitiesOpml([withOte, plain, community({ id: null, name: "Sin id" })], {
    locale: "es",
    title: "Mis comunidades",
    slugify: (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
  });

  it("suscribe al feed de cada comunidad en el directorio", () => {
    expect(opml).toContain('xmlUrl="https://directory.communitybuilders.dev/feeds/es/community/7.xml"');
    expect(opml).toContain('xmlUrl="https://directory.communitybuilders.dev/feeds/es/community/8.xml"');
    expect(opml).not.toContain("Sin id");
  });

  it("añade su agenda OTE como RSS del conversor, en el idioma de lectura", () => {
    expect(opml).toContain("convert.opentechevents.org/rss?feed=https%3A%2F%2Fdevbcn.com%2Ffeed.json&amp;lang=es");
    expect((opml.match(/convert\.opentechevents\.org/g) ?? []).length).toBe(1);
  });

  it("escapa los nombres", () => {
    expect(opml).toContain('text="QA&amp;TEST"');
  });

  it("con varios feeds OTE los incluye todos, distinguidos por dominio", () => {
    const devbcn = community({
      id: 135,
      name: "DevBcn",
      urls: [
        { url: "https://eventos.wiki/organizations/devbcn/events.json", kind: "ote" },
        { url: "https://www.devbcn.com/2027/feed.json", kind: "ote" },
      ],
    });
    const result = buildCommunitiesOpml([devbcn], { locale: "en", labels: { agenda: (name) => `${name} events` } });
    expect(result).toContain('text="DevBcn events (eventos.wiki)"');
    expect(result).toContain('text="DevBcn events (devbcn.com)"');
    expect(result).toContain("&amp;lang=en");
  });
});

describe("escapeXml", () => {
  it("escapa lo que rompería el XML", () => {
    expect(escapeXml(`QA&TEST <"x">`)).toBe("QA&amp;TEST &lt;&quot;x&quot;&gt;");
  });
});

describe("resolveFollowOptions (botón Seguir de la ficha)", () => {
  it("ofrece su feed del directorio y cada agenda OTE, con el dominio sólo si hay varias", () => {
    const options = resolveFollowOptions(community({
      id: 7,
      name: "DevBcn",
      urls: [
        { url: "https://eventos.wiki/organizations/devbcn/events.json", kind: "ote" },
        { url: "https://confs.example.org/devbcn/feed.json", kind: "ote" },
      ],
    }), { locale: "en" });
    expect(options.map(({ kind, host }) => [kind, host])).toEqual([
      ["directory", undefined],
      ["agenda", "eventos.wiki"],
      ["agenda", "confs.example.org"],
    ]);
    expect(options[0].url).toBe("https://directory.communitybuilders.dev/feeds/en/community/7.xml");
    expect(options[1].url).toMatch(/^https:\/\/convert\.opentechevents\.org\/rss\?feed=.*&lang=en$/);
  });

  it("una sola agenda va sin dominio, y una alta sin id sólo ofrece la agenda", () => {
    const options = resolveFollowOptions(community({ id: null, name: "Nueva", urls: [{ url: "https://x.dev/feed.json", kind: "ote" }] }));
    expect(options).toHaveLength(1);
    expect(options[0]).toMatchObject({ kind: "agenda", host: null });
  });

  it("sin id ni feed no hay nada que seguir", () => {
    expect(resolveFollowOptions(community({ id: null, name: "Nada" }))).toEqual([]);
  });
});
