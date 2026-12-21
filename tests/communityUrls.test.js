import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { OPEN_TO_OPTIONS } from "../src/lib/communityOpenTo.js";
import {
  COLLABORATE_PURPOSES,
  COLLABORATE_VARIANTS,
  URL_GROUPS,
  URL_KINDS,
  URL_KIND_BY_KEY,
  URL_KIND_PICKER_OPTIONS,
  getOteFeedUrls,
  groupUrlEntries,
  inferKindFromUrl,
  mergeDraftUrls,
  hasUrlKind,
  findOteRow,
  isOteRow,
  resolveKindOrLabelInput,
  resolveOteFieldsState,
  resolveUrlEntry,
  resolveUrlGroupDisplay,
  withEmptyUrlGroups,
  splitDraftUrls,
  toLegacyUrlMap,
  toUrlEntries,
} from "../src/lib/communityUrls.js";

const SOURCE_DIR = path.join(process.cwd(), "data", "communities");

function readSourceCommunities() {
  return fs
    .readdirSync(SOURCE_DIR)
    .filter((file) => file.endsWith(".json"))
    .map((file) => ({
      slug: file.replace(/\.json$/, ""),
      data: JSON.parse(fs.readFileSync(path.join(SOURCE_DIR, file), "utf8")),
    }));
}

describe("inferKindFromUrl", () => {
  it("identifica feeds iCalendar como eventos, también cuando los sirve Luma", () => {
    expect(inferKindFromUrl("https://api.luma.com/ics/get?entity=calendar&id=cal-kIWuABnuAFTEk09")).toBe("eventsUrl");
    expect(inferKindFromUrl("https://ejemplo.org/eventos.ics?token=1")).toBe("eventsUrl");
    expect(inferKindFromUrl("https://lu.ma/comunidad")).toBe("luma");
    expect(inferKindFromUrl("https://api.luma.com/ics/other")).toBe("luma");
  });
  it("reconoce las plataformas cuyo dominio las identifica sin ambigüedad", () => {
    expect(inferKindFromUrl("https://x.com/GDGZaragoza")).toBe("twitter");
    expect(inferKindFromUrl("https://twitter.com/BiznagaFest")).toBe("twitter");
    expect(inferKindFromUrl("https://www.youtube.com/@GDGGirona")).toBe("youtube");
    expect(inferKindFromUrl("https://t.me/+0bblMyCHdvQwMjlk")).toBe("telegram");
    expect(inferKindFromUrl("https://linktr.ee/gdgcordoba")).toBe("linkAggregator");
    expect(inferKindFromUrl("https://www.meetup.com/gdgZaragoza/")).toBe("meetup");
    expect(inferKindFromUrl("https://lu.ma/algo")).toBe("luma");
    expect(inferKindFromUrl("https://www.eventbrite.es/e/1")).toBe("eventbrite");
    // `eventsUrl` queda para la plataforma de eventos que no es ninguna de las tres.
    expect(inferKindFromUrl("https://gdg.community.dev/gdg-jaen/")).toBe("eventsUrl");
    expect(inferKindFromUrl("https://community.cncf.io/madrid/")).toBe("eventsUrl");
    expect(inferKindFromUrl("https://eventos.wiki/organizations/gdg-malaga")).toBe("eventosWiki");
  });

  // Mastodon no es un dominio, es una red de instancias: en general el kind viaja explícito.
  // Lo que sí se reconoce son las instancias grandes y la convención `mastodon.*` / `mstdn.*`,
  // que es lo que hacía que alguien diese de alta su perfil de floss.social como un enlace
  // suelto sin plataforma.
  it("infiere Mastodon en las instancias conocidas", () => {
    expect(inferKindFromUrl("https://mastodon.social/@alguien")).toBe("mastodon");
    expect(inferKindFromUrl("https://floss.social/@comunidad")).toBe("mastodon");
    expect(inferKindFromUrl("https://mastodon.midominio.org/@x")).toBe("mastodon");
  });

  it("no infiere Mastodon en una instancia con dominio propio", () => {
    expect(inferKindFromUrl("https://social.midominio.org/@comunidad")).toBeNull();
  });

  // Faltaban los tres al dar de alta esLibre, y lo que se pierde no es el icono: un canal sin
  // kind ni etiqueta se pinta con su dominio y no entra en el grupo que le toca.
  it("infiere Matrix y GitLab, que antes salían como enlace suelto", () => {
    expect(inferKindFromUrl("https://matrix.to/#/#eslibre:matrix.org")).toBe("matrix");
    expect(inferKindFromUrl("https://app.element.io/#/room/x")).toBe("matrix");
    expect(inferKindFromUrl("https://gitlab.com/eslibre")).toBe("gitlab");
  });

  it("no infiere nada de un dominio propio: ahí el kind tiene que viajar explícito", () => {
    expect(inferKindFromUrl("https://gdgzaragoza.es/devfest")).toBeNull();
    expect(inferKindFromUrl("https://www.biznagafest.com/")).toBeNull();
  });

  it("devuelve null sin romperse ante una URL inválida o vacía", () => {
    expect(inferKindFromUrl("")).toBeNull();
    expect(inferKindFromUrl("no-es-una-url")).toBeNull();
    expect(inferKindFromUrl(null)).toBeNull();
    expect(inferKindFromUrl(undefined)).toBeNull();
  });
});

