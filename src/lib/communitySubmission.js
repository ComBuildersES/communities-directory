import { normalizeOpenTo } from "./communityOpenTo.js";
import { getCommunityReviewDate, isCommunitySort } from "./communityCardQuality.js";
import { normalizeCommunityLangs } from "./communityLanguages.js";
import { DESCRIPTION_I18N_KEY, normalizeDescriptionTranslations } from "./localizedText.js";
import { MERGED_STATUS } from "./mergedCommunities.js";
import { normalizeOrganizedBy } from "./organizedCommunities.js";
import { URL_KINDS, mergeDraftUrls, toUrlEntries, toUrlRows } from "./communityUrls.js";
import {
  fromLocationRows,
  isMappableLocationName,
  normalizeLocationKey,
  provinceIdsFromLocationRows,
  toLocationRows,
} from "./communityLocations.js";

const GITHUB_NEW_ISSUE_URL = "https://github.com/ComBuildersES/communities-directory/issues/new";
export const COMMUNITY_BUILDERS_EMAIL = "communitybuilders.es@gmail.com";

/**
 * `merged` = la comunidad dejó de existir por separado porque se fusionó con otras. No es lo
 * mismo que `inactive` (parada, pero sigue siendo ella): exige `mergedIntoId` apuntando a la
 * comunidad en la que continúa. Ver `src/lib/mergedCommunities.js`.
 */
export const COMMUNITY_STATUS_OPTIONS = ["active", "inactive", "unknown", "merged"];
/**
 * `hackathon` cubre la familia de encuentros recurrentes en los que la gente construye algo
 * junta (hackathones, game jams, datatones, CTF). Es un valor del eje del **formato**, igual
 * que `conference`: lo que se da de alta es la serie con marca y canales propios, nunca una
 * edición concreta (issue #477). Si la organiza una comunidad del directorio, el vínculo va
 * en `organizedBy` (#475).
 */
export const COMMUNITY_TYPE_OPTIONS = [
  "tech-meetup",
  "conference",
  "hackathon",
  "umbrella-org",
  "hacklab",
  "collaborative-group",
  "meta-community",
  "mutual-aid",
];
export const EVENT_FORMAT_OPTIONS = ["in-person", "online", "hybrid", "unknown"];
/**
 * Ámbito geográfico al que la comunidad da servicio (issue #402). Es independiente de
 * `locations`: una comunidad puede celebrar sus eventos en Madrid y dar apoyo a nivel
 * nacional (p. ej. Women4TT).
 */
export const GEOGRAPHIC_SCOPE_OPTIONS = [
  "unknown",
  "local",
  "provincial",
  "regional",
  "national",
  "international",
];
export const EVENT_FORMATS_WITH_LOCATION = ["in-person", "hybrid"];
export const SHORT_DESCRIPTION_MAX_LENGTH = 280;

/**
 * Las plataformas que el alta asistida puede devolver. **Se deriva de `URL_KINDS`**: tenerla
 * a mano se desincronizó en cuanto Meetup, Eventbrite y Luma pasaron a tener clave propia, y
 * el resultado fue que la IA proponía una URL de Meetup siguiendo el esquema y el formulario
 * la tiraba en silencio.
 */
export const URL_PLATFORM_OPTIONS = URL_KINDS.map(({ kind }) => ({ key: kind }));

export const COMMUNITY_ISSUE_MODES = {
  CREATE: "create",
  EDIT: "edit",
  DELETE: "delete",
};

