import { readFileSync } from "node:fs";
import { buildTagFamilyIndex } from "../src/lib/tagFamilies.js";
import { describe, expect, it } from "vitest";
import { readCommunities } from "../scripts/lib/communities-store.js";
import { buildInverseIndex } from "../src/data/invertedindex.js";
import { searchFaceted } from "../src/data/searchFaceted.js";
import { buildDirectoryStatePath, parseDirectoryFilters } from "../src/lib/communitySubmission.js";
import { buildCoverage } from "../src/lib/dataCoverage.js";
import { buildCoverageRows } from "../src/lib/statsView.js";
import {
  DERIVED_STATS_KEYS,
  OTE_OWN_HOST,
  STATS_DIMENSIONS,
  STATS_NONE,
  buildDirectoryStats,
  countDimension,
  deriveStatsFields,
  resolveDerivedValueLabel,
  resolveOteHosting,
} from "../src/lib/directoryStats.js";

describe("deriveStatsFields", () => {
  it("saca provincia y comunidad autónoma de cada sede", () => {
    const fields = deriveStatsFields({
      locations: [{ name: "Málaga" }, { name: "Sevilla" }, { name: "Madrid" }],
    });
    expect(fields.provinces).toEqual(["malaga", "sevilla", "madrid"]);
    expect(fields.regions).toEqual(["andalucia", "madrid"]);
  });

  it("sin sede, o con una que no es un sitio, el valor es `none` y se puede filtrar", () => {
    expect(deriveStatsFields({ locations: [] }).provinces).toEqual([STATS_NONE]);
    expect(deriveStatsFields({ locations: [{ name: "Itinerante" }] }).regions).toEqual([STATS_NONE]);
    expect(deriveStatsFields({}).channels).toEqual([STATS_NONE]);
  });

  it("los canales se reconocen por kind explícito o por dominio", () => {
    const fields = deriveStatsFields({
      urls: [
        { url: "https://www.meetup.com/foo/" },
        { url: "https://t.me/foo" },
        { url: "https://example.org/feed.json", kind: "ote" },
      ],
    });
    expect(fields.channels).toEqual(["telegram"]);
    expect(fields.eventPlatforms).toEqual(["meetup", "ote"]);
    expect(fields.directContact).toBe(true);
  });

  it("las plataformas de eventos no se repiten como canal", () => {
    const fields = deriveStatsFields({ urls: [{ url: "https://www.meetup.com/foo/" }] });
    expect(fields.channels).toEqual([STATS_NONE]);
    expect(fields.eventPlatforms).toEqual(["meetup"]);
    expect(fields.directContact).toBe(false);
  });

  it("«eventos» genérico se parte en la plataforma de su red y otra página", () => {
    const fields = deriveStatsFields({
      urls: [
        { url: "https://gdg.community.dev/gdg-malaga/", kind: "eventsUrl" },
        { url: "https://sevilla.wordcamp.org/2026/", kind: "eventsUrl" },
        { url: "https://coruna.events/", kind: "eventsUrl" },
        { url: "https://luma.com/foo" },
      ],
    });
    expect(fields.eventPlatforms).toEqual(["luma", "network", "eventsUrl"]);
    expect(deriveStatsFields({ urls: [{ url: "https://notgdg.community.dev.example.org/", kind: "eventsUrl" }] }).eventPlatforms).toEqual(["eventsUrl"]);
  });

  it("dónde se apuntan deja fuera las agendas que se siguen (feed y eventos.wiki)", () => {
    const fields = deriveStatsFields({
      urls: [
        { url: "https://www.meetup.com/foo/" },
        { url: "https://confs.rauljimenez.info/foo/feed.json", kind: "ote" },
        { url: "https://eventos.wiki/foo" , kind: "eventosWiki" },
      ],
    });
    expect(fields.eventPlatforms).toEqual(["meetup", "eventosWiki", "ote"]);
    expect(fields.signupPlatforms).toEqual(["meetup"]);
    // Sólo con feed no hay dónde apuntarse: es `none`, que se puede filtrar.
    expect(deriveStatsFields({ urls: [{ url: "https://example.org/feed.json", kind: "ote" }] }).signupPlatforms).toEqual([STATS_NONE]);
    expect(deriveStatsFields({ urls: [{ url: "https://gdg.community.dev/x/", kind: "eventsUrl" }] }).signupPlatforms).toEqual(["network"]);
  });

  it("acepta el formato antiguo de `urls` (objeto por clave)", () => {
    expect(deriveStatsFields({ urls: { meetup: "https://www.meetup.com/foo/" } }).eventPlatforms).toEqual(["meetup"]);
  });

  it("las redes sociales no son contacto directo; el correo sí", () => {
    expect(deriveStatsFields({ urls: [{ url: "https://twitter.com/foo" }] }).directContact).toBe(false);
    expect(deriveStatsFields({ contactInfo: "hola@foo.org" }).directContact).toBe(true);
  });

  it("sin plataforma de eventos es `none`, aunque haya otros canales", () => {
    expect(deriveStatsFields({ urls: [{ url: "https://github.com/foo" }] }).eventPlatforms).toEqual([STATS_NONE]);
  });
});