describe("toUrlEntries", () => {
  it("omite el kind cuando el dominio lo delata", () => {
    expect(toUrlEntries({ twitter: "https://x.com/GDGZaragoza" })).toEqual([
      { url: "https://x.com/GDGZaragoza" },
    ]);
  });

  it("conserva el kind cuando el dominio no lo confirma", () => {
    // blog, rss, forum y mailingList pueden vivir en cualquier dominio: sin el kind serían
    // indistinguibles entre sí.
    expect(toUrlEntries({ blog: "https://ejemplo.org/blog" })).toEqual([
      { kind: "blog", url: "https://ejemplo.org/blog" },
    ]);
    expect(toUrlEntries({ ote: "https://ejemplo.org/events/feed.json" })).toEqual([
      { kind: "ote", url: "https://ejemplo.org/events/feed.json" },
    ]);
  });

  it("conserva el kind cuando el dominio dice otra cosa", () => {
    // La home de la comunidad vive en su Meetup: el dominio diría eventsUrl, pero la clave
    // original era web y es la que manda.
    expect(toUrlEntries({ web: "https://www.meetup.com/una-comunidad/" })).toEqual([
      { kind: "web", url: "https://www.meetup.com/una-comunidad/" },
    ]);
  });

  it("quita el kind redundante también cuando la entrada ya venía como par", () => {
    // La inferencia crece con el tiempo (Meetup y Luma llegaron después de la migración), así
    // que un kind escrito antes puede haberse vuelto redundante. Dos formas de escribir lo
    // mismo en el dataset es justo lo que no queremos.
    expect(toUrlEntries([{ kind: "eventsUrl", url: "https://community.cncf.io/madrid/" }])).toEqual([
      { url: "https://community.cncf.io/madrid/" },
    ]);
    expect(toUrlEntries([{ kind: "meetup", url: "https://www.meetup.com/foo/" }])).toEqual([
      { url: "https://www.meetup.com/foo/" },
    ]);
  });

  it("acepta ya el formato de array y es idempotente", () => {
    const entries = [
      { url: "https://x.com/GDGZaragoza" },
      { kind: "eventsUrl", url: "https://gdgzaragoza.es/devfest", label: "DevFest Zaragoza" },
    ];
    expect(toUrlEntries(entries)).toEqual(entries);
    expect(toUrlEntries(toUrlEntries(entries))).toEqual(entries);
  });

  it("admite varias entradas del mismo kind, que es la razón del cambio", () => {
    const entries = toUrlEntries([
      { kind: "eventsUrl", url: "https://www.meetup.com/gdgZaragoza/" },
      { kind: "eventsUrl", url: "https://gdgzaragoza.es/devfest", label: "DevFest Zaragoza" },
    ]);
    expect(entries).toHaveLength(2);
  });

  it("descarta basura en vez de romper, porque esto corre sobre lo que llega de un issue", () => {
    expect(toUrlEntries(null)).toEqual([]);
    expect(toUrlEntries(undefined)).toEqual([]);
    expect(toUrlEntries({ twitter: "" })).toEqual([]);
    expect(toUrlEntries({ claveInventada: "https://ejemplo.org" })).toEqual([]);
    expect(toUrlEntries([{ label: "sin url" }, null, 42])).toEqual([]);
    expect(toUrlEntries([{ url: "https://ejemplo.org", kind: "inventado" }])).toEqual([
      { url: "https://ejemplo.org" },
    ]);
  });

  it("recorta los espacios de la URL y de la etiqueta", () => {
    expect(toUrlEntries([{ url: "  https://ejemplo.org  ", label: "  Hola  " }])).toEqual([
      { url: "https://ejemplo.org", label: "Hola" },
    ]);
  });
});