const CONTRIBUTION_MODE_PARAM = "contribute";
const EDIT_PARAM = "edit";
const COMMUNITY_PARAM = "community";
const PROPOSAL_PARAM = "proposal";
const CONTRIBUTION_DRAFT_STORAGE_PREFIX = "community-directory-contribution-draft";
const DIRECTORY_FILTER_KEYS = [
  "status",
  "communityType",
  "eventFormat",
  "geographicScope",
  "langs",
  "tags",
  "tagMatch",
  "targetAudience",
  "audienceMatch",
  "openTo",
  "name",
  "nameQuery",
  "parentId",
  "humanValidated",
  "cbMembers",
  "id",
  // Derivados al cargar los datos (src/lib/directoryStats.js): son los filtros a los que
  // lleva cada barra del panel de estadísticas, y también se pueden usar en el directorio.
  "provinces",
  "regions",
  "tagFamilies",
  "channels",
  "eventPlatforms",
  "signupPlatforms",
  "oteHosting",
  "directContact",
];
export const FILTER_KEY_SHORT = {
  status: "s",
  communityType: "ct",
  eventFormat: "ef",
  geographicScope: "gs",
  langs: "langs",
  tags: "t",
  tagMatch: "tm",
  targetAudience: "ta",
  audienceMatch: "am",
  openTo: "ot",
  name: "n",
  nameQuery: "q",
  parentId: "p",
  // `hv=true` = solo fichas que ha revisado una persona. Es también el enlace que usa un
  // responsable provincial para listar lo que le queda por revisar: `?hv=false`.
  humanValidated: "hv",
  // `cb=<handle>` = las comunidades que mantiene esa persona de Community Builders. Es el
  // enlace que se le pasa a quien quieres que repase lo suyo (src/lib/cbMembers.js).
  cbMembers: "cb",
  // `ids=33,145` = una lista concreta de comunidades: las favoritas de alguien
  // (src/lib/favoriteCommunities.js). El enlace es la copia de seguridad de la lista.
  id: "ids",
  provinces: "pr",
  regions: "rg",
  tagFamilies: "tf",
  channels: "ch",
  eventPlatforms: "ev",
  signupPlatforms: "sp",
  oteHosting: "oh",
  directContact: "dc",
};

function getTodayDate() {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getFullYear()}`;
}

function cleanString(value) {
  return typeof value === "string" ? value.trim() : "";
}

function hasQueryParamValue(value) {
  return value !== null && value !== undefined && String(value).trim() !== "";
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function normalizeComparableText(value = "") {
  return cleanString(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function compactComparableText(value = "") {
  return normalizeComparableText(value).replace(/[^a-z0-9]+/g, "");
}

function getLevenshteinDistance(source = "", target = "") {
  if (source === target) return 0;
  if (!source.length) return target.length;
  if (!target.length) return source.length;

  const previousRow = Array.from({ length: target.length + 1 }, (_, index) => index);

  for (let i = 0; i < source.length; i += 1) {
    let previousDiagonal = previousRow[0];
    previousRow[0] = i + 1;

    for (let j = 0; j < target.length; j += 1) {
      const temp = previousRow[j + 1];
      const substitutionCost = source[i] === target[j] ? 0 : 1;

      previousRow[j + 1] = Math.min(
        previousRow[j + 1] + 1,
        previousRow[j] + 1,
        previousDiagonal + substitutionCost
      );

      previousDiagonal = temp;
    }
  }

  return previousRow[target.length];
}

export function areCommunityNamesSimilar(source = "", target = "") {
  const normalizedSource = normalizeComparableText(source);
  const normalizedTarget = normalizeComparableText(target);
  const compactSource = compactComparableText(source);
  const compactTarget = compactComparableText(target);

  if (!compactSource || !compactTarget) return false;
  if (normalizedSource === normalizedTarget) return true;
  if (compactSource === compactTarget) return true;

  const shortestLength = Math.min(compactSource.length, compactTarget.length);
  const longestLength = Math.max(compactSource.length, compactTarget.length);

  if (shortestLength < 6) return false;
  if (compactSource.includes(compactTarget) || compactTarget.includes(compactSource)) {
    return longestLength - shortestLength <= 3;
  }

  const distance = getLevenshteinDistance(compactSource, compactTarget);

  if (longestLength <= 10) {
    return distance <= 1;
  }

  if (longestLength <= 18) {
    return distance <= 2;
  }

  return distance <= 3;
}

export function normalizeUrlForComparison(value = "") {
  const cleanedValue = cleanString(value);
  if (!cleanedValue) return "";

  try {
    const parsedUrl = new URL(cleanedValue);
    parsedUrl.hash = "";

    const pathname = parsedUrl.pathname.replace(/\/+$/, "");
    const search = parsedUrl.search === "?" ? "" : parsedUrl.search;
    const host = parsedUrl.hostname.toLowerCase().replace(/^www\./, "");

    return `${parsedUrl.protocol.toLowerCase()}//${host}${pathname}${search}`.toLowerCase();
  } catch {
    return cleanedValue
      .toLowerCase()
      .replace(/^www\./, "")
      .replace(/\/+$/, "");
  }
}

