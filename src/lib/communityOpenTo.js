import { inferKindFromUrl, resolveUrlPurpose, toUrlEntries } from './communityUrls.js';

/** Disponibilidad declarada, nunca inferida. Vacío o ausente significa «sin información». */
export const OPEN_TO_OPTIONS = [
  'speakers', 'co-organisers', 'mentors', 'volunteers', 'venues', 'collaborations', 'sponsors',
];

export function normalizeOpenTo(value) {
  if (!Array.isArray(value)) return [];
  return OPEN_TO_OPTIONS.filter((option) => value.includes(option));
}

export function validateOpenTo(value) {
  if (value === undefined) return null;
  if (!Array.isArray(value)) return 'openTo debe ser un array.';
  if (value.some((item) => !OPEN_TO_OPTIONS.includes(item))) {
    return `openTo solo admite: ${OPEN_TO_OPTIONS.join(', ')}.`;
  }
  if (new Set(value).size !== value.length) return 'openTo no admite valores duplicados.';
  return null;
}

/** Disponibilidad en todo el directorio visible, independiente de los filtros activos. */
export function availableOpenToOptions(communities) {
  const declared = new Set(communities
    .filter((community) => community.hidden !== true)
    .flatMap((community) => normalizeOpenTo(community.openTo)));
  return OPEN_TO_OPTIONS.filter((option) => declared.has(option));
}

/** Cuenta declaraciones explícitas una vez por comunidad; no incluye fichas ocultas. */
export function countOpenToOptions(communities) {
  const counts = Object.fromEntries(OPEN_TO_OPTIONS.map(option => [option, 0]));
  for (const community of communities) {
    if (community.hidden === true) continue;
    for (const option of normalizeOpenTo(community.openTo)) counts[option] += 1;
  }
  return counts;
}

/**
 * El canal que responde "¿y cómo me apunto?" para cada cosa que `openTo` declara.
 *
 * Marcar "aceptamos voluntariado" sin decir por dónde es una promesa sin puerta, y hoy le
 * pasa a la mitad del directorio: 219 de las 414 activas no publican ni correo ni grupo de
 * chat, así que lo único que queda es un DM de Instagram.
 *
 * Son **dos** canales, no siete. Lo que separa a `speakers` del resto no es que tenga
 * plataformas (Sessionize, saraos): es que es un **trámite** —propuesta asíncrona, con plazo
 * y selección—, mientras que sumarse como voluntaria o a coorganizar es una conversación, y
 * una conversación no tiene URL de solicitud: tiene un canal. Los otros cinco comparten
 * `collaborate` porque comparten destino.
 */
export const OPEN_TO_CHANNEL_KIND = {
  speakers: 'cfp',
  volunteers: 'collaborate',
  'co-organisers': 'collaborate',
  mentors: 'collaborate',
  venues: 'collaborate',
  sponsors: 'collaborate',
  collaborations: 'collaborate',
};

/** Orden en el que se sugieren los canales; `cfp` primero por ser el más accionable. */
const CHANNEL_KIND_ORDER = ['cfp', 'collaborate'];

/**
 * Canales de contacto directo: donde alguien puede preguntar y esperar respuesta.
 *
 * Las redes sociales **no** están. Un DM de Instagram es por donde se acaba preguntando
 * cuando no hay nada mejor, no una puerta que la comunidad haya abierto a propósito; contarlo
 * como contacto haría que el aviso no saltara nunca y el hueco seguiría invisible.
 */
export const DIRECT_CONTACT_KINDS = ['telegram', 'discord', 'whatsapp', 'slack', 'forum', 'mailingList'];

/**
 * Los `kind` presentes en `urls`, venga como venga.
 *
 * Cuenta una fila cuyo `kind` esté declarado **aunque la URL esté vacía**: en el formulario,
 * la fila recién creada por el aviso es la respuesta al aviso, y seguir dando la lata
 * mientras se teclea la URL es dar la lata por haber hecho caso.
 */
function declaredKinds(urls) {
  const rows = Array.isArray(urls) ? urls : toUrlEntries(urls);
  const kinds = new Set();
  for (const row of rows) {
    const isEntry = row && typeof row === 'object';
    const explicit = isEntry && typeof row.kind === 'string' ? row.kind.trim() : '';
    const url = isEntry ? row.url : row;
    const kind = explicit || inferKindFromUrl(url);
    if (kind) kinds.add(kind);
  }
  return kinds;
}

/**
 * Qué canal falta para lo que la ficha declara, agrupado por canal.
 *
 * Devuelve `[{ kind, options }]` y `[]` cuando no falta nada. Agrupado porque el formulario
 * enseña **un** aviso: siete casillas con un aviso cada una son un formulario que regaña.
 */
export function resolveOpenToChannelGaps({ openTo = [], urls = [] } = {}) {
  const declared = normalizeOpenTo(openTo);
  if (declared.length === 0) return [];

  const present = declaredKinds(urls);
  const byKind = new Map();
  for (const option of declared) {
    const kind = OPEN_TO_CHANNEL_KIND[option];
    if (!kind || present.has(kind)) continue;
    if (!byKind.has(kind)) byKind.set(kind, []);
    byKind.get(kind).push(option);
  }

  return CHANNEL_KIND_ORDER
    .filter((kind) => byKind.has(kind))
    .map((kind) => ({ kind, options: byKind.get(kind) }));
}