describe("resolveOteHosting", () => {
  const ote = (url) => ({ url, kind: "ote" });

  it("es propio si el feed vive en el dominio de la web, también en un subdominio", () => {
    expect(resolveOteHosting({ communityUrl: "https://corunajug.org", urls: [ote("https://corunajug.org/feed.json")] }))
      .toEqual([OTE_OWN_HOST]);
    expect(resolveOteHosting({ communityUrl: "https://foo.org", urls: [ote("https://events.foo.org/feed.json")] }))
      .toEqual([OTE_OWN_HOST]);
  });

  it("cuenta también el canal `web` como dominio propio", () => {
    expect(resolveOteHosting({
      communityUrl: "https://www.meetup.com/foo/",
      urls: [{ url: "https://foo.dev" }, ote("https://foo.dev/feed.json")].map((e) => (e.kind ? e : { ...e, kind: "web" })),
    })).toEqual([OTE_OWN_HOST]);
  });

  it("si no, es el dominio que lo aloja", () => {
    expect(resolveOteHosting({ communityUrl: "https://foo.org", urls: [ote("https://eventos.wiki/o/foo/feed.json")] }))
      .toEqual(["eventos.wiki"]);
  });

  it("un github.io ajeno no es propio por compartir `github.io`", () => {
    expect(resolveOteHosting({ communityUrl: "https://bar.github.io", urls: [ote("https://foo.github.io/feed.json")] }))
      .toEqual(["foo.github.io"]);
  });

  it("sin feed es `none`", () => {
    expect(resolveOteHosting({ urls: [{ url: "https://www.meetup.com/foo/" }] })).toEqual([STATS_NONE]);
  });
});

describe("countDimension", () => {
  it("cuenta, ordena y devuelve lo que falta en vez de esconderlo", () => {
    const result = countDimension(
      [{ openTo: ["speakers"] }, { openTo: ["speakers", "venues"] }, {}],
      "openTo",
    );
    expect(result.buckets).toEqual([{ value: "speakers", count: 2 }, { value: "venues", count: 1 }]);
    expect(result.missing).toBe(1);
    expect(result.total).toBe(3);
  });

  it("las generalistas entran en cada barra, como en el filtro, y se informan aparte", () => {
    const result = countDimension(
      [{ tags: ["python"] }, { tags: [], matchesAllTags: true }, { tags: [] }],
      { field: "tags", matchesAllKey: "matchesAllTags" },
    );
    expect(result.buckets).toEqual([{ value: "python", count: 2 }]);
    expect(result.generalists).toBe(1);
    expect(result.missing).toBe(1);
  });

  it("conserva la clave original para poder etiquetarla (eventsUrl, no eventsurl)", () => {
    const result = countDimension([{ eventPlatforms: ["eventsUrl"] }, { eventPlatforms: ["eventsurl"] }], "eventPlatforms");
    expect(result.buckets).toEqual([{ value: "eventsUrl", count: 2 }]);
  });

  it("los booleanos se cuentan como el índice los indexa", () => {
    expect(countDimension([{ humanValidated: true }, { humanValidated: false }, { humanValidated: false }], "humanValidated").buckets)
      .toEqual([{ value: "false", count: 2 }, { value: "true", count: 1 }]);
  });
});

describe("filtros derivados en la URL", () => {
  it("viajan con clave corta y se leen de vuelta", () => {
    const filters = { provinces: ["malaga"], channels: ["meetup", "none"], oteHosting: ["own"], directContact: ["false"] };
    const path = buildDirectoryStatePath({ filters, pathname: "/es/", sortOrder: null });
    expect(path).toBe("/es/?pr=malaga&ch=meetup,none&oh=own&dc=false");
    expect(parseDirectoryFilters(path.slice(path.indexOf("?")))).toEqual(filters);
  });
});

describe("resolveDerivedValueLabel", () => {
  const t = (key) => `t:${key}`;
  it("nombra provincias, comunidades autónomas, canales y el `none`", () => {
    expect(resolveDerivedValueLabel("provinces", "a-coruna", { t })).toBe("A Coruña");
    expect(resolveDerivedValueLabel("regions", "catalunya", { t, locale: "en" })).toBe("Catalonia");
    expect(resolveDerivedValueLabel("channels", "meetup", { t })).toBe("t:communityModal.url.meetup");
    expect(resolveDerivedValueLabel("eventPlatforms", STATS_NONE, { t })).toBe("t:directoryStats.none.eventPlatforms");
    expect(resolveDerivedValueLabel("eventPlatforms", "network", { t })).toBe("t:directoryStats.eventPlatform.network");
    expect(resolveDerivedValueLabel("eventPlatforms", "eventsUrl", { t })).toBe("t:directoryStats.eventPlatform.eventsUrl");
    expect(resolveDerivedValueLabel("eventPlatforms", "meetup", { t })).toBe("t:communityModal.url.meetup");
    expect(resolveDerivedValueLabel("signupPlatforms", "network", { t })).toBe("t:directoryStats.eventPlatform.network");
    expect(resolveDerivedValueLabel("signupPlatforms", STATS_NONE, { t })).toBe("t:directoryStats.none.signupPlatforms");
    expect(resolveDerivedValueLabel("oteHosting", "eventos.wiki", { t })).toBe("eventos.wiki");
    expect(resolveDerivedValueLabel("directContact", "true", { t })).toBe("t:directoryStats.directContact.yes");
  });

  it("no se mete con los campos que no son derivados", () => {
    expect(resolveDerivedValueLabel("tags", "python", { t })).toBeNull();
  });
});

