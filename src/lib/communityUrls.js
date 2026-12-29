/**
 * Canales de una comunidad como pares (issue #478). La forma de una entrada está en
 * `schema.json`; aquí, por qué es así.
 *
 * `eventsUrl` era una clave única y en los GDG ya estaba ocupada por el Meetup, así que no
 * había dónde decir "y además organizan este encuentro anual, aquí".
 *
 * Tres decisiones que el código no explica solo:
 *
 * - **`kind` se omite cuando el dominio lo delata.** Se escribe cuando el dominio no puede
 *   decirlo —hay kinds que viven en cualquier dominio, y `ote` es un formato de feed, no un
 *   sitio— o cuando lo contradice. Sin eso, esos kinds serían indistinguibles entre sí.
 * - **`label` sólo cuando el nombre de la plataforma no es lo que hay que leer.** Es lo que
 *   permite que un grupo tenga su Meetup *y además* su encuentro anual con nombre propio.
 * - **El formato antiguo (objeto `{ clave: url }`) se sigue leyendo**: es lo que traen los
 *   issues abiertos antes del cambio y los borradores a medias en `localStorage`. La
 *   conversión es reversible, y hay un test que lo comprueba sobre el dataset entero: es lo
 *   que permitió migrar 510 fichas con un script en vez de a mano.
 */


/**
 * Los `kind` son exactamente las claves que tenía `urls` antes de la migración. Se conservan
 * porque son la información semántica que el dominio no da: que una URL sea el blog y otra el
 * foro no se deduce de `example.org`.
 *
 * `group` es lo que agrupa los enlaces en la ficha; `icon`, el de Font Awesome. `hintKey` es
 * opcional y solo lo usa el desplegable del formulario: lo llevan los kinds cuyo nombre a
 * secas no basta para elegir bien ("Eventos" al lado de Meetup, Eventbrite y Luma).
 */
export const URL_KINDS = [
  { kind: "web", labelKey: "communityModal.url.web", icon: "fas fa-globe", group: "community", hintKey: "contribution.urls.kindHint.web" },
  { kind: "linkAggregator", labelKey: "communityModal.url.linkAggregator", icon: "fas fa-link", group: "community", hintKey: "contribution.urls.kindHint.linkAggregator" },
  { kind: "github", labelKey: "communityModal.url.github", icon: "fab fa-github", group: "community" },
  { kind: "gitlab", labelKey: "communityModal.url.gitlab", icon: "fab fa-gitlab", group: "community" },
  // Un solo canal para los cinco "quiero sumarme" de `openTo` (voluntariado, coorganizar,
  // mentorías, sedes, patrocinio): quien publica cómo participar no hace cinco páginas, hace
  // una. Cinco kinds serían cinco campos opcionales que nadie rellena.
  { kind: "collaborate", labelKey: "communityModal.url.collaborate", icon: "fas fa-handshake-angle", group: "community", hintKey: "contribution.urls.kindHint.collaborate" },
  // Las plataformas concretas van **antes** que el genérico: con "Eventos" encabezando el
  // grupo, quien tiene un Meetup elegía el genérico por orden de aparición.
  { kind: "meetup", labelKey: "communityModal.url.meetup", icon: "fab fa-meetup", group: "events" },
  { kind: "eventbrite", labelKey: "communityModal.url.eventbrite", icon: "fas fa-ticket", group: "events" },
  { kind: "luma", labelKey: "communityModal.url.luma", icon: "fas fa-calendar-day", group: "events" },
  { kind: "eventsUrl", labelKey: "communityModal.url.events", icon: "fas fa-calendar-days", group: "events", hintKey: "contribution.urls.kindHint.eventsUrl" },
  { kind: "eventosWiki", labelKey: "communityModal.url.eventosWiki", icon: "fas fa-calendar-check", group: "events", hintKey: "contribution.urls.kindHint.eventosWiki" },
  { kind: "ote", labelKey: "communityModal.url.ote", icon: "fas fa-calendar-plus", group: "events", hintKey: "contribution.urls.kindHint.ote" },
  // La convocatoria de ponentes va en Eventos porque es ahí donde la busca quien quiere
  // hablar, aunque no sea un sitio donde la comunidad publique su agenda. Es la puerta
  // **permanente**: el CFP de una edición concreta viaja en el feed OTE, con su plazo.
  { kind: "cfp", labelKey: "communityModal.url.cfp", icon: "fas fa-bullhorn", group: "events", hintKey: "contribution.urls.kindHint.cfp" },
  { kind: "blog", labelKey: "communityModal.url.blog", icon: "fas fa-pen-nib", group: "content" },
  { kind: "rss", labelKey: "communityModal.url.rss", icon: "fas fa-rss", group: "content" },
  { kind: "forum", labelKey: "communityModal.url.forum", icon: "fas fa-comments", group: "content" },
  { kind: "mailingList", labelKey: "communityModal.url.mailingList", icon: "fas fa-envelope", group: "content", hintKey: "contribution.urls.kindHint.mailingList" },
  { kind: "discord", labelKey: "communityModal.url.discord", icon: "fab fa-discord", group: "chat" },
  { kind: "telegram", labelKey: "communityModal.url.telegram", icon: "fab fa-telegram", group: "chat" },
  { kind: "whatsapp", labelKey: "communityModal.url.whatsapp", icon: "fab fa-whatsapp", group: "chat" },
  { kind: "slack", labelKey: "communityModal.url.slack", icon: "fab fa-slack", group: "chat" },
  // Matrix no tiene icono de marca en Font Awesome: la almohadilla es como se nombra una
  // sala (`#sala:servidor`), que es lo que se reconoce de la plataforma.
  { kind: "matrix", labelKey: "communityModal.url.matrix", icon: "fas fa-hashtag", group: "chat", hintKey: "contribution.urls.kindHint.matrix" },
  { kind: "youtube", labelKey: "communityModal.url.youtube", icon: "fab fa-youtube", group: "social" },
  { kind: "linkedin", labelKey: "communityModal.url.linkedin", icon: "fab fa-linkedin", group: "social" },
  { kind: "twitter", labelKey: "communityModal.url.twitter", icon: "fab fa-x-twitter", group: "social" },
  { kind: "tiktok", labelKey: "communityModal.url.tiktok", icon: "fab fa-tiktok", group: "social" },
  { kind: "instagram", labelKey: "communityModal.url.instagram", icon: "fab fa-instagram", group: "social" },
  { kind: "facebook", labelKey: "communityModal.url.facebook", icon: "fab fa-facebook", group: "social" },
  { kind: "mastodon", labelKey: "communityModal.url.mastodon", icon: "fab fa-mastodon", group: "social" },
  { kind: "bluesky", labelKey: "communityModal.url.bluesky", icon: "fas fa-cloud", group: "social" },
  { kind: "twitch", labelKey: "communityModal.url.twitch", icon: "fab fa-twitch", group: "social" },
  { kind: "flickr", labelKey: "communityModal.url.flickr", icon: "fab fa-flickr", group: "social" },
];