describe("toLegacyUrlMap", () => {
  it("reconstruye el objeto del formato antiguo", () => {
    const legacy = { twitter: "https://x.com/GDGZaragoza", blog: "https://ejemplo.org/blog" };
    expect(toLegacyUrlMap(toUrlEntries(legacy))).toEqual(legacy);
  });

  it("con dos entradas del mismo kind gana la primera", () => {
    const map = toLegacyUrlMap([
      { kind: "eventsUrl", url: "https://www.meetup.com/gdgZaragoza/" },
      { kind: "eventsUrl", url: "https://gdgzaragoza.es/devfest", label: "DevFest Zaragoza" },
    ]);
    expect(map.eventsUrl).toBe("https://www.meetup.com/gdgZaragoza/");
  });

  it("ignora la entrada sin kind reconocible: en el formato antiguo no tenía dónde ir", () => {
    expect(toLegacyUrlMap([{ url: "https://ejemplo.org", label: "Algo" }])).toEqual({});
  });
});

describe("ida y vuelta sobre el dataset entero", () => {
  // Es la prueba que permite migrar 660 fichas con un script en vez de a mano: si convertir a
  // pares y volver no reproduce el objeto original tal cual, la migración pierde información.
  const communities = readSourceCommunities();

  it("lee el dataset de verdad", () => {
    expect(communities.length).toBeGreaterThan(600);
  });

  it("convertir a pares y volver reproduce `urls` exactamente, ficha a ficha", () => {
    const perdidas = [];

    for (const { slug, data } of communities) {
      const original = data.urls;
      if (!original || Array.isArray(original)) continue;

      const esperado = Object.fromEntries(
        Object.entries(original).filter(
          ([kind, url]) => URL_KIND_BY_KEY[kind] && typeof url === "string" && url.trim(),
        ),
      );
      const reconstruido = toLegacyUrlMap(toUrlEntries(original));

      if (JSON.stringify(esperado) !== JSON.stringify(reconstruido)) {
        perdidas.push({ slug, esperado, reconstruido });
      }
    }

    expect(perdidas).toEqual([]);
  });

  it("toda clave usada en el dataset existe en URL_KINDS", () => {
    const desconocidas = new Set();
    for (const { data } of communities) {
      if (!data.urls || Array.isArray(data.urls)) continue;
      for (const kind of Object.keys(data.urls)) {
        if (!URL_KIND_BY_KEY[kind]) desconocidas.add(kind);
      }
    }
    expect([...desconocidas]).toEqual([]);
  });
});

describe("resolveUrlEntry", () => {
  it("la etiqueta propia manda sobre la de la plataforma", () => {
    const resolved = resolveUrlEntry(
      { kind: "eventsUrl", url: "https://gdgzaragoza.es/devfest", label: "DevFest Zaragoza" },
      (key) => key,
    );
    expect(resolved.label).toBe("DevFest Zaragoza");
    expect(resolved.hasCustomLabel).toBe(true);
    expect(resolved.icon).toBe("fas fa-calendar-days");
    expect(resolved.group).toBe("events");
  });

  it("sin etiqueta propia usa la de la plataforma inferida por dominio", () => {
    const resolved = resolveUrlEntry({ url: "https://x.com/GDGZaragoza" }, (key) => key);
    expect(resolved.kind).toBe("twitter");
    expect(resolved.label).toBe("communityModal.url.twitter");
    expect(resolved.icon).toBe("fab fa-x-twitter");
  });

  it("sin kind ni etiqueta cae al dominio y al icono genérico, nunca a la URL cruda", () => {
    const resolved = resolveUrlEntry({ url: "https://www.gdglleida.com/algo?x=1" }, (key) => key);
    expect(resolved.label).toBe("gdglleida.com");
    expect(resolved.icon).toBe("fas fa-link");
    expect(resolved.kind).toBeNull();
  });
});

describe("groupUrlEntries", () => {
  it("agrupa en el orden declarado y sin grupos vacíos", () => {
    const groups = groupUrlEntries(
      {
        twitter: "https://x.com/GDGZaragoza",
        eventsUrl: "https://www.meetup.com/gdgZaragoza/",
        web: "https://gdgzaragoza.es",
      },
      (key) => key,
    );
    expect(groups.map((g) => g.group)).toEqual(["community", "events", "social"]);
    expect(groups.every((g) => g.entries.length > 0)).toBe(true);
  });

  it("el enlace con etiqueta propia y sin kind acaba en un grupo, no desaparece", () => {
    const groups = groupUrlEntries([{ url: "https://ejemplo.org", label: "Algo" }], (key) => key);
    expect(groups).toHaveLength(1);
    expect(groups[0].entries[0].label).toBe("Algo");
  });

  it("cada kind declara un grupo que existe", () => {
    const grupos = new Set(["community", "events", "content", "chat", "social"]);
    for (const { kind, group } of URL_KINDS) {
      expect(grupos.has(group), `${kind} declara el grupo ${group}`).toBe(true);
    }
  });
});