/**
 * Qué pregunta hace el formulario cuando alguien marca "ponentes" y no hay canal `cfp`.
 *
 * El enlace de `cfp` es la puerta **permanente**, y en una conferencia eso casi nunca existe:
 * la convocatoria se abre por edición, con su plazo, y eso lo publica el feed de eventos. Con
 * la pregunta genérica ("¿tenéis un sitio donde se proponen charlas?") la respuesta honesta es
 * que sí, y lo que se acaba pegando es el CFP de la edición en curso, que caduca sin que nadie
 * se entere: es justo lo que `resolveCfpState` oculta en la ficha para no mandar a nadie a un
 * plazo vencido.
 *
 * Así que no se adivina: **se nombran los dos casos**. Con feed ya se hacía; lo que faltaba
 * era hacerlo también cuando la ficha es una conferencia y todavía no lo tiene, que es
 * exactamente cuando la otra vía hay que explicarla, no darla por sabida.
 */
export function resolveCfpPromptKey({ communityType = '', hasOteFeed = false } = {}) {
  if (hasOteFeed) return 'cfpWithFeed';
  return communityType === 'conference' ? 'cfpConference' : 'cfp';
}

/**
 * Los canales accionables de la ficha para lo que declara en `openTo`.
 *
 * No es uno por opción: los cinco "quiero sumarme" comparten `collaborate`, así que un enlace
 * por badge llevaría cinco veces a la misma URL y el clic mentiría sobre su especificidad.
 *
 * Existe porque el enlace está enterrado en el desplegable de un grupo de canales, bajo el
 * nombre del cajón ("Comunidad", "Eventos") y no del destino. Es lo accionable para quien
 * está leyendo **esta** ficha, así que se saca aparte; los badges siguen filtrando el
 * directorio, como los otros siete del modal.
 *
 * Lo que decide cuántos salen es la **etiqueta**, no el `kind`. Una comunidad puede publicar
 * una puerta por cosa —Gen AI Summit EU tiene una página para colaboradores y otra para
 * patrocinio, las dos `collaborate`—, y entonces son destinos distintos y tienen que estar
 * los dos: enseñar solo el primero esconde la mitad de lo que esa ficha ofrece. Lo que no
 * puede haber es **dos del mismo `kind` sin nada que las nombre** —ni `purpose` ni `label`—:
 * ahí se pintarían las dos como "Cómo participar", y entonces gana la primera, igual que en
 * `toLegacyUrlMap`.
 *
 * Ni `label` ni `purpose` se traducen aquí: viajan en crudo y el texto lo pone la ficha, que
 * es la que tiene i18n. `purpose` es la puerta concreta elegida en el desplegable (un id que
 * cada locale pinta a su manera) y `label` el nombre propio que alguien haya escrito; manda
 * el segundo, como en `resolveUrlEntry`.
 */
export function resolveOpenToChannelLinks({ openTo = [], urls = [] } = {}) {
  const declared = normalizeOpenTo(openTo);
  if (declared.length === 0) return [];

  const wanted = new Set(declared.map((option) => OPEN_TO_CHANNEL_KIND[option]).filter(Boolean));
  const links = [];
  const seenUrls = new Set();
  const unlabelled = new Set();

  for (const entry of toUrlEntries(urls)) {
    const kind = entry.kind || inferKindFromUrl(entry.url);
    if (!kind || !wanted.has(kind)) continue;

    const key = entry.url.trim().toLowerCase();
    if (seenUrls.has(key)) continue;

    const label = typeof entry.label === 'string' && entry.label.trim() ? entry.label.trim() : null;
    const purpose = resolveUrlPurpose({ ...entry, kind });
    if (!label && !purpose) {
      if (unlabelled.has(kind)) continue;
      unlabelled.add(kind);
    }

    seenUrls.add(key);
    links.push({ kind, url: entry.url, label, purpose });
  }

  return CHANNEL_KIND_ORDER.flatMap((kind) => links.filter((link) => link.kind === kind));
}

/**
 * ¿La ficha declara disponibilidad sin publicar **ninguna** forma de contactar?
 *
 * Es lo que la ficha dice en voz alta, igual que `resolveMissingLocationReason` con
 * `locations: []`: un hueco invisible no lo arregla nadie, y afirmar que aceptan voluntariado
 * sin decir por dónde hace perder el tiempo a quien se lo cree. No basta con que falte el
 * canal específico —un correo o un Telegram sirven para preguntar—, así que esto solo salta
 * cuando no hay absolutamente nada.
 */
export function hasOpenToContactGap({ openTo = [], urls = [], contactInfo = '' } = {}) {
  if (normalizeOpenTo(openTo).length === 0) return false;
  if (typeof contactInfo === 'string' && contactInfo.trim()) return false;

  const present = declaredKinds(urls);
  if (present.has('cfp') || present.has('collaborate')) return false;
  return !DIRECT_CONTACT_KINDS.some((kind) => present.has(kind));
}