/**
 * Las puertas concretas de `collaborate`, como opciones del desplegable.
 *
 * `collaborate` es **un** kind para los cinco "quiero sumarme" de `openTo`, porque quien
 * publica cómo participar no hace cinco páginas, hace una. Pero algunas sí: Gen AI Summit EU
 * tiene una página para colaboradores y otra para patrocinio, y dos entradas con el mismo
 * kind y sin etiqueta se pintan las dos igual —"Cómo participar"— llevando a sitios
 * distintos.
 *
 * Lo que se guarda es `purpose`, **no** una etiqueta: un `label` es texto libre, y el texto
 * libre no se traduce. Guardar "Patrocinio" dejaba esa palabra en castellano dentro de `/en/`
 * para siempre, que es justo lo que `shortDescriptionI18n` vino a arreglar en la descripción.
 * Con un id, cada locale pinta lo suyo. `label` sigue existiendo para lo que de verdad es un
 * nombre propio ("DevFest Zaragoza"), y manda sobre `purpose` si alguien escribe uno.
 *
 * **No son kinds nuevos**: el dato sigue siendo `kind: "collaborate"`, con `purpose` como
 * matiz. Separarlos en seis kinds haría que `resolveOpenToChannelGaps` pidiese un enlace por
 * casilla marcada, que es el formulario que regaña que esto evita desde el principio.
 *
 * Los ids son los de `openTo` a propósito: es la misma pregunta vista desde el otro lado
 * ("lo acepto" / "por dónde se solicita"), y `speakers` falta porque esa puerta ya tiene kind
 * propio (`cfp`).
 */
export const COLLABORATE_PURPOSES = [
  "volunteers",
  "sponsors",
  "co-organisers",
  "mentors",
  "venues",
  "collaborations",
];

export const COLLABORATE_VARIANTS = COLLABORATE_PURPOSES.map((purpose) => ({
  value: `collaborate:${purpose}`,
  kind: "collaborate",
  purpose,
  labelKey: `communityModal.url.collaborateVariant.${purpose}`,
  icon: "fas fa-handshake-angle",
  group: "community",
}));

export const COLLABORATE_PURPOSE_LABEL_KEY = (purpose) => `communityModal.url.collaborateVariant.${purpose}`;