describe("splitDraftUrls / mergeDraftUrls", () => {
  it("lo que cabe en una casilla del formulario va a primary", () => {
    const { primary, extras } = splitDraftUrls({
      twitter: "https://x.com/GDGZaragoza",
      eventsUrl: "https://www.meetup.com/gdgZaragoza/",
    });
    expect(primary).toEqual({
      twitter: "https://x.com/GDGZaragoza",
      eventsUrl: "https://www.meetup.com/gdgZaragoza/",
    });
    expect(extras).toEqual([]);
  });

  it("la segunda entrada del mismo kind va a extras, no se pierde", () => {
    const { primary, extras } = splitDraftUrls([
      { kind: "eventsUrl", url: "https://www.meetup.com/gdgZaragoza/" },
      { kind: "eventsUrl", url: "https://gdgzaragoza.es/devfest", label: "DevFest Zaragoza" },
    ]);
    expect(primary).toEqual({ eventsUrl: "https://www.meetup.com/gdgZaragoza/" });
    expect(extras).toEqual([
      { kind: "eventsUrl", url: "https://gdgzaragoza.es/devfest", label: "DevFest Zaragoza" },
    ]);
  });

  it("la entrada con etiqueta propia nunca ocupa una casilla: la etiqueta se perdería", () => {
    const { primary, extras } = splitDraftUrls([
      { kind: "blog", url: "https://ejemplo.org/blog", label: "Nuestro diario" },
    ]);
    expect(primary).toEqual({});
    expect(extras).toHaveLength(1);
  });

  it("la entrada sin kind reconocible va a extras", () => {
    const { primary, extras } = splitDraftUrls([{ url: "https://ejemplo.org", label: "Algo" }]);
    expect(primary).toEqual({});
    expect(extras).toEqual([{ url: "https://ejemplo.org", label: "Algo" }]);
  });

  it("repartir y volver a juntar no pierde ni reordena nada", () => {
    // Las entradas van ya en forma canónica: `meetup.com` implica `eventsUrl`, así que ese
    // kind no se escribe. Un kind redundante en la entrada se cae al juntar, que es
    // canonicalización y no pérdida (el dominio lo sigue diciendo), pero entonces esto no
    // sería una ida y vuelta exacta y lo que queremos comprobar aquí es justo eso.
    const original = [
      { url: "https://x.com/GDGZaragoza" },
      { url: "https://www.meetup.com/gdgZaragoza/" },
      { kind: "eventsUrl", url: "https://gdgzaragoza.es/devfest", label: "DevFest Zaragoza" },
      { url: "https://ejemplo.org", label: "Algo" },
    ];
    const { primary, extras } = splitDraftUrls(original);
    expect(mergeDraftUrls(primary, extras)).toEqual(original);
  });

  it("el kind redundante se cae al juntar, pero el dominio lo sigue delatando", () => {
    const merged = mergeDraftUrls({ meetup: "https://www.meetup.com/gdgZaragoza/" }, []);
    expect(merged).toEqual([{ url: "https://www.meetup.com/gdgZaragoza/" }]);
    expect(resolveUrlEntry(merged[0], (key) => key).kind).toBe("meetup");
  });

  it("si el extra se pega en una casilla del formulario, no acaba dos veces", () => {
    const merged = mergeDraftUrls(
      { eventsUrl: "https://gdgzaragoza.es/devfest" },
      [{ kind: "eventsUrl", url: "https://gdgzaragoza.es/devfest", label: "DevFest Zaragoza" }],
    );
    expect(merged).toEqual([{ kind: "eventsUrl", url: "https://gdgzaragoza.es/devfest" }]);
  });
});

/**
 * El campo "¿qué es?" de cada fila del formulario (#478). Es el único control que decide
 * entre `kind` y `label`, y el fallo que importa no da error: deja la ficha con pinta de
 * correcta y el feed de eventos sin detectar.
 */