// La regla del panel: si el listado al que lleva una barra no cuadra con su número, el número
// sobra. Se comprueba sobre el dataset entero, para cada barra de cada dimensión.
describe("cada barra cuenta lo mismo que devuelve su filtro (dataset real)", () => {
  const data = readCommunities()
    .filter((c) => c.id != null && c.hidden !== true)
    .map((c) => ({ ...c, geographicScope: c.geographicScope || "unknown", ...deriveStatsFields(c) }));
  const index = buildInverseIndex(data);
  const active = searchFaceted(data, index, { status: ["active"] });
  const stats = buildDirectoryStats(active);

  it("calcula todas las dimensiones, derivadas incluidas", () => {
    expect(Object.keys(stats)).toEqual(STATS_DIMENSIONS.map((d) => d.field));
    for (const key of DERIVED_STATS_KEYS) expect(stats[key].missing).toBe(0);
  });

  for (const { field } of STATS_DIMENSIONS) {
    if (field === "status") continue; // la base ya filtra por estado
    it(`${field}`, () => {
      for (const { value, count } of stats[field].buckets) {
        const listed = searchFaceted(data, index, { status: ["active"], [field]: [value] }).length;
        expect({ value, count: listed }).toEqual({ value, count });
      }
    });
  }
});

describe("cobertura del panel «Mantengo datos» (dataset real)", () => {
  const data = readCommunities()
    .filter((c) => c.id != null && c.hidden !== true)
    .map((c) => ({ ...c, geographicScope: c.geographicScope || "unknown", ...deriveStatsFields(c) }));
  const index = buildInverseIndex(data);
  const filters = { status: ["active"] };

  it("cada «falta» es lo que lista su filtro", () => {
    for (const row of buildCoverageRows({ data, index, filters })) {
      if (!row.missing) continue;
      const listed = searchFaceted(data, index, { ...filters, [row.missing.field]: [row.missing.value] }).length;
      expect({ id: row.id, listed }).toEqual({ id: row.id, listed: row.missingCount });
    }
  });

  it("dice lo mismo que la cobertura que publica llms.txt", () => {
    const coverage = buildCoverage(data.filter((c) => !c.pendingId));
    const rows = Object.fromEntries(buildCoverageRows({ data, index, filters }).map((row) => [row.id, row.filled]));
    expect(rows.reviewed).toBe(coverage.active.reviewed);
    expect(rows.tags).toBe(coverage.active.withTags);
    expect(rows.scope).toBe(coverage.active.withScope);
    expect(rows.ote).toBe(coverage.active.withOte);
    expect(rows.description).toBe(coverage.active.withDescription);
  });
});

// stats.json es el panel sin filtros: cada recuento tiene que ser lo que lista el directorio.
describe("stats.json cuadra con el directorio (dataset real)", async () => {
  const { buildStatsJson, prepareStatsRecord } = await import("../src/lib/directoryStats.js");
  const { publishableCommunities } = await import("../scripts/generate-llm-artifacts.js");
  const published = publishableCommunities(readCommunities());
  const tags = JSON.parse(readFileSync("public/data/tags.json", "utf8"));
  const json = buildStatsJson(published, { tags });
  const tagFamilyIndex = buildTagFamilyIndex(tags);
  const data = published.map((community) => prepareStatsRecord(community, { tagFamilyIndex }));
  const index = buildInverseIndex(data);

  it("total y estados", () => {
    expect(json.total).toBe(searchFaceted(data, index, { status: ["active"] }).length);
    for (const [status, count] of Object.entries(json.byStatus)) {
      expect(searchFaceted(data, index, { status: [status] }).length).toBe(count);
    }
  });

  it("trae familias de temática (con catálogo)", () => {
    expect(json.dimensions.tagFamilies.buckets.length).toBeGreaterThan(10);
  });

  it("cada cubo es su filtro", () => {
    for (const [field, { buckets }] of Object.entries(json.dimensions)) {
      for (const { value, count } of buckets) {
        expect({ field, value, count: searchFaceted(data, index, { status: ["active"], [field]: [value] }).length }).toEqual({ field, value, count });
      }
    }
  });

  it("es ASCII en su descripción y no lleva fecha (no cambia si no cambian los datos)", () => {
    expect(/^[\x20-\x7e]*$/.test(json.description)).toBe(true);
    expect(JSON.stringify(json)).not.toMatch(/generatedAt|updated/);
  });
});