/** La puerta que declara una entrada, o `null`. Solo `collaborate` la tiene. */
export function resolveUrlPurpose(entry) {
  if (!entry || typeof entry !== "object") return null;
  const purpose = typeof entry.purpose === "string" ? entry.purpose.trim() : "";
  if (!COLLABORATE_PURPOSES.includes(purpose)) return null;
  const kind = entry.kind || inferKindFromUrl(entry.url ?? "");
  return kind === "collaborate" ? purpose : null;
}

/**
 * Las plataformas que ofrece el desplegable del formulario.
 *
 * Es `URL_KINDS` menos el feed de eventos —desde #478 ese canal lo edita su tarjeta propia,
 * donde además se explica qué es OTE; ofrecerlo también aquí daría dos sitios para editar el
 * mismo campo, y dos sitios acaban con dos valores distintos— más las puertas concretas de
 * `collaborate`, que van **justo detrás del genérico**: el desplegable respeta el orden del
 * array dentro de cada grupo, y con las variantes sueltas al final nadie las relaciona con
 * "Cómo participar".
 *
 * `value` es la identidad de una opción, no su `kind`: seis de ellas comparten `collaborate`.
 */
export const URL_KIND_PICKER_OPTIONS = URL_KINDS
  .filter(({ kind }) => kind !== "ote")
  .flatMap((entry) => (
    entry.kind === "collaborate"
      ? [{ ...entry, value: entry.kind }, ...COLLABORATE_VARIANTS]
      : [{ ...entry, value: entry.kind }]
  ));

export const URL_KIND_BY_KEY = Object.fromEntries(URL_KINDS.map((k) => [k.kind, k]));

/** Orden de los grupos en la ficha. El icono y la etiqueta del grupo, aquí. */
export const URL_GROUPS = [
  { group: "community", labelKey: "communityModal.urlGroup.community", icon: "fas fa-globe" },
  { group: "events", labelKey: "communityModal.urlGroup.events", icon: "fas fa-calendar-days" },
  { group: "content", labelKey: "communityModal.urlGroup.content", icon: "fas fa-newspaper" },
  { group: "chat", labelKey: "communityModal.urlGroup.chat", icon: "fas fa-comments" },
  { group: "social", labelKey: "communityModal.urlGroup.social", icon: "fas fa-share-nodes" },
];

/** Grupo de quien llega sin `kind` reconocible: un enlace con etiqueta propia y nada más. */
export const FALLBACK_GROUP = "community";
export const FALLBACK_ICON = "fas fa-link";

/**
 * Dominio → `kind`. Solo entra aquí lo que el dominio identifica **sin ambigüedad**: si una
 * plataforma puede ser el blog de una comunidad y el foro de otra, no se infiere.
 *
 * Que una inferencia falte no pierde datos: la migración escribe el `kind` explícito cuando
 * el dominio no lo confirma. Lo que sí importa es no inferir de más.
 */
/**
 * Instancias de Mastodon reconocibles por el dominio.
 *
 * No es «los dominios de Mastodon» —no existe tal cosa, es una red de instancias—, es la lista
 * de las que aparecen en este directorio y en el fediverso técnico hispano. El prefijo
 * `mastodon.*` / `mstdn.*` entra porque es la convención con la que se nombra una instancia
 * propia. Fuera de esto, el `kind` lo dice una persona.
 */
const MASTODON_HOSTS = /^(mastodon\.[a-z0-9.-]+|mstdn\.[a-z0-9.-]+|floss\.social|fosstodon\.org|hachyderm\.io|techhub\.social|infosec\.exchange|social\.coop|mas\.to|masto\.es|hispagatos\.space|ioc\.exchange|hostux\.social|todon\.eu|kolektiva\.social)$/;