describe("resolveKindOrLabelInput", () => {
  const kindLabels = [
    { kind: "telegram", label: "Telegram" },
    { kind: "ote", label: "Eventos (OTE)" },
    { kind: "eventsUrl", label: "Eventos" },
    { kind: "web", label: "Web" },
  ];

  it("vacío quita kind y label: la fila vuelve a depender del dominio", () => {
    expect(resolveKindOrLabelInput({ text: "", url: "https://t.me/foo", kindLabels })).toEqual({
      kind: undefined,
      label: undefined,
    });
    expect(resolveKindOrLabelInput({ text: "   ", url: "https://t.me/foo", kindLabels })).toEqual({
      kind: undefined,
      label: undefined,
    });
  });

  it("deja elegir los kinds que el dominio NO puede inferir", () => {
    // Es la razón de ser del combobox: sin esto, un feed OTE se guardaría como label libre,
    // sin kind, y `OteEvents` dejaría de encontrarlo.
    expect(
      resolveKindOrLabelInput({
        text: "Eventos (OTE)",
        url: "https://comunidad.dev/events/feed.json",
        kindLabels,
      }),
    ).toEqual({ kind: "ote", label: undefined });

    expect(
      resolveKindOrLabelInput({ text: "Web", url: "https://comunidad.dev", kindLabels }),
    ).toEqual({ kind: "web", label: undefined });
  });

  it("omite el kind redundante cuando el dominio ya lo decía", () => {
    expect(
      resolveKindOrLabelInput({ text: "Telegram", url: "https://t.me/foo", kindLabels }),
    ).toEqual({ kind: undefined, label: undefined });
  });

  it("guarda el kind cuando contradice al dominio", () => {
    // La home de una comunidad alojada en su propio Meetup es `web`, no `eventsUrl`.
    expect(
      resolveKindOrLabelInput({ text: "Web", url: "https://www.meetup.com/una/", kindLabels }),
    ).toEqual({ kind: "web", label: undefined });
  });

  it("cualquier otro texto es una etiqueta propia", () => {
    expect(
      resolveKindOrLabelInput({
        text: "DevFest Barcelona",
        url: "https://gdg.barcelona",
        kindLabels,
      }),
    ).toEqual({ label: "DevFest Barcelona" });
  });

  it("acepta el id del kind además de su nombre traducido", () => {
    expect(
      resolveKindOrLabelInput({ text: "ote", url: "https://comunidad.dev/feed.json", kindLabels }),
    ).toEqual({ kind: "ote", label: undefined });
  });

  it("no distingue mayúsculas ni espacios de sobra", () => {
    expect(
      resolveKindOrLabelInput({ text: "  telegram  ", url: "https://ejemplo.org", kindLabels }),
    ).toEqual({ kind: "telegram", label: undefined });
  });
});

/**
 * Un grupo con un solo canal se pintaba igualmente como desplegable: en LechazoConf, llegar a
 * su Telegram eran dos clics (Chat → Telegram) para una única opción.
 */
describe("resolveUrlGroupDisplay", () => {
  const telegram = { url: "https://t.me/lechazoconf", label: "Telegram", icon: "fab fa-telegram" };
  const discord = { url: "https://discord.gg/abc", label: "Discord", icon: "fab fa-discord" };

  it("con un solo canal no hay desplegable y manda la etiqueta del canal", () => {
    expect(
      resolveUrlGroupDisplay({
        entries: [telegram],
        groupLabel: "Chat",
        groupIcon: "fas fa-comments",
      }),
    ).toEqual({
      items: [telegram],
      isDirect: true,
      label: "Telegram",
      icon: "fab fa-telegram",
    });
  });

  it("con varios canales se agrupan bajo la etiqueta y el icono del grupo", () => {
    const display = resolveUrlGroupDisplay({
      entries: [telegram, discord],
      groupLabel: "Chat",
      groupIcon: "fas fa-comments",
    });

    expect(display.isDirect).toBe(false);
    expect(display.label).toBe("Chat");
    expect(display.icon).toBe("fas fa-comments");
    expect(display.items).toEqual([telegram, discord]);
  });

  it("la URL principal cuenta para decidir si el grupo es uno o varios", () => {
    const fallbackItem = { url: "https://lechazoconf.dev", label: "Enlace principal", icon: "fas fa-link" };

    expect(resolveUrlGroupDisplay({ entries: [], fallbackItem, groupLabel: "Comunidad" }).isDirect).toBe(true);
    expect(
      resolveUrlGroupDisplay({ entries: [telegram], fallbackItem, groupLabel: "Comunidad" }),
    ).toMatchObject({ isDirect: false, label: "Comunidad", items: [telegram, fallbackItem] });
  });

  it("sin canales ni URL principal no hay nada que pintar", () => {
    expect(resolveUrlGroupDisplay({ groupLabel: "Chat" }).items).toEqual([]);
  });
});