export function getComparableCommunityUrls(community = {}) {
  return [
    community.communityUrl,
    ...toUrlEntries(community.urls).map((entry) => entry.url),
  ]
    .map((url) => normalizeUrlForComparison(url))
    .filter(Boolean);
}

export function slugifyCommunityName(value = "") {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function parseContributionRoute(search = window.location.search) {
  const params = new URLSearchParams(search);
  const contributeMode = params.get(CONTRIBUTION_MODE_PARAM);
  const editIdentifier = params.get(EDIT_PARAM);
  const proposalDraft = parseProposalDraft(params);

  if (editIdentifier) {
    return { mode: "edit", identifier: editIdentifier, proposalDraft };
  }

  if (contributeMode === "new") {
    return { mode: "new", identifier: null, proposalDraft };
  }

  return { mode: "directory", identifier: null, proposalDraft: null };
}

export function buildContributionPath({
  mode = "new",
  identifier = null,
  proposalDraft = null,
  pathname = window.location.pathname,
} = {}) {
  const params = new URLSearchParams();

  if (mode === "edit" && hasQueryParamValue(identifier)) {
    params.set(EDIT_PARAM, String(identifier));
  }

  if (mode === "new") {
    params.set(CONTRIBUTION_MODE_PARAM, "new");
  }

  const serializedProposalDraft = serializeProposalDraft(proposalDraft);
  if (serializedProposalDraft) {
    params.set(PROPOSAL_PARAM, serializedProposalDraft);
  }

  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export function parseSelectedCommunityIdentifier(search = window.location.search) {
  const params = new URLSearchParams(search);
  return params.get(COMMUNITY_PARAM);
}

export function parseMapState(search = window.location.search) {
  const params = new URLSearchParams(search);
  const raw = params.get("m");
  if (!raw) return null;

  const parts = raw.split(",").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;

  const [lat, lon, zoom] = parts;
  return { lat, lon, zoom };
}

export function parseDirectoryFilters(search = window.location.search) {
  const params = new URLSearchParams(search);

  const filters = DIRECTORY_FILTER_KEYS.reduce((filters, key) => {
    // Accept short key (current format) or long key (backwards compat)
    const raw = params.get(FILTER_KEY_SHORT[key]) ?? params.get(key);
    if (key === 'tagMatch' || key === 'audienceMatch') {
      if (raw === 'all') filters[key] = ['all'];
      return filters;
    }
    const values = raw ? (key === "nameQuery" ? [raw.trim()] : raw.split(",").map((v) => v.trim())).filter(Boolean) : [];

    if (values.length > 0) {
      filters[key] = values;
    }

    return filters;
  }, {});
  if (!filters.tags?.length) delete filters.tagMatch;
  if (!filters.targetAudience?.length) delete filters.audienceMatch;
  return filters;
}

export function parseDirectorySort(search = globalThis.location?.search) {
  const sortOrder = new URLSearchParams(search).get("sort");
  return isCommunitySort(sortOrder) ? sortOrder : null;
}

export function buildDirectoryFilterPath(options) {
  return buildDirectoryStatePath(options);
}

export function buildDirectoryStatePath({
  filters = {},
  pathname = window.location.pathname,
  communityIdentifier = null,
  sortOrder = parseDirectorySort(),
} = {}) {
  const params = new URLSearchParams();

  DIRECTORY_FILTER_KEYS.forEach((key) => {
    if (key === 'tagMatch' && (!filters.tags?.length || !filters.tagMatch?.includes('all'))) return;
    if (key === 'audienceMatch' && (!filters.targetAudience?.length || !filters.audienceMatch?.includes('all'))) return;
    const rawValues = filters[key];
    const values = Array.isArray(rawValues)
      ? rawValues
      : rawValues
        ? [rawValues]
        : [];

    const filtered = values.filter(Boolean);
    if (filtered.length === 0) return;
    // Omit status=active (default) to keep URLs short. Con una lista (`ids`) no hay default:
    // sin `s`, la lista se abre con todos los estados (src/lib/favoriteCommunities.js).
    if (key === "status" && filtered.length === 1 && filtered[0] === "active" && !filters.id?.length) return;
    params.set(FILTER_KEY_SHORT[key], filtered.join(","));
  });

  if (hasQueryParamValue(communityIdentifier)) {
    params.set(COMMUNITY_PARAM, String(communityIdentifier));
  }

  if (isCommunitySort(sortOrder)) params.set("sort", sortOrder);

  const query = params.toString().replace(/%2C/gi, ",");
  return query ? `${pathname}?${query}` : pathname;
}

export function getContributionDraftStorageKey({ mode = "new", identifier = null } = {}) {
  const normalizedMode = mode === "edit" && hasQueryParamValue(identifier) ? "edit" : "new";
  const normalizedIdentifier = normalizedMode === "edit" ? String(identifier) : "new";
  return `${CONTRIBUTION_DRAFT_STORAGE_PREFIX}:${normalizedMode}:${normalizedIdentifier}`;
}

export function loadContributionDraft(storageKey) {
  if (!storageKey || typeof window === "undefined") return null;

  try {
    const rawDraft = window.localStorage.getItem(storageKey);
    if (!rawDraft) return null;
    return JSON.parse(rawDraft);
  } catch {
    return null;
  }
}

export function saveContributionDraft(storageKey, draft) {
  if (!storageKey || typeof window === "undefined") return false;

  try {
    window.localStorage.setItem(storageKey, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearContributionDraft(storageKey) {
  if (!storageKey || typeof window === "undefined") return false;

  try {
    window.localStorage.removeItem(storageKey);
    return true;
  } catch {
    return false;
  }
}

export function resolveCommunityFromIdentifier(communities, identifier) {
  if (!hasQueryParamValue(identifier)) return null;

  const rawIdentifier = String(identifier).trim();
  const current = communities.find((c) => c.id != null && String(c.id) === rawIdentifier)
    ?? communities.find((c) => slugifyCommunityName(c.name) === rawIdentifier);
  if (current) return current;

  // Un alias compartido por dos fichas no identifica a ninguna con seguridad.
  const historical = communities.filter((c) =>
    c.previousNames?.some((name) => slugifyCommunityName(name) === rawIdentifier)
  );
  return historical.length === 1 ? historical[0] : null;
}

export function getEmptyCommunityDraft(nextId = null) {
  return {
    id: nextId,
    name: "",
    status: "active",
    lastReviewed: getTodayDate(),
    communityType: "tech-meetup",
    eventFormat: "in-person",
    // Sedes como filas con identidad (src/lib/communityLocations.js). Un alta presencial
    // empieza con una fila vacía para que el campo se vea; el payload descarta las vacías.
    locations: toLocationRows([]),
    geographicScope: "unknown",
    shortDescription: "",
    // Traducciones de la descripción, `{ idioma: texto }` (src/lib/localizedText.js). Vacío
    // es lo normal: la mayoría de la gente escribe su descripción en un solo idioma.
    [DESCRIPTION_I18N_KEY]: {},
    topics: "",
    langs: ["es"],
    tags: [],
    targetAudience: [],
    openTo: [],
    contactInfo: "",
    communityUrl: "",
    // Canales como lista de entradas `{ url, kind?, label? }` (#478): es el mismo formato que
    // se almacena, así que el formulario edita lo que se va a guardar.
    urls: [],
    archivedUrls: [],
    thumbnailUrl: "",
    replaceThumbnail: false,
    displayOnMap: true,
    humanValidated: true,
    matchesAllTags: false,
    matchesAllAudience: false,
    parentId: null,
    mergedIntoId: null,
    // Comunidades del directorio que organizan esta (issue #475). Ver
    // src/lib/organizedCommunities.js.
    organizedBy: [],
  };
}

export function getCommunityDraft(community, nextId = null) {
  if (!community) {
    return getEmptyCommunityDraft(nextId);
  }

  return {
    ...getEmptyCommunityDraft(nextId),
    ...community,
    openTo: normalizeOpenTo(community.openTo),
    langs: normalizeCommunityLangs(community.langs),
    [DESCRIPTION_I18N_KEY]: normalizeDescriptionTranslations(community[DESCRIPTION_I18N_KEY]),
    tags: Array.isArray(community.tags) ? community.tags : [],
    targetAudience: Array.isArray(community.targetAudience) ? community.targetAudience : [],
    // Con filas, no entradas sueltas: cada una necesita su `_rowId` o el formulario no sabe
    // a cuál se refiere "quitar".
    urls: toUrlRows(community.urls),
    archivedUrls: normalizeArchivedUrls(community.archivedUrls),
    replaceThumbnail: false,
    // Un paraguas no tiene sede (el campo se oculta y el payload manda `[]`), pero las filas
    // se siembran igual: si alguien cambia el tipo, el campo aparece con lo que hubiera.
    locations: toLocationRows(community.locations),
    displayOnMap: Boolean(community.displayOnMap),
    humanValidated: Boolean(community.humanValidated),
    matchesAllTags: Boolean(community.matchesAllTags),
    matchesAllAudience: Boolean(community.matchesAllAudience),
    organizedBy: normalizeOrganizedBy(community.organizedBy, { selfId: community.id ?? null }),
  };
}

export function getNextCommunityId(communities) {
  if (!Array.isArray(communities) || communities.length === 0) return 1;
  return Math.max(...communities.map((community) => Number(community.id) || 0)) + 1;
}

export function getCommunityDeletionPayload(community, reason = "") {
  return {
    id: community?.id ?? null,
    name: cleanString(community?.name),
    communityUrl: cleanString(community?.communityUrl),
    removalReason: cleanString(reason),
  };
}

export function toggleSelection(list, value) {
  if (list.includes(value)) {
    return list.filter((item) => item !== value);
  }
  return [...list, value];
}

export function normalizeArchivedUrls(archivedUrls = []) {
  if (!Array.isArray(archivedUrls)) return [];

  const seen = new Set();

  return archivedUrls.reduce((list, value) => {
    const url = cleanString(value);
    if (!url) return list;

    const comparable = normalizeUrlForComparison(url);
    if (seen.has(comparable)) return list;

    seen.add(comparable);
    list.push(url);
    return list;
  }, []);
}


export function getComparableArchivedUrls(community = {}) {
  return normalizeArchivedUrls(community.archivedUrls)
    .map((url) => normalizeUrlForComparison(url))
    .filter(Boolean);
}

/**
 * Canales que el directorio ya conoce pero que el equipo dinamizador actual no atiende
 * (issue #353). No se muestran en la ficha: solo sirven para avisar a quien intente
 * volver a darlos de alta.
 */
export function findArchivedUrlMatches({ communities = [], urls = [] } = {}) {
  const comparableUrls = new Set(
    urls.map((url) => normalizeUrlForComparison(url)).filter(Boolean)
  );

  if (comparableUrls.size === 0) return [];

  return communities.reduce((matches, community) => {
    const archivedMatches = normalizeArchivedUrls(community.archivedUrls)
      .filter((url) => comparableUrls.has(normalizeUrlForComparison(url)));

    archivedMatches.forEach((url) => {
      matches.push({ community, url });
    });

    return matches;
  }, []);
}


export function serializeProposalDraft(proposalDraft) {
  if (!isPlainObject(proposalDraft)) return "";

  try {
    return JSON.stringify(proposalDraft);
  } catch {
    return "";
  }
}

export function parseProposalDraft(paramsOrSearch = window.location.search) {
  const params = typeof paramsOrSearch === "string"
    ? new URLSearchParams(paramsOrSearch)
    : paramsOrSearch;
  const rawProposal = params.get(PROPOSAL_PARAM);

  if (!hasQueryParamValue(rawProposal)) return null;

  try {
    const parsedProposal = JSON.parse(rawProposal);
    return isPlainObject(parsedProposal) ? parsedProposal : null;
  } catch {
    return null;
  }
}

function normalizeTaxonomySelection(selectedValues, catalogItems, matchesAllFlag) {
  const normalizedValues = Array.isArray(selectedValues)
    ? [...new Set(selectedValues.filter(Boolean))]
    : [];
  const catalogIds = Array.isArray(catalogItems)
    ? catalogItems.map((item) => cleanString(item?.id)).filter(Boolean)
    : [];

  if (catalogIds.length === 0) {
    return {
      values: normalizedValues,
      matchesAll: Boolean(matchesAllFlag),
    };
  }

  const selectedIds = new Set(normalizedValues);
  const hasAllCatalogIds = catalogIds.every((id) => selectedIds.has(id));

  if (Boolean(matchesAllFlag) || hasAllCatalogIds) {
    return {
      values: [],
      matchesAll: true,
    };
  }

  return {
    values: normalizedValues,
    matchesAll: false,
  };
}

/**
 * ¿Va la comunidad al mapa? Sólo si alguna sede es un sitio ("Itinerante" se enseña, pero no
 * lleva pin). En una edición que no toca las sedes se conserva lo que tenía la ficha: hay
 * fichas fuera del mapa a propósito (AI4MED, con cuatro ciudades en una sola sede), y
 * enviarlas sin cambios las metía en el mapa con un pin geocodificado a ciegas.
 */
function resolveDisplayOnMap(locations, existingCommunity) {
  const hasPlace = locations.some((location) => isMappableLocationName(location.name));
  if (!existingCommunity) return hasPlace;

  const namesOf = (list) => (Array.isArray(list) ? list : [])
    .map((location) => normalizeLocationKey(location?.name))
    .filter(Boolean)
    .join("|");
  const unchanged = namesOf(locations) === namesOf(existingCommunity.locations);

  return unchanged ? Boolean(existingCommunity.displayOnMap) && hasPlace : hasPlace;
}

export function buildCommunityPayload(draft, existingCommunity = null, options = {}) {
  const { allTags = [], allAudience = [] } = options;
  // `mergeDraftUrls` acepta tanto la lista de entradas que edita el formulario hoy como el
  // objeto por clave de un borrador guardado antes de #478, y deduplica por URL. `urlExtras`
  // ya no existe en el borrador: se lee solo por si quedaba uno a medias en localStorage.
  const normalizedUrls = mergeDraftUrls(draft.urls, draft.urlExtras);
  // Las URLs archivadas que vuelvan a aparecer como activas dejan de estar archivadas.
  const activeComparableUrls = new Set(
    [draft.communityUrl, ...normalizedUrls.map((entry) => entry.url)]
      .map((url) => normalizeUrlForComparison(url))
      .filter(Boolean)
  );
  const normalizedArchivedUrls = normalizeArchivedUrls(draft.archivedUrls)
    .filter((url) => !activeComparableUrls.has(normalizeUrlForComparison(url)));
  const resolvedId = existingCommunity?.id ?? draft.id ?? null;
  const currentReviewDate = getCommunityReviewDate();
  const normalizedEventFormat = cleanString(draft.eventFormat) || "unknown";
  const supportsLocation = EVENT_FORMATS_WITH_LOCATION.includes(normalizedEventFormat);
  const isUmbrellaOrganization = cleanString(draft.communityType) === "umbrella-org";
  // Paraguas y online emiten `[]` ("sin ubicación física"): antes forzaban `"n/a"` y `""`,
  // dos marcadores distintos para decir lo mismo.
  const hasLocations = supportsLocation && !isUmbrellaOrganization;
  // Una edición de una ficha que ya era online / formato desconocido y lo sigue siendo no
  // toca sus sedes: el campo está oculto, y mandar `[]` le borraba sedes y coordenadas a
  // quien sólo venía a corregir una URL (23 fichas con pin). Si el formato cambia en esta
  // edición, sí se vacían: eso es lo que se está proponiendo.
  const keepsExistingLocations = !hasLocations
    && !isUmbrellaOrganization
    && Boolean(existingCommunity)
    && existingCommunity.eventFormat === normalizedEventFormat;
  const normalizedLocations = hasLocations
    ? fromLocationRows(draft.locations)
    : keepsExistingLocations
      ? fromLocationRows(existingCommunity.locations)
      : [];
  const normalizedProvinceIds = hasLocations ? provinceIdsFromLocationRows(draft.locations) : [];
  const rawThumbnailUrl = draft.replaceThumbnail
    ? cleanString(draft.thumbnailUrl)
    : cleanString(existingCommunity?.thumbnailUrl ?? draft.thumbnailUrl);
  // The store normalizes thumbnailUrl to an absolute path (e.g. /communities-directory/images/foo.webp).
  // Strip the BASE_URL prefix so the JSON payload always stores the relative path (images/foo.webp).
  const baseUrl = import.meta.env.BASE_URL;
  const normalizedThumbnailUrl = rawThumbnailUrl?.startsWith(baseUrl)
    ? rawThumbnailUrl.slice(baseUrl.length)
    : rawThumbnailUrl;
  const normalizedOrganizedBy = normalizeOrganizedBy(draft.organizedBy, { selfId: resolvedId });
  const normalizedDescriptionI18n = normalizeDescriptionTranslations(draft[DESCRIPTION_I18N_KEY]);
  const normalizedTags = normalizeTaxonomySelection(draft.tags, allTags, draft.matchesAllTags);
  const normalizedAudience = normalizeTaxonomySelection(
    draft.targetAudience,
    allAudience,
    draft.matchesAllAudience
  );

  return {
    id: resolvedId,
    name: cleanString(draft.name),
    status: cleanString(draft.status) || "unknown",
    lastReviewed: currentReviewDate,
    communityType: cleanString(draft.communityType) || "tech-meetup",
    eventFormat: normalizedEventFormat,
    locations: normalizedLocations,
    // Provincia de cada sede, inferida en el navegador: decide a quién se asigna la
    // propuesta (scripts/resolve-issue-assignees.js). No se guarda en la ficha.
    provinceIds: normalizedProvinceIds,
    geographicScope: cleanString(draft.geographicScope) || "unknown",
    shortDescription: cleanString(draft.shortDescription),
    // Mismo criterio que `archivedUrls` y `organizedBy`: la clave se omite cuando no hay
    // traducciones, para no sembrar un `{}` en las 600+ fichas. Si la ficha SÍ las tenía, el
    // objeto viaja aunque quede vacío: es lo que distingue "no se tocó" de "se borraron".
    ...(Object.keys(normalizedDescriptionI18n).length > 0
      || Object.keys(normalizeDescriptionTranslations(existingCommunity?.[DESCRIPTION_I18N_KEY])).length > 0
      ? { [DESCRIPTION_I18N_KEY]: normalizedDescriptionI18n }
      : {}),
    topics: cleanString(draft.topics),
    langs: normalizeCommunityLangs(draft.langs),
    tags: normalizedTags.values,
    targetAudience: normalizedAudience.values,
    ...(normalizeOpenTo(draft.openTo).length || existingCommunity?.openTo?.length
      ? { openTo: normalizeOpenTo(draft.openTo) } : {}),
    contactInfo: cleanString(draft.contactInfo),
    communityUrl: cleanString(draft.communityUrl),
    urls: normalizedUrls,
    // Se omite cuando no hay nada archivado, para no añadir un `[]` inútil a las 600+
    // fichas. Si la comunidad SÍ tenía canales archivados, el array viaja aunque quede
    // vacío: es la única forma de que el procesado del issue sepa que hay que vaciarlo.
    ...(normalizedArchivedUrls.length > 0 || (existingCommunity?.archivedUrls?.length ?? 0) > 0
      ? { archivedUrls: normalizedArchivedUrls }
      : {}),
    thumbnailUrl: normalizedThumbnailUrl,
    displayOnMap: resolveDisplayOnMap(normalizedLocations, existingCommunity),
    humanValidated: true,
    matchesAllTags: normalizedTags.matchesAll,
    matchesAllAudience: normalizedAudience.matchesAll,
    ...(isUmbrellaOrganization ? {} : { parentId: draft.parentId ?? null }),
    // La fusión solo viaja cuando el estado es "merged": un mergedIntoId colgando de una
    // comunidad activa dejaría la ficha diciendo que continúa en otro sitio.
    ...(cleanString(draft.status) === MERGED_STATUS
      ? { mergedIntoId: draft.mergedIntoId != null ? Number(draft.mergedIntoId) : null }
      : {}),
    // Autoría (issue #475): se omite la clave cuando no hay vínculo, para no añadir un `[]`
    // a las 600+ fichas que no son un encuentro organizado por nadie del directorio. Si la
    // comunidad SÍ tenía organizadoras, el array viaja aunque quede vacío: es lo que
    // distingue "no se tocó" de "se quitaron todas".
    ...(normalizedOrganizedBy.length > 0 || (existingCommunity?.organizedBy?.length ?? 0) > 0
      ? { organizedBy: normalizedOrganizedBy }
      : {}),
  };
}

export function buildIssueContent({ payload, mode, shareUrl }) {
  const issueTypeLabel = mode === COMMUNITY_ISSUE_MODES.EDIT
    ? "Edición"
    : mode === COMMUNITY_ISSUE_MODES.DELETE
      ? "Baja"
      : "Nueva comunidad";
  const issueTitlePrefix = mode === COMMUNITY_ISSUE_MODES.EDIT
    ? "Editar comunidad"
    : mode === COMMUNITY_ISSUE_MODES.DELETE
      ? "Eliminar comunidad"
      : "Añadir comunidad";
  const title = `[${issueTitlePrefix}] ${payload.name || "Sin nombre"}`;
  const bodyLines = [
    "<!-- community-directory-submission:v2 -->",
    "## Tipo de propuesta",
    issueTypeLabel,
  ];

  if (mode === COMMUNITY_ISSUE_MODES.DELETE) {
    bodyLines.push(
      "",
      "## Motivo de la baja",
      payload.removalReason || "Explica brevemente por qué conviene eliminar esta comunidad del directorio.",
    );
  } else if (mode === COMMUNITY_ISSUE_MODES.EDIT) {
    bodyLines.push(
      "",
      "## Enlace de edición",
      shareUrl,
    );
  }
  // En modo CREATE no se publica enlace de edición (issue #436): la comunidad todavía no
  // existe, así que `?contribute=new` abriría el formulario vacío. Meter el JSON en el
  // enlace lo duplicaría dentro de la URL de "new issue" (límite práctico ~8KB de GitHub).
  // El enlace útil, ya precargado con la propuesta, lo publica el bot en la PR generada
  // (`buildProposalEditorUrl` en scripts/process-community-issue.js).

  bodyLines.push(
    "",
    "## JSON propuesto",
    "```json",
    JSON.stringify(payload, null, 2),
    "```",
  );

  const body = bodyLines.join("\n");

  return { title, body };
}

export function buildGitHubIssueUrl({ payload, mode, shareUrl }) {
  const { title, body } = buildIssueContent({ payload, mode, shareUrl });
  const url = new URL(GITHUB_NEW_ISSUE_URL);
  url.searchParams.set("title", title);
  url.searchParams.set("body", body);
  return url.toString();
}

export function buildSubmissionEmailUrl({ payload, mode, shareUrl, recipient = COMMUNITY_BUILDERS_EMAIL }) {
  const { title, body } = buildIssueContent({ payload, mode, shareUrl });
  const url = new URL(`mailto:${recipient}`);
  url.searchParams.set("subject", title);
  url.searchParams.set("body", [
    "Hola Community Builders,",
    "",
    "Comparto esta propuesta para el directorio. Si hace falta, podéis responder a este mismo correo.",
    "",
    body,
  ].join("\n"));
  return url.toString();
}

export function buildCommunityDeletionIssueUrl({ community, reason = "" }) {
  const payload = getCommunityDeletionPayload(community, reason);
  const shareUrl = `${window.location.origin}${window.location.pathname}?community=${community?.id ?? ""}`;
  return buildGitHubIssueUrl({
    payload,
    mode: COMMUNITY_ISSUE_MODES.DELETE,
    shareUrl,
  });
}