const DOMAIN_KINDS = [
  [/(^|\.)(twitter\.com|x\.com)$/, "twitter"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
  [/(^|\.)github\.(com|io)$/, "github"],
  [/(^|\.)gitlab\.(com|io)$/, "gitlab"],
  [/(^|\.)(discord\.gg|discord\.com|discordapp\.com)$/, "discord"],
  [/(^|\.)(t\.me|telegram\.me|telegram\.org)$/, "telegram"],
  [/(^|\.)whatsapp\.com$/, "whatsapp"],
  [/(^|\.)slack\.com$/, "slack"],
  // Matrix se reparte entre el enlace canónico (`matrix.to`), el servidor de referencia y el
  // cliente web de Element: los tres identifican la plataforma sin ambigüedad. Un servidor
  // propio (`matrix.example.org`) no, y por eso ahí el `kind` viaja explícito.
  [/(^|\.)(matrix\.to|matrix\.org|element\.io)$/, "matrix"],
  [/(^|\.)linkedin\.com$/, "linkedin"],
  [/(^|\.)tiktok\.com$/, "tiktok"],
  [/(^|\.)instagram\.com$/, "instagram"],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, "facebook"],
  [/(^|\.)bsky\.app$/, "bluesky"],
  [/(^|\.)twitch\.tv$/, "twitch"],
  [/(^|\.)flickr\.com$/, "flickr"],
  [/(^|\.)(linktr\.ee|linktree\.com|bio\.link|beacons\.ai)$/, "linkAggregator"],
  [/(^|\.)meetup\.com$/, "meetup"],
  [/(^|\.)eventbrite\.[a-z.]+$/, "eventbrite"],
  [/(^|\.)(lu\.ma|luma\.com)$/, "luma"],
  // `eventsUrl` queda como la plataforma de eventos genérica: donde la comunidad publica sus
  // convocatorias pero no es ninguna de las tres de arriba.
  [/(^|\.)(gdg\.community\.dev|community\.cncf\.io|sessionize\.com)$/, "eventsUrl"],
  [/(^|\.)eventos\.wiki$/, "eventosWiki"],
  [/(^|\.)groups\.google\.com$/, "mailingList"],
  // Mastodon vive en miles de instancias con dominio propio, así que **en general** no se
  // puede deducir y su `kind` viaja explícito. Lo que sí se reconoce es la lista de abajo:
  // instancias grandes y conocidas, donde acertar es seguro. Quien está en una pequeña
  // (`mastodon.midominio.org`) sigue eligiendo "Mastodon" en el desplegable.
  [MASTODON_HOSTS, "mastodon"],
  // `cfp` y `collaborate` no se infieren nunca, ni por dominio ni por path: un `forms.gle`
  // puede ser cualquier cosa y un `/participa` en el dominio propio no es un contrato. Lo
  // que los identifica es que alguien lo haya dicho.
];