/**
 * El bloque que invita a publicar el feed OTE no se pinta a quien ya lo tiene. Un canal se
 * localiza por su URL, no solo por su `kind`: el `kind` se omite cuando el dominio lo delata.
 */
describe("hasUrlKind", () => {
  it("encuentra el canal por su kind explícito", () => {
    expect(hasUrlKind([{ kind: "ote", url: "https://comunidad.dev/feed.json" }], "ote")).toBe(true);
  });

  it("encuentra el canal cuando el kind se omitió porque el dominio lo delata", () => {
    expect(hasUrlKind([{ url: "https://t.me/comunidad" }], "telegram")).toBe(true);
  });

  it("dice que no cuando ese canal no está", () => {
    expect(hasUrlKind([{ url: "https://comunidad.dev" }], "ote")).toBe(false);
    expect(hasUrlKind([], "ote")).toBe(false);
    expect(hasUrlKind(undefined, "ote")).toBe(false);
  });

  it("lee también el formato antiguo de objeto, que es lo que traen los issues viejos", () => {
    expect(hasUrlKind({ ote: "https://comunidad.dev/feed.json" }, "ote")).toBe(true);
  });
});

/**
 * La ficha mete la URL principal en el grupo "Comunidad" cuando no está entre los canales.
 * Con los grupos vacíos filtrados, esa rama era inalcanzable y el enlace no se pintaba en
 * ninguna parte: LechazoConf (solo redes y Telegram) se quedaba sin su web.
 */
describe("withEmptyUrlGroups", () => {
  const urls = [{ url: "https://t.me/lechazoconf" }, { url: "https://twitter.com/lechazoconf" }];

  it("devuelve siempre todos los grupos, en el orden de la ficha", () => {
    const groups = withEmptyUrlGroups(groupUrlEntries(urls, (key) => key));
    expect(groups.map(({ group }) => group)).toEqual(URL_GROUPS.map(({ group }) => group));
  });

  it("deja el grupo de la URL principal disponible aunque no tenga canales", () => {
    const groups = withEmptyUrlGroups(groupUrlEntries(urls, (key) => key));
    const community = groups.find(({ group }) => group === "community");
    expect(community.entries).toEqual([]);
    expect(community.labelKey).toBe("communityModal.urlGroup.community");
  });

  it("no toca los grupos que sí traen canales", () => {
    const groups = withEmptyUrlGroups(groupUrlEntries(urls, (key) => key));
    expect(groups.find(({ group }) => group === "chat").entries).toHaveLength(1);
    expect(groups.find(({ group }) => group === "social").entries).toHaveLength(1);
  });
});

/**
 * El feed de eventos lo edita su tarjeta propia, no una fila más de la lista de canales
 * (issue #478): "OTE" no le dice nada a nadie, así que el campo tiene que ir donde se
 * explica qué es. Qué filas son y cuál de las dos caras toca se decide aquí.
 */
describe("resolveOteFieldsState", () => {
  it("sin feed, devuelve un campo vacío y la cara de invitación", () => {
    const rows = [{ _rowId: "r1", url: "https://t.me/grupo", kind: "telegram" }];
    expect(resolveOteFieldsState(rows)).toEqual({
      feeds: [{ rowId: null, value: "" }],
      hasFeed: false,
    });
  });

  it("con feed, devuelve la fila que hay que editar", () => {
    const rows = [
      { _rowId: "r1", url: "https://t.me/grupo", kind: "telegram" },
      { _rowId: "r2", url: "https://comunidad.dev/events/feed.json", kind: "ote" },
    ];
    expect(resolveOteFieldsState(rows)).toEqual({
      feeds: [{ rowId: "r2", value: "https://comunidad.dev/events/feed.json" }],
      hasFeed: true,
    });
  });

  // Mientras se teclea la URL, la cara de "ya publicáis" prometería un feed que no existe.
  it("una fila de feed sin URL todavía no cuenta como feed publicado", () => {
    const rows = [{ _rowId: "r2", url: "   ", kind: "ote" }];
    expect(resolveOteFieldsState(rows)).toMatchObject({ hasFeed: false });
  });

  // DevBcn: la agenda de su organización en eventos.wiki (vacía) y el feed de su edición de
  // 2027 (con el evento). Con un solo campo, el segundo no se podía ni declarar.
  it("devuelve los dos cuando la ficha declara dos feeds", () => {
    const rows = [
      { _rowId: "r1", url: "https://a.dev/feed.json", kind: "ote" },
      { _rowId: "r2", url: "https://b.dev/feed.json", kind: "ote" },
    ];
    expect(resolveOteFieldsState(rows).feeds).toEqual([
      { rowId: "r1", value: "https://a.dev/feed.json" },
      { rowId: "r2", value: "https://b.dev/feed.json" },
    ]);
  });

  // Lo que lee la ficha: todos, en el orden en que los declara. Cuál se enseña lo decide el
  // contenido al abrir el modal (`selectActiveFeedIndex`), no este orden.
  it("getOteFeedUrls devuelve todos los feeds declarados", () => {
    expect(getOteFeedUrls([
      { url: "https://t.me/grupo" },
      { url: "https://eventos.wiki/organizations/devbcn/events.json", kind: "ote" },
      { url: "  https://confs.example/e/devbcn-2027.json  ", kind: "ote" },
    ])).toEqual([
      "https://eventos.wiki/organizations/devbcn/events.json",
      "https://confs.example/e/devbcn-2027.json",
    ]);
  });

  it("getOteFeedUrls no devuelve nada sin feed", () => {
    expect(getOteFeedUrls([{ url: "https://meetup.com/grupo" }])).toEqual([]);
    expect(getOteFeedUrls(undefined)).toEqual([]);
  });

  it("no confunde el feed con las demás plataformas de eventos", () => {
    expect(isOteRow({ url: "https://meetup.com/grupo" })).toBe(false);
    expect(isOteRow({ url: "https://eventos.wiki/c/grupo", kind: "eventosWiki" })).toBe(false);
    expect(findOteRow([{ url: "https://meetup.com/grupo" }])).toBeNull();
  });
});

describe("resolveKindOrLabelInput: las puertas de collaborate", () => {
  const kindLabels = [
    { kind: "collaborate", label: "Cómo participar" },
    { kind: "collaborate", label: "Patrocinio", purpose: "sponsors" },
  ];

  // Lo que se guarda es el id, no el texto: "Patrocinio" en el fichero se queda en castellano
  // dentro de /en/ para siempre, que es justo lo que ya pasó con las descripciones.
  it("guarda kind y purpose al elegir una puerta concreta", () => {
    expect(resolveKindOrLabelInput({
      text: "Patrocinio",
      url: "https://genaisummit.eu/sponsorships/",
      kindLabels,
    })).toEqual({ kind: "collaborate", label: undefined, purpose: "sponsors" });
  });

  it("el genérico no declara puerta", () => {
    expect(resolveKindOrLabelInput({
      text: "Cómo participar",
      url: "https://genaisummit.eu/partners/",
      kindLabels,
    })).toEqual({ kind: "collaborate", label: undefined, purpose: undefined });
  });

  // Quien escribe un nombre propio ya ha dicho lo que hay que leer: dejar el `purpose` puesto
  // guardaría dos respuestas a la misma pregunta.
  it("un nombre propio se lleva por delante la puerta", () => {
    expect(resolveKindOrLabelInput({
      text: "Programa de partners",
      url: "https://genaisummit.eu/partners/",
      kindLabels,
    })).toEqual({ label: "Programa de partners", purpose: undefined });
  });
});

describe("purpose: la puerta concreta de collaborate", () => {
  // Es un id del vocabulario de `openTo`: lo que lo justifica es que se traduce.
  it("sale de las opciones de openTo, sin ponentes (que ya tiene kind propio)", () => {
    expect(COLLABORATE_PURPOSES).not.toContain("speakers");
    for (const purpose of COLLABORATE_PURPOSES) {
      expect(OPEN_TO_OPTIONS).toContain(purpose);
    }
  });

  it("se conserva en una entrada de collaborate", () => {
    expect(toUrlEntries([
      { url: "https://x.org/sponsors", kind: "collaborate", purpose: "sponsors" },
    ])).toEqual([{ url: "https://x.org/sponsors", kind: "collaborate", purpose: "sponsors" }]);
  });

  // En otro kind no significa nada y nadie lo pintaría: guardarlo sería dejar un dato muerto
  // en la ficha.
  it("se cae fuera de collaborate o con un id inventado", () => {
    expect(toUrlEntries([{ url: "https://t.me/x", purpose: "sponsors" }]))
      .toEqual([{ url: "https://t.me/x" }]);
    expect(toUrlEntries([{ url: "https://x.org/a", kind: "collaborate", purpose: "patrocinio" }]))
      .toEqual([{ url: "https://x.org/a", kind: "collaborate" }]);
  });

  // Es lo que arregla el bug: la ficha en inglés tiene que leer "Sponsorship", no la palabra
  // que escribió quien rellenó el formulario en castellano.
  it("se pinta traducido, y el nombre propio manda sobre él", () => {
    const t = (key) => (key === "communityModal.url.collaborateVariant.sponsors" ? "Sponsorship" : key);

    expect(resolveUrlEntry({ url: "https://x.org/s", kind: "collaborate", purpose: "sponsors" }, t).label)
      .toBe("Sponsorship");
    expect(resolveUrlEntry(
      { url: "https://x.org/s", kind: "collaborate", purpose: "sponsors", label: "Partners" },
      t,
    ).label).toBe("Partners");
  });
});