export function hostnameOf(url) {
  if (typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** Un feed iCalendar es un calendario, aunque lo sirva una plataforma conocida. */
export function isCalendarUrl(url) {
  if (typeof url !== "string") return false;
  try {
    const parsed = new URL(url.trim());
    if (!/^https?:$/.test(parsed.protocol)) return false;
    return /\.ics$/i.test(parsed.pathname) ||
      (parsed.hostname.toLowerCase() === "api.luma.com" && parsed.pathname === "/ics/get");
  } catch {
    return false;
  }
}

/**
 * `kind` que el dominio delata, o `null`. Mastodon se queda fuera a propósito: vive en miles
 * de instancias con dominio propio, así que su `kind` no se puede deducir y siempre viaja
 * explícito.
 */
export function inferKindFromUrl(url) {
  if (isCalendarUrl(url)) return "eventsUrl";
  const hostname = hostnameOf(url);
  if (!hostname) return null;
  for (const [pattern, kind] of DOMAIN_KINDS) {
    if (pattern.test(hostname)) return kind;
  }
  return null;
}

/**
 * ¿Hay un canal de este `kind` entre las entradas?
 *
 * Mira el `kind` explícito y, cuando falta, lo que delata el dominio: una entrada sin `kind`
 * no es una entrada sin clasificar, así que buscar solo por la clave deja fuera la mitad de
 * los casos.
 */
export function hasUrlKind(urls, kind) {
  return toUrlEntries(urls).some((entry) => (entry.kind || inferKindFromUrl(entry.url)) === kind);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Normaliza `urls` a array de entradas, acepte el formato que acepte.
 *
 * Es el único sitio que sabe que existió el formato de objeto: el resto del código recibe
 * siempre entradas. Descarta lo que no tenga URL en vez de romper, porque esto corre también
 * sobre lo que llega de un issue de GitHub.
 */
export function toUrlEntries(urls) {
  if (!urls) return [];

  if (Array.isArray(urls)) {
    return urls
      .map((entry) => {
        if (isNonEmptyString(entry)) return { url: entry.trim() };
        if (!entry || typeof entry !== "object") return null;
        if (!isNonEmptyString(entry.url)) return null;
        const normalized = { url: entry.url.trim() };
        const kind = isNonEmptyString(entry.kind) ? entry.kind.trim() : null;
        // El kind redundante se cae venga como venga la entrada: si el dominio ya lo dice,
        // escribirlo deja dos formas de representar lo mismo en el dataset. La inferencia
        // crece con el tiempo (Meetup y Luma llegaron después), así que esto se recalcula.
        if (kind && URL_KIND_BY_KEY[kind] && inferKindFromUrl(normalized.url) !== kind) {
          normalized.kind = kind;
        }
        if (isNonEmptyString(entry.label)) normalized.label = entry.label.trim();
        // `purpose` solo significa algo en `collaborate`, y por eso se valida contra el kind
        // ya resuelto (explícito o inferido) en vez de copiarse tal cual.
        const purpose = resolveUrlPurpose({ ...entry, kind: normalized.kind ?? kind, url: normalized.url });
        if (purpose) normalized.purpose = purpose;
        return normalized;
      })
      .filter(Boolean);
  }

  if (typeof urls !== "object") return [];

  return Object.entries(urls)
    .filter(([kind, url]) => URL_KIND_BY_KEY[kind] && isNonEmptyString(url))
    .map(([kind, url]) => {
      const trimmed = url.trim();
      // El `kind` se omite cuando el dominio lo dice: es lo que hace que la ficha migrada no
      // repita "twitter" al lado de una URL de x.com.
      return inferKindFromUrl(trimmed) === kind ? { url: trimmed } : { kind, url: trimmed };
    });
}

/**
 * Entradas → objeto `{ clave: url }` del formato antiguo.
 *
 * Existe por dos motivos: los consumidores que solo quieren "¿cuál es el Telegram?" siguen
 * preguntándolo igual, y es la mitad de ida y vuelta que demuestra que la migración no pierde
 * nada. Es **lossy por construcción** cuando hay dos entradas del mismo `kind` (el Meetup y
 * el DevFest de un GDG): gana la primera, que es la que estaba antes de la migración.
 */
export function toLegacyUrlMap(urls) {
  const map = {};
  for (const entry of toUrlEntries(urls)) {
    const kind = entry.kind || inferKindFromUrl(entry.url);
    if (!kind || !URL_KIND_BY_KEY[kind]) continue;
    if (map[kind]) continue;
    map[kind] = entry.url;
  }
  return map;
}

/**
 * Entrada → lo que hay que pintar. `translate` es la `t` de i18next; sin ella devuelve la
 * clave, que es lo que hacen los scripts de Node (no tienen i18n y solo quieren el `kind`).
 */
export function resolveUrlEntry(entry, translate) {
  const url = typeof entry === "string" ? entry : entry?.url;
  const explicitLabel = typeof entry === "object" && isNonEmptyString(entry?.label)
    ? entry.label.trim()
    : null;
  const kind = (typeof entry === "object" && entry?.kind) || inferKindFromUrl(url);
  // La puerta concreta de "Cómo participar" (patrocinio, voluntariado…). Se traduce, al
  // contrario que `label`, que es un nombre propio y viaja tal cual.
  const purpose = resolveUrlPurpose(typeof entry === "object" ? { ...entry, url, kind } : null);
  const known = kind ? URL_KIND_BY_KEY[kind] : null;
  const t = typeof translate === "function" ? translate : (key) => key;

  // `eventsUrl` es el cajón de "cualquier otra plataforma de eventos", así que su etiqueta
  // genérica no dice **dónde** lleva el clic: ocho fichas enseñaban "Eventos" para
  // gdg.community.dev, otras ocho para community.cncf.io y una para saraos.tech. El dominio
  // sí lo dice, y es el mismo criterio que ya se aplica a un canal sin `kind` conocido.
  const usesHostname = kind === "eventsUrl" && !explicitLabel && !isCalendarUrl(url);

  return {
    url,
    kind: known ? kind : null,
    // La etiqueta propia manda sobre la de la plataforma: quien escribe "DevFest Zaragoza"
    // quiere leer eso, no "Eventos".
    label: explicitLabel
      || (purpose ? t(COLLABORATE_PURPOSE_LABEL_KEY(purpose)) : null)
      || (usesHostname ? hostnameOf(url) || t(known.labelKey) : null)
      || (known ? t(known.labelKey) : hostnameOf(url) || url),
    icon: known ? known.icon : FALLBACK_ICON,
    group: known ? known.group : FALLBACK_GROUP,
    purpose,
    hasCustomLabel: Boolean(explicitLabel),
  };
}

/** Entradas agrupadas en el orden de `URL_GROUPS`, sin los grupos vacíos. */
export function groupUrlEntries(urls, translate) {
  const resolved = toUrlEntries(urls).map((entry) => resolveUrlEntry(entry, translate));
  return URL_GROUPS.map(({ group, labelKey, icon }) => ({
    group,
    labelKey,
    icon,
    entries: resolved.filter((entry) => entry.group === group),
  })).filter(({ entries }) => entries.length > 0);
}

/**
 * Los mismos grupos, con los vacíos de vuelta y en el orden de `URL_GROUPS`.
 *
 * Lo necesita quien tenga que pintar algo en un grupo sin canales: la ficha mete la URL
 * principal en el grupo "Comunidad" cuando no está ya entre los canales, y con los grupos
 * vacíos filtrados ese enlace no se pintaba en ninguna parte (LechazoConf: su web no salía).
 */
export function withEmptyUrlGroups(groups = []) {
  const byKey = new Map(groups.map((group) => [group.group, group]));
  return URL_GROUPS.map(({ group, labelKey, icon }) => (
    byKey.get(group) ?? { group, labelKey, icon, entries: [] }
  ));
}

/**
 * Qué pinta la ficha de un grupo de canales.
 *
 * Con un solo canal **no hay desplegable**: abrirlo para elegir la única opción son dos clics
 * para llegar al mismo sitio (LechazoConf → Chat → Telegram). Y entonces lo que se enseña es
 * la etiqueta del canal, no la del grupo: lo que importa es a dónde lleva el clic
 * ("Telegram"), no en qué cajón lo hemos guardado ("Chat").
 *
 * `fallbackItem` es la URL principal cuando no aparece ya entre los canales: viaja aquí para
 * que cuente al decidir si el grupo tiene uno o varios.
 */
export function resolveUrlGroupDisplay({
  entries = [],
  fallbackItem = null,
  groupLabel = "",
  groupIcon = FALLBACK_ICON,
} = {}) {
  const items = fallbackItem ? [...entries, fallbackItem] : [...entries];
  const isDirect = items.length === 1;

  return {
    items,
    isDirect,
    label: isDirect ? items[0].label : groupLabel,
    icon: isDirect ? items[0].icon : groupIcon,
  };
}

/**
 * Reparte las entradas en lo que el formulario sabe editar y lo que tiene que **conservar
 * tal cual**.
 *
 * El formulario trabaja con un campo por plataforma (`urls.telegram`), que es una casilla por
 * `kind`. Con pares eso ya no cubre todo: una ficha puede traer dos `eventsUrl` (el Meetup del
 * grupo y su encuentro anual con etiqueta propia), y si la edición solo devolviese el mapa por
 * clave, la segunda desaparecería sin que nadie se diese cuenta. Eso es exactamente la pérdida
 * de datos que esta migración tiene que evitar, así que lo que no cabe en una casilla viaja
 * aparte y se vuelve a pegar al construir el payload.
 *
 * - `primary`: la primera entrada de cada `kind` conocido y sin etiqueta propia.
 * - `extras`: todo lo demás (kind repetido, etiqueta propia, o sin kind reconocible).
 */
export function splitDraftUrls(urls) {
  const primary = {};
  const extras = [];

  for (const entry of toUrlEntries(urls)) {
    const kind = entry.kind || inferKindFromUrl(entry.url);
    const fitsASlot = kind && URL_KIND_BY_KEY[kind] && !entry.label && !primary[kind];
    if (fitsASlot) {
      primary[kind] = entry.url;
    } else {
      extras.push(entry);
    }
  }

  return { primary, extras };
}

/**
 * La vuelta de `splitDraftUrls`: mapa por clave + extras → entradas.
 *
 * Los extras van **detrás** para que el orden de las casillas del formulario siga mandando en
 * la ficha, y se descartan los que hayan vuelto a aparecer como campo del formulario: si
 * alguien pega la URL del encuentro anual en la casilla de eventos, no puede acabar dos veces.
 */
export function mergeDraftUrls(primary, extras = []) {
  const entries = toUrlEntries(primary);
  const taken = new Set(entries.map((entry) => entry.url.trim().toLowerCase()));

  for (const extra of toUrlEntries(extras)) {
    const key = extra.url.trim().toLowerCase();
    if (taken.has(key)) continue;
    taken.add(key);
    entries.push(extra);
  }

  return entries;
}

/**
 * Qué guardar cuando alguien escribe en el campo "¿qué es?" de una fila del formulario.
 *
 * Es el único control que decide entre `kind` y `label`, y equivocarse aquí no da un error:
 * da una ficha que parece correcta y en la que el feed de eventos ha dejado de detectarse.
 * De ahí que sea una función pura con test en vez de lógica dentro del componente.
 *
 * - Texto vacío → se quitan los dos. La fila vuelve a depender solo del dominio.
 * - Texto que **coincide con una plataforma conocida** (por su nombre traducido o por el id)
 *   → `kind`. Y se omite si el dominio ya decía eso mismo, para no escribir lo redundante.
 *   Esto es lo que permite elegir `web`, `ote`, `blog`, `rss`, `forum` y `mastodon`, que no
 *   se pueden inferir nunca.
 * - Texto que coincide con una **puerta concreta de `collaborate`** (ver
 *   `COLLABORATE_VARIANTS`) → `kind` **y** `purpose`. Es lo que distingue "Patrocinio" de
 *   "Colaborar" cuando la ficha tiene las dos páginas, y va en `purpose` y no en `label`
 *   porque un id se traduce y un texto libre no. La opción lo trae puesto: el componente no
 *   decide nada.
 * - Cualquier otro texto → `label`, el nombre que hay que leer en la ficha. Y entonces
 *   `purpose` se va: quien escribe un nombre propio ya ha dicho lo que hay que leer.
 *
 * `undefined` significa "quita esta clave", no "guarda undefined": quien aplica el patch
 * borra las claves que llegan así.
 */
export function resolveKindOrLabelInput({ text, url, kindLabels = [] } = {}) {
  const trimmed = typeof text === "string" ? text.trim() : "";

  if (!trimmed) {
    return { kind: undefined, label: undefined, purpose: undefined };
  }

  const matched = kindLabels.find(
    (option) =>
      option.kind === trimmed ||
      (typeof option.label === "string" && option.label.toLowerCase() === trimmed.toLowerCase()),
  );

  if (matched) {
    return {
      kind: inferKindFromUrl(url) === matched.kind ? undefined : matched.kind,
      label: undefined,
      purpose: COLLABORATE_PURPOSES.includes(matched.purpose) ? matched.purpose : undefined,
    };
  }

  return { label: trimmed, purpose: undefined };
}

/**
 * Identidad local de una fila del formulario.
 *
 * Mientras alguien teclea, la URL cambia en cada pulsación, así que no sirve de clave de
 * React ni para decir "quita esta fila". `toUrlEntries` filtra a `{ url, kind, label }` al
 * construir el payload, así que `_rowId` nunca llega al fichero de la comunidad.
 *
 * Vive aquí y no en el componente porque **todos** los caminos que siembran el borrador
 * tienen que pasar por él. Cuando `getCommunityDraft` no lo hacía, editar una ficha dejaba
 * todas las filas con `_rowId: undefined`, y darle a quitar en una borraba las demás.
 */
let urlRowSeq = 0;

export function makeUrlRow(entry = {}) {
  urlRowSeq += 1;
  return { ...entry, _rowId: `url-row-${urlRowSeq}` };
}

export function toUrlRows(urls) {
  return toUrlEntries(urls).map((entry) => makeUrlRow(entry));
}

/**
 * ¿Es esta fila el canal del feed de eventos (OTE)?
 *
 * Mira el `kind` explícito y, como el resto del módulo, lo que delataría el dominio: hoy
 * ningún dominio infiere `ote` (un feed se publica donde quiera la comunidad), pero buscar
 * solo por la clave es justo lo que dejó canales fuera cuando llegó Meetup.
 */
export function isOteRow(row) {
  if (!row) return false;
  return (row.kind || inferKindFromUrl(row.url ?? "")) === "ote";
}

/**
 * Los feeds de eventos de la ficha, en el orden en que los declara.
 *
 * Son varios a propósito: una comunidad puede tener la agenda de su organización en un sitio
 * y el feed de una edición concreta en otro (DevBcn). Cuál se enseña lo decide el contenido
 * al abrir la ficha (`selectActiveFeedIndex`), no el orden.
 */
export function getOteFeedUrls(urls) {
  return toUrlEntries(urls)
    .filter((entry) => isOteRow(entry))
    .map((entry) => entry.url.trim())
    .filter(Boolean);
}

/**
 * La fila del feed que edita su tarjeta propia, o `null`.
 *
 * Es **la primera**: la tarjeta es un campo único, así que si alguien llega con dos feeds
 * (de un issue antiguo o de un borrador a medias) la segunda se queda donde está en vez de
 * desaparecer sin que nadie se entere.
 */
export function findOteRow(rows = []) {
  return rows.find((row) => isOteRow(row)) ?? null;
}

/**
 * Qué pinta la tarjeta del feed de eventos: sus campos y cuál de las dos caras toca.
 *
 * **Son varios campos, no uno.** Una comunidad puede publicar la agenda de su organización en
 * un sitio y el feed de una edición concreta en otro: DevBcn tiene el de eventos.wiki, que se
 * regenera a diario y viene vacío, y el de su edición de 2027 con el CFP abierto. Con un solo
 * campo el segundo no se podía ni declarar desde el formulario.
 *
 * Siempre hay al menos una fila, con `rowId: null` cuando aún no existe en el borrador: es el
 * campo vacío que invita a quien no tiene feed.
 *
 * `hasFeed` no es "el campo tiene texto": mientras se escribe la URL, la cara de
 * "ya publicáis" prometería que el directorio va a leer un feed que todavía no existe. Se
 * decide aquí y no en el componente porque es la línea entre vender OTE a quien no lo tiene
 * y no darle la lata a quien ya lo publica.
 */
export function resolveOteFieldsState(rows = []) {
  const feeds = (Array.isArray(rows) ? rows : [])
    .filter((row) => isOteRow(row))
    .map((row) => ({ rowId: row._rowId ?? null, value: row.url ?? "" }));

  const fields = feeds.length > 0 ? feeds : [{ rowId: null, value: "" }];

  return { feeds: fields, hasFeed: fields.some(({ value }) => value.trim()) };
}

/**
 * Cuántos canales se pintan sueltos antes de agrupar el excedente.
 *
 * Las fichas reales traen entre 4 y 9 canales, así que el corte casi nunca llega a aplicarse:
 * está para que una ficha con quince redes no convierta la sección en un muro de chips.
 */
export const URL_CHIP_LIMIT = 10;

/**
 * Los canales de la ficha como una lista plana, no como grupos desplegables.
 *
 * Los grupos existían para ahorrar sitio, y lo cobraban en afordancia: en la misma rejilla
 * convivían botones que navegan fuera y botones que abren un panel, distinguidos sólo por un
 * chevron de 8px, y llegar a Discord costaba dos clics. Aplanado hay un solo tipo de control,
 * todo está a un clic y Ctrl+F encuentra "Discord".
 *
 * Lo que se conserva de los grupos es el **orden** (Comunidad, eventos, contenido, chat,
 * redes) y la regla de que la URL principal entra como un canal más del grupo "Comunidad"
 * cuando no aparece ya entre las entradas — sin eso, LechazoConf se quedaba sin su web.
 * Aquí va **primero**: es el enlace que identifica a la comunidad.
 */
export function flattenUrlGroups({ groups = [], fallbackItem = null, limit = URL_CHIP_LIMIT } = {}) {
  const items = [];
  for (const { group, entries = [] } of groups) {
    if (fallbackItem && group === FALLBACK_GROUP) items.push({ ...fallbackItem, group });
    for (const entry of entries) items.push({ ...entry, group });
  }
  if (items.length <= limit) return { visible: items, hidden: [] };
  // Se deja hueco para el propio "+N": si no, cortar en el límite enseña un control de más.
  return { visible: items.slice(0, limit - 1), hidden: items.slice(limit - 1) };
}

/**
 * Qué título lleva el grupo de canales de la sección de eventos.
 *
 * "Agenda disponible en" es exacto para un Meetup o un eventos.wiki, y falso para un CFP: una
 * convocatoria de ponencias no es un sitio donde se publique la agenda. Cae en ese grupo porque
 * en la taxonomía `cfp` tiene `group: "events"`, no porque sea lo mismo.
 *
 * Tampoco vale sacarlo de ahí: el canal `cfp` es la **puerta permanente** —siempre abierta, sin
 * fecha— y es distinto de la convocatoria de una edición concreta, que la publica el feed con su
 * plazo y la pinta la tarjeta del evento. Son dos cosas, y las dos tienen que estar.
 *
 * Así que el título se adapta, y sólo cuando hace falta: con CFP nombra las dos cosas, sin él
 * sigue diciendo lo concreto de siempre en vez de un genérico que no dice nada.
 */
export function resolveEventsChannelsLabelKey(entries = []) {
  const hasCfp = entries.some((entry) => entry?.kind === "cfp");
  return hasCfp ? "communityModal.eventsChannelsWithCfp" : "communityModal.eventsChannels";
}

/**
 * ¿La ficha dice en alguna parte dónde se anuncian sus eventos?
 *
 * Cualquier canal del grupo "events" vale: un feed OTE, un Meetup, eventos.wiki, Luma,
 * Eventbrite o una página de eventos propia. Lo que se comprueba es **si hay una vía**, no
 * cuál: exigir específicamente un feed OTE convertiría esto en un aviso que sale en 3 de cada
 * 4 fichas activas, y un aviso que sale casi siempre esconde los que sí se van a atender.
 */
export function hasEventsChannel(urls, translate = (key) => key) {
  return toUrlEntries(urls)
    .map((entry) => resolveUrlEntry(entry, translate))
    .some((entry) => entry.group === "events");
}

/**
 * ¿Se le puede pedir a esta comunidad que diga dónde anuncia sus eventos?
 *
 * No a las paradas ni a las fusionadas —no organizan nada y no hay a quién pedírselo, igual
 * que `requiresBranding` con el logo— ni a los paraguas, cuya actividad la organizan sus
 * comunidades, igual que ya ocurre con las sedes.
 */
export function requiresEventsChannel(community = {}) {
  if (community.status === "inactive" || community.status === "merged") return false;
  return community.communityType !== "umbrella-org";
}