describe("URL_KIND_PICKER_OPTIONS", () => {
  // El feed se edita en su tarjeta, donde además se explica qué es: ofrecerlo también en el
  // desplegable daría dos sitios para el mismo campo y dos valores distintos.
  it("no ofrece el feed de eventos como una plataforma más", () => {
    expect(URL_KIND_PICKER_OPTIONS.some(({ kind }) => kind === "ote")).toBe(false);
  });

  it("mantiene el resto de plataformas, en el mismo orden", () => {
    const withoutVariants = URL_KIND_PICKER_OPTIONS
      .filter(({ purpose }) => !purpose)
      .map(({ kind }) => kind);
    expect(withoutVariants).toEqual(
      URL_KINDS.map(({ kind }) => kind).filter((kind) => kind !== "ote")
    );
  });

  // Seis opciones comparten `collaborate`, así que la identidad de una opción es `value`: con
  // `kind` como clave de React y como id del `aria-activedescendant`, las seis se pisan.
  it("da a cada opción un `value` único", () => {
    const values = URL_KIND_PICKER_OPTIONS.map(({ value }) => value);
    expect(values.every(Boolean)).toBe(true);
    expect(new Set(values).size).toBe(values.length);
  });

  // Sueltas al final del grupo nadie las relaciona con el genérico del que son variantes.
  it("pone las puertas de collaborate justo detrás del genérico", () => {
    const values = URL_KIND_PICKER_OPTIONS.map(({ value }) => value);
    const start = values.indexOf("collaborate");
    expect(values.slice(start + 1, start + 1 + COLLABORATE_VARIANTS.length))
      .toEqual(COLLABORATE_VARIANTS.map(({ value }) => value));
  });

  // No son kinds nuevos: el dato guardado sigue siendo `collaborate` + `label`.
  it("no añade kinds al catálogo con las variantes", () => {
    for (const variant of COLLABORATE_VARIANTS) {
      expect(variant.kind).toBe("collaborate");
      expect(URL_KIND_BY_KEY[variant.value]).toBeUndefined();
    }
  });

  // Quitarlo del desplegable no lo quita del modelo: sigue llegando de los issues, del alta
  // asistida y de los ficheros ya publicados.
  it("deja el kind `ote` vivo en el catálogo", () => {
    expect(URL_KIND_BY_KEY.ote).toBeTruthy();
  });
});

describe('resolveUrlEntry: el cajón genérico de eventos', () => {
  // "Eventos" no dice a dónde lleva el clic, y `eventsUrl` es justo el cajón de "cualquier
  // otra plataforma": ocho fichas lo enseñaban para gdg.community.dev y ocho para CNCF.
  it('enseña el dominio en vez de la etiqueta genérica', () => {
    expect(resolveUrlEntry({ kind: 'eventsUrl', url: 'https://saraos.tech/@asc' }).label)
      .toBe('saraos.tech');
    expect(resolveUrlEntry({ url: 'https://gdg.community.dev/gdg-malaga/' }).label)
      .toBe('gdg.community.dev');
  });

  it('la etiqueta propia sigue mandando', () => {
    expect(resolveUrlEntry({ kind: 'eventsUrl', label: 'DevFest Zaragoza', url: 'https://x.dev' }).label)
      .toBe('DevFest Zaragoza');
  });

  // Un .ics no es una plataforma: su dominio ("calendar.google.com") describe quién lo aloja,
  // no dónde se consulta la agenda.
  it('un calendario sigue siendo "Eventos"', () => {
    expect(resolveUrlEntry({ url: 'https://calendar.google.com/calendar/ical/x/public/basic.ics' }).label)
      .toBe('communityModal.url.events');
  });

  it('las plataformas con clave propia no cambian', () => {
    expect(resolveUrlEntry({ url: 'https://www.meetup.com/malagamobile/' }).label)
      .toBe('communityModal.url.meetup');
  });
});
