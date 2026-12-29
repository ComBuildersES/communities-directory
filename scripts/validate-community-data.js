import { validateOpenTo } from "../src/lib/communityOpenTo.js";
import fs from "node:fs";
import process from "node:process";
import { COMMUNITY_LANGUAGE_SET } from "../src/lib/communityLanguages.js";
import { MERGED_STATUS, validateMergedReferences } from "../src/lib/mergedCommunities.js";
import { validateOrganizedByReferences } from "../src/lib/organizedCommunities.js";
import { COLLABORATE_PURPOSES, URL_KINDS, URL_KIND_BY_KEY, inferKindFromUrl } from "../src/lib/communityUrls.js";
import { COMMUNITY_TYPE_OPTIONS } from "../src/lib/communitySubmission.js";
import { DESCRIPTION_I18N_KEY } from "../src/lib/localizedText.js";
import { isPopulationStale, populationStaleAfter } from "../src/lib/population.js";
import {
  hasCoordinates,
  isLocationPlaceholder,
  looksLikeLocationPlaceholder,
  normalizeLocationKey,
  provincesInLocationName,
} from "../src/lib/communityLocations.js";

// Fuente de verdad: data/communities/ (el bundle de public/data/ es un artefacto generado).
import { readCommunities, readDeletedCommunities, stableStringify } from "./lib/communities-store.js";
import { readCommunitiesAtRef } from "./lib/communities-git.js";
const COMMUNITIES_META_PATH = "public/data/communities.meta.json";
const TAGS_PATH = "public/data/tags.json";
const POPULATION_PATH = "public/data/population.json";
const AUDIENCE_PATH = "public/data/audience.json";

// `merged`: la comunidad se fusionó con otras y continúa en la que indica `mergedIntoId`
// (ver src/lib/mergedCommunities.js).
const CANONICAL_STATUS = new Set(["active", "inactive", "unknown", MERGED_STATUS]);
// Mantenida a mano se quedaba atrás en cuanto se añadía un tipo (issue #477): el alta
// asistida ofrecía un valor que el validador rechazaba. Se deriva del enum del formulario.
export const CANONICAL_COMMUNITY_TYPES = new Set(COMMUNITY_TYPE_OPTIONS);
const CANONICAL_EVENT_FORMATS = new Set([
  "unknown",
  "hybrid",
  "online",
  "in-person",
]);
const CANONICAL_GEOGRAPHIC_SCOPES = new Set([
  "unknown",
  "local",
  "provincial",
  "regional",
  "national",
  "international",
]);
/**
 * Claves admitidas en el formato antiguo de `urls` (objeto `{ clave: url }`). **Se deriva de
 * `URL_KINDS`**: escrita a mano se quedó atrás en cuanto Meetup, Eventbrite y Luma tuvieron
 * clave propia, y entonces `toUrlEntries` aceptaba lo que esta validación rechazaba.
 */
const ALLOWED_URL_KEYS = new Set(URL_KINDS.map(({ kind }) => kind));

function parseArgs(argv) {
  const options = {
    strictChanged: false,
    baselineRef: null,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "--strict-changed") {
      options.strictChanged = true;
      continue;
    }

    if (arg.startsWith("--baseline-ref=")) {
      options.baselineRef = arg.split("=").slice(1).join("=");
      continue;
    }

    if (arg === "--baseline-ref") {
      options.baselineRef = argv[index + 1] ?? null;
      index += 1;
    }
  }

  return options;
}

function readJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf-8"));
  } catch (error) {
    throw new Error(`No se pudo leer o parsear ${filePath}: ${error.message}`);
  }
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isValidUrl(value) {
  if (!isNonEmptyString(value)) {
    return false;
  }

  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function isValidCalendarDate(value) {
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(value)) {
    return false;
  }

  const [dayRaw, monthRaw, yearRaw] = value.split("/");
  const day = Number.parseInt(dayRaw, 10);
  const month = Number.parseInt(monthRaw, 10);
  const year = Number.parseInt(yearRaw, 10);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function pushIssue(collection, type, message) {
  collection.push({ type, message });
}

function validateTaxonomyEntry(entry, index, label, issues) {
  const prefix = `${label}[${index}]`;

  if (!isPlainObject(entry)) {
    pushIssue(issues.errors, "error", `${prefix} debe ser un objeto.`);
    return;
  }

  for (const field of ["id", "label", "category", "description"]) {
    if (!isNonEmptyString(entry[field])) {
      pushIssue(
        issues.errors,
        "error",
        `${prefix}.${field} debe ser un string no vacío.`,
      );
    }
  }

  if (!Array.isArray(entry.synonyms)) {
    pushIssue(issues.errors, "error", `${prefix}.synonyms debe ser un array.`);
    return;
  }

  const duplicatedSynonyms = new Set();
  const seenSynonyms = new Set();

  for (const synonym of entry.synonyms) {
    if (!isNonEmptyString(synonym)) {
      pushIssue(
        issues.errors,
        "error",
        `${prefix}.synonyms solo puede contener strings no vacíos.`,
      );
      continue;
    }

    if (seenSynonyms.has(synonym)) {
      duplicatedSynonyms.add(synonym);
    }

    seenSynonyms.add(synonym);
  }

  if (duplicatedSynonyms.size > 0) {
    pushIssue(
      issues.warnings,
      "warning",
      `${prefix}.synonyms contiene duplicados: ${[...duplicatedSynonyms].join(", ")}.`,
    );
  }
}

function validateTaxonomy(entries, label) {
  const issues = { errors: [], warnings: [] };

  if (!Array.isArray(entries)) {
    pushIssue(issues.errors, "error", `${label} debe ser un array JSON.`);
    return issues;
  }

  const repeatedIds = new Map();

  entries.forEach((entry, index) => {
    validateTaxonomyEntry(entry, index, label, issues);

    if (isPlainObject(entry) && typeof entry.id === "string") {
      repeatedIds.set(entry.id, (repeatedIds.get(entry.id) ?? 0) + 1);
    }
  });

  for (const [id, count] of repeatedIds.entries()) {
    if (count > 1) {
      pushIssue(
        issues.errors,
        "error",
        `${label} contiene el ID duplicado "${id}" (${count} veces).`,
      );
    }
  }

  return issues;
}

function validateCommunityGlobal(community, index, knownTagIds, knownAudienceIds, issues) {
  const prefix = `communities[${index}]`;

  if (!isPlainObject(community)) {
    pushIssue(issues.errors, "error", `${prefix} debe ser un objeto.`);
    return;
  }

  const name = isNonEmptyString(community.name) ? community.name : `#${community.id ?? index}`;
  const label = `${name} (${prefix})`;

  const openToError = validateOpenTo(community.openTo);
  if (openToError) pushIssue(issues.errors, "error", `${label}: ${openToError}`);

  // `id: null` es el estado válido de una propuesta recién creada: el id se asigna ya en
  // master (`assign-community-ids`) para que dos propuestas simultáneas no colisionen.
  if (community.id !== null && !Number.isInteger(community.id)) {
    pushIssue(issues.errors, "error", `${label}: id debe ser un entero o null si está pendiente de asignación.`);
  }

  if (!Array.isArray(community.tags)) {
    pushIssue(issues.errors, "error", `${label}: tags debe ser un array.`);
  } else {
    const seenTags = new Set();

    for (const tagId of community.tags) {
      if (!isNonEmptyString(tagId)) {
        pushIssue(issues.errors, "error", `${label}: tags solo puede contener strings no vacíos.`);
        continue;
      }

      if (!knownTagIds.has(tagId)) {
        pushIssue(
          issues.errors,
          "error",
          `${label}: referencia una etiqueta inexistente en tags.json: "${tagId}".`,
        );
      }

      if (seenTags.has(tagId)) {
        pushIssue(
          issues.errors,
          "error",
          `${label}: tags contiene el ID duplicado "${tagId}".`,
        );
      }

      seenTags.add(tagId);
    }
  }

  if (!Array.isArray(community.targetAudience)) {
    pushIssue(issues.errors, "error", `${label}: targetAudience debe ser un array.`);
  } else {
    const seenAudience = new Set();

    for (const audienceId of community.targetAudience) {
      if (!isNonEmptyString(audienceId)) {
        pushIssue(
          issues.errors,
          "error",
          `${label}: targetAudience solo puede contener strings no vacíos.`,
        );
        continue;
      }

      if (!knownAudienceIds.has(audienceId)) {
        pushIssue(
          issues.errors,
          "error",
          `${label}: referencia una audiencia inexistente en audience.json: "${audienceId}".`,
        );
      }

      if (seenAudience.has(audienceId)) {
        pushIssue(
          issues.errors,
          "error",
          `${label}: targetAudience contiene el ID duplicado "${audienceId}".`,
        );
      }

      seenAudience.add(audienceId);
    }
  }

  // Traducciones de la descripción (`shortDescriptionI18n`): la clave se omite cuando no hay
  // ninguna, así que solo se valida su forma si viene. Un idioma con texto vacío es peor que
  // no tenerlo: la ficha anunciaría una traducción que al pintarse no existe.
  if (DESCRIPTION_I18N_KEY in community && community[DESCRIPTION_I18N_KEY] !== undefined) {
    const translations = community[DESCRIPTION_I18N_KEY];

    if (!isPlainObject(translations)) {
      pushIssue(
        issues.errors,
        "error",
        `${label}: ${DESCRIPTION_I18N_KEY} debe ser un objeto { idioma: texto }.`,
      );
    } else {
      for (const [langCode, text] of Object.entries(translations)) {
        if (!COMMUNITY_LANGUAGE_SET.has(langCode)) {
          pushIssue(
            issues.errors,
            "error",
            `${label}: ${DESCRIPTION_I18N_KEY} usa un idioma no soportado: "${langCode}".`,
          );
        }

        if (!isNonEmptyString(text)) {
          pushIssue(
            issues.errors,
            "error",
            `${label}: ${DESCRIPTION_I18N_KEY}.${langCode} no puede estar vacío.`,
          );
        }
      }
    }
  }

  if (!Array.isArray(community.langs)) {
    pushIssue(issues.errors, "error", `${label}: langs debe ser un array.`);
  } else {
    const seenLangs = new Set();

    for (const langCode of community.langs) {
      if (!isNonEmptyString(langCode)) {
        pushIssue(issues.errors, "error", `${label}: langs solo puede contener strings no vacíos.`);
        continue;
      }

      if (!COMMUNITY_LANGUAGE_SET.has(langCode)) {
        pushIssue(
          issues.errors,
          "error",
          `${label}: langs contiene un código no soportado: "${langCode}".`,
        );
      }

      if (seenLangs.has(langCode)) {
        pushIssue(
          issues.errors,
          "error",
          `${label}: langs contiene el código duplicado "${langCode}".`,
        );
      }

      seenLangs.add(langCode);
    }
  }

  validateLocations(community, label, issues);

  if ("displayOnMap" in community && typeof community.displayOnMap !== "boolean") {
    pushIssue(issues.errors, "error", `${label}: displayOnMap debe ser boolean.`);
  }

  if ("humanValidated" in community && typeof community.humanValidated !== "boolean") {
    pushIssue(issues.errors, "error", `${label}: humanValidated debe ser boolean.`);
  }

  if ("urls" in community && !isUrlsContainer(community.urls)) {
    pushIssue(
      issues.errors,
      "error",
      `${label}: urls debe ser un array de pares { url, kind?, label? }.`,
    );
  }

  if ("previousNames" in community && (!Array.isArray(community.previousNames)
    || !community.previousNames.every(isNonEmptyString)
    || new Set(community.previousNames).size !== community.previousNames.length
    || community.previousNames.includes(community.name))) {
    pushIssue(issues.errors, "error", label + ": previousNames debe contener nombres anteriores únicos y no vacíos.");
  }

  if ("archivedUrls" in community && !Array.isArray(community.archivedUrls)) {
    pushIssue(issues.errors, "error", `${label}: archivedUrls debe ser un array de URLs.`);
  }

  if (isNonEmptyString(community.status) && !CANONICAL_STATUS.has(community.status)) {
    pushIssue(
      issues.warnings,
      "warning",
      `${label}: status no canónico "${community.status}". Valores recomendados: ${[...CANONICAL_STATUS].join(", ")}.`,
    );
  }

  if (
    isNonEmptyString(community.communityType) &&
    !CANONICAL_COMMUNITY_TYPES.has(community.communityType)
  ) {
    pushIssue(
      issues.warnings,
      "warning",
      `${label}: communityType no canónico "${community.communityType}".`,
    );
  }

  if (
    isNonEmptyString(community.eventFormat) &&
    !CANONICAL_EVENT_FORMATS.has(community.eventFormat)
  ) {
    pushIssue(
      issues.warnings,
      "warning",
      `${label}: eventFormat no canónico "${community.eventFormat}". Valores recomendados: ${[...CANONICAL_EVENT_FORMATS].join(", ")}.`,
    );
  }

  if (
    isNonEmptyString(community.geographicScope) &&
    !CANONICAL_GEOGRAPHIC_SCOPES.has(community.geographicScope)
  ) {
    pushIssue(
      issues.warnings,
      "warning",
      `${label}: geographicScope no canónico "${community.geographicScope}". Valores recomendados: ${[...CANONICAL_GEOGRAPHIC_SCOPES].join(", ")}.`,
    );
  }

  if (!isValidCalendarDate(community.lastReviewed ?? "")) {
    pushIssue(
      issues.warnings,
      "warning",
      `${label}: lastReviewed no sigue el formato dd/mm/yyyy o no es una fecha válida.`,
    );
  }

  if (requiresBranding(community)) {
    if (!isNonEmptyString(community.communityUrl)) {
      pushIssue(
        issues.warnings,
        "warning",
        `${label}: falta communityUrl. Es un campo obligatorio para nuevas contribuciones.`,
      );
    }

    if (!isNonEmptyString(community.thumbnailUrl)) {
      pushIssue(
        issues.warnings,
        "warning",
        `${label}: falta thumbnailUrl. Es un campo obligatorio para nuevas contribuciones.`,
      );
    }
  }
}

/**
 * ¿Se le pide logo y URL a esta comunidad?
 *
 * A una comunidad inactiva, no: no hay nadie a quien pedirle el logo, y su ficha existe para
 * que quien busque el grupo sepa que ya no organiza nada. Antes esas 95 advertencias eran la
 * mayor parte del ruido de cada validación, y un aviso que nadie va a atender esconde los que
 * sí (`unknown` sigue avisando: ahí la comunidad puede estar viva y el logo vale la pena).
 */
export function requiresBranding(community) {
  return community?.status !== "inactive";
}

/**
 * Sedes (`locations`, issue #45). Va en la validación **global**, no en la estricta: la
 * estricta sólo corre sobre las fichas que cambian, y lo que tiene que saltar es cualquier
 * fichero que vuelva a traer `location` o `latLon` (una propuesta en vuelo de antes de la
 * migración, un script viejo), toque lo que toque el PR.
 */
export function validateLocations(community, label, issues) {
  for (const legacyKey of ["location", "latLon"]) {
    if (legacyKey in community) {
      pushIssue(
        issues.errors,
        "error",
        `${label}: "${legacyKey}" ya no existe; las ubicaciones van en "locations" (lista de { name, latLon }).`,
      );
    }
  }

  if (!Array.isArray(community.locations)) {
    pushIssue(
      issues.errors,
      "error",
      `${label}: locations es obligatorio y debe ser un array de { name, latLon } ([] si no hay ubicación física).`,
    );
    return;
  }

  const seen = new Set();

  community.locations.forEach((location, position) => {
    const where = `${label}: locations[${position}]`;

    if (!isPlainObject(location)) {
      pushIssue(issues.errors, "error", `${where} debe ser un objeto { name, latLon }.`);
      return;
    }

    if (!isNonEmptyString(location.name) || !location.name.trim()) {
      pushIssue(issues.errors, "error", `${where}.name debe ser un texto no vacío.`);
    } else {
      const key = normalizeLocationKey(location.name);
      if (seen.has(key)) {
        pushIssue(issues.errors, "error", `${where}: la sede "${location.name}" está repetida.`);
      }
      seen.add(key);

      // Sólo los que están fuera de la lista cerrada: los de dentro (`n/a`, `Sin completar`)
      // se limpian en bloque, y 75 avisos repetidos esconderían los que sí hay que mirar.
      if (looksLikeLocationPlaceholder(location.name) && !isLocationPlaceholder(location.name)) {
        pushIssue(
          issues.warnings,
          "warning",
          `${where}: "${location.name}" no parece una ubicación. Si no hay sede, usa locations: [].`,
        );
      }

      const provinces = provincesInLocationName(location.name);
      if (provinces.length > 1) {
        pushIssue(
          issues.warnings,
          "warning",
          `${where}: "${location.name}" nombra varias provincias (${provinces.join(", ")}). Si son sedes distintas, va una entrada por sede.`,
        );
      }
    }

    const { latLon } = location;
    if (!isPlainObject(latLon) || !("lat" in latLon) || !("lon" in latLon)) {
      pushIssue(issues.errors, "error", `${where}.latLon debe ser un objeto con las claves lat y lon.`);
      return;
    }

    for (const coordinate of ["lat", "lon"]) {
      const value = latLon[coordinate];
      if (value !== null && (typeof value !== "number" || !Number.isFinite(value))) {
        pushIssue(issues.errors, "error", `${where}.latLon.${coordinate} debe ser number o null.`);
      }
    }

    if ((latLon.lat === null) !== (latLon.lon === null)) {
      pushIssue(issues.errors, "error", `${where}.latLon debe traer lat y lon, o los dos a null.`);
    }
  });

  if (community.displayOnMap === true && !community.locations.some((location) => hasCoordinates(location?.latLon))) {
    pushIssue(
      issues.errors,
      "error",
      `${label}: si displayOnMap es true, al menos una sede de locations debe tener coordenadas.`,
    );
  }
}

function validateCommunityStrict(community, index, issues, isNew = true) {
  const prefix = `communities[${index}]`;
  const name = isNonEmptyString(community.name) ? community.name : `#${community.id ?? index}`;
  const label = `${name} (${prefix})`;

  if (community.id !== null && (!Number.isInteger(community.id) || community.id < 0)) {
    pushIssue(issues.errors, "error", `${label}: id debe ser un entero mayor o igual que 0, o null si está pendiente de asignación.`);
  }

  const requiredFields = ["name", "status", "lastReviewed", "communityType", "eventFormat"];

  if (isNew && requiresBranding(community)) {
    requiredFields.push("communityUrl", "thumbnailUrl");
  }

  for (const field of requiredFields) {
    if (!isNonEmptyString(community[field])) {
      pushIssue(
        issues.errors,
        "error",
        `${label}: ${field} es obligatorio y debe ser un string no vacío.`,
      );
    }
  }

  if (!CANONICAL_STATUS.has(community.status)) {
    pushIssue(
      issues.errors,
      "error",
      `${label}: status debe ser uno de ${[...CANONICAL_STATUS].join(", ")}.`,
    );
  }

  if (!CANONICAL_COMMUNITY_TYPES.has(community.communityType)) {
    pushIssue(
      issues.errors,
      "error",
      `${label}: communityType debe ser uno de ${[...CANONICAL_COMMUNITY_TYPES].join(", ")}.`,
    );
  }

  if (!CANONICAL_EVENT_FORMATS.has(community.eventFormat)) {
    pushIssue(
      issues.errors,
      "error",
      `${label}: eventFormat debe ser uno de ${[...CANONICAL_EVENT_FORMATS].join(", ")}.`,
    );
  }

  // geographicScope es opcional: las 600+ fichas previas al issue #402 no lo traen.
  if (
    community.geographicScope !== undefined &&
    !CANONICAL_GEOGRAPHIC_SCOPES.has(community.geographicScope)
  ) {
    pushIssue(
      issues.errors,
      "error",
      `${label}: geographicScope debe ser uno de ${[...CANONICAL_GEOGRAPHIC_SCOPES].join(", ")}.`,
    );
  }

  if (!isValidCalendarDate(community.lastReviewed ?? "")) {
    pushIssue(
      issues.errors,
      "error",
      `${label}: lastReviewed debe usar el formato dd/mm/yyyy y ser una fecha real.`,
    );
  }

  if (isNonEmptyString(community.communityUrl) && !isValidUrl(community.communityUrl)) {
    pushIssue(
      issues.errors,
      "error",
      `${label}: communityUrl debe ser una URL absoluta válida.`,
    );
  }

  if (!Array.isArray(community.tags)) {
    pushIssue(issues.errors, "error", `${label}: tags es obligatorio y debe ser un array.`);
  }

  if (!Array.isArray(community.targetAudience)) {
    pushIssue(
      issues.errors,
      "error",
      `${label}: targetAudience es obligatorio y debe ser un array.`,
    );
  }

  if (!Array.isArray(community.langs) || community.langs.length === 0) {
    pushIssue(
      issues.errors,
      "error",
      `${label}: langs es obligatorio y debe ser un array con al menos un idioma.`,
    );
  }

  if (!("displayOnMap" in community) || typeof community.displayOnMap !== "boolean") {
    pushIssue(
      issues.errors,
      "error",
      `${label}: displayOnMap es obligatorio y debe ser boolean.`,
    );
  }

  validateUrlsContainer(community, label, issues);

  if ("mergedIntoId" in community && community.mergedIntoId !== null && !Number.isInteger(community.mergedIntoId)) {
    pushIssue(issues.errors, "error", `${label}: mergedIntoId debe ser un entero o null.`);
  }

  // Autoría (issue #475): el grafo completo se valida aparte, en validateOrganizedByReferences.
  if ("organizedBy" in community && !Array.isArray(community.organizedBy)) {
    pushIssue(issues.errors, "error", `${label}: organizedBy debe ser un array de ids de comunidades.`);
  }

  validateArchivedUrls(community, label, issues);

}

/**
 * Canales archivados (issue #353): el directorio los conserva para avisar a quien intente
 * volver a darlos de alta, así que no pueden duplicarse ni coincidir con un canal activo.
 */
/**
 * `urls` es un **array de pares** `{ url, kind?, label? }` desde #478. Se sigue aceptando el
 * objeto `{ clave: url }` anterior porque los ficheros que no se hayan migrado todavía (y lo
 * que llegue de un issue viejo) tienen que seguir validando: `toUrlEntries` lee los dos.
 */
function isUrlsContainer(value) {
  return Array.isArray(value) || isPlainObject(value);
}

export function validateUrlsContainer(community, label, issues) {
  const { urls } = community;

  if (!isUrlsContainer(urls)) {
    pushIssue(
      issues.errors,
      "error",
      `${label}: urls debe ser un array de pares { url, kind?, label? }.`,
    );
    return;
  }

  // Formato antiguo: se valida como antes, por clave.
  if (isPlainObject(urls)) {
    for (const [key, value] of Object.entries(urls)) {
      if (!ALLOWED_URL_KEYS.has(key)) {
        pushIssue(
          issues.errors,
          "error",
          `${label}: urls contiene una clave no soportada: "${key}".`,
        );
      }

      if (!isValidUrl(value)) {
        pushIssue(
          issues.errors,
          "error",
          `${label}: urls.${key} debe ser una URL absoluta válida.`,
        );
      }
    }
    return;
  }

  const seen = new Set();

  urls.forEach((entry, index) => {
    const at = `urls[${index}]`;

    if (!isPlainObject(entry)) {
      pushIssue(
        issues.errors,
        "error",
        `${label}: ${at} debe ser un objeto { url, kind?, label? }.`,
      );
      return;
    }

    if (!isValidUrl(entry.url)) {
      pushIssue(issues.errors, "error", `${label}: ${at}.url debe ser una URL absoluta válida.`);
    }

    if ("kind" in entry && !URL_KIND_BY_KEY[entry.kind]) {
      pushIssue(
        issues.errors,
        "error",
        `${label}: ${at}.kind no soportado: "${entry.kind}".`,
      );
    }

    // El cajón genérico de eventos manda sobre el dominio: un Luma marcado como `eventsUrl` no
    // cuenta como Luma en el panel ni en el filtro. Se avisa (no se bloquea): quitando el kind,
    // lo resuelve el dominio.
    const inferredKind = typeof entry.url === "string" ? inferKindFromUrl(entry.url) : null;
    if (entry.kind === "eventsUrl" && inferredKind && inferredKind !== "eventsUrl" && URL_KIND_BY_KEY[inferredKind]?.group === "events") {
      pushIssue(
        issues.warnings,
        "warning",
        `${label}: ${at} está marcado como "eventsUrl" genérico, pero su dominio es de "${inferredKind}". Quita el kind para que lo deduzca el dominio.`,
      );
    }

    if ("label" in entry && !isNonEmptyString(entry.label)) {
      pushIssue(issues.errors, "error", `${label}: ${at}.label debe ser un texto no vacío.`);
    }

    // `purpose` dice de qué puerta de `openTo` es este enlace, y solo existe en
    // `collaborate`: en cualquier otro kind no significa nada y nadie lo pintaría.
    if ("purpose" in entry) {
      if (!COLLABORATE_PURPOSES.includes(entry.purpose)) {
        pushIssue(
          issues.errors,
          "error",
          `${label}: ${at}.purpose no soportado: "${entry.purpose}". Admitidos: ${COLLABORATE_PURPOSES.join(", ")}.`,
        );
      } else if ((entry.kind ?? inferKindFromUrl(entry.url ?? "")) !== "collaborate") {
        pushIssue(
          issues.errors,
          "error",
          `${label}: ${at}.purpose solo se admite en entradas de kind "collaborate".`,
        );
      }
    }

    // La misma URL dos veces no es un canal más: es la que se queda sin actualizar cuando
    // alguien cambia una de las dos.
    const normalized = typeof entry.url === "string" ? entry.url.trim().toLowerCase() : null;
    if (normalized) {
      if (seen.has(normalized)) {
        pushIssue(issues.errors, "error", `${label}: ${at}.url está repetida en urls.`);
      }
      seen.add(normalized);
    }
  });

  // Dos entradas del mismo `kind` son el caso que motivó el cambio (el Meetup de un GDG y su
  // DevFest), pero solo se distinguen si al menos una lleva etiqueta propia.
  //
  // `ote` queda fuera: ese canal **no se pinta** como enlace en la ficha —lo lee la sección de
  // eventos, que elige por contenido cuál enseña (`selectActiveFeedIndex`)—, así que dos feeds
  // no se "leen igual" en ninguna parte. Es el caso de DevBcn: la agenda de su organización y
  // el feed de su edición de 2027.
  const byKind = new Map();
  for (const entry of urls) {
    if (!isPlainObject(entry) || !URL_KIND_BY_KEY[entry.kind] || entry.kind === "ote") continue;
    const list = byKind.get(entry.kind) ?? [];
    list.push(entry);
    byKind.set(entry.kind, list);
  }
  for (const [kind, list] of byKind) {
    if (list.length > 1 && list.every((entry) => !isNonEmptyString(entry.label) && !entry.purpose)) {
      pushIssue(
        issues.warnings,
        "warning",
        `${label}: urls tiene ${list.length} entradas de kind "${kind}" y ninguna con label ni purpose: en la ficha se leerán todas igual.`,
      );
    }
  }
}

function validateArchivedUrls(community, label, issues) {
  if (!("archivedUrls" in community)) return;

  if (!Array.isArray(community.archivedUrls)) {
    pushIssue(issues.errors, "error", `${label}: archivedUrls debe ser un array de URLs.`);
    return;
  }

  const activeUrls = new Set(
    [community.communityUrl, ...Object.values(community.urls ?? {})]
      .filter(isNonEmptyString)
      .map((url) => url.trim())
  );
  const seen = new Set();

  for (const value of community.archivedUrls) {
    if (!isValidUrl(value)) {
      pushIssue(
        issues.errors,
        "error",
        `${label}: archivedUrls contiene un valor que no es una URL absoluta válida: ${JSON.stringify(value)}.`,
      );
      continue;
    }

    const url = value.trim();

    if (seen.has(url)) {
      pushIssue(issues.errors, "error", `${label}: archivedUrls contiene la URL duplicada ${url}.`);
    }
    seen.add(url);

    if (activeUrls.has(url)) {
      pushIssue(
        issues.errors,
        "error",
        `${label}: ${url} está a la vez en archivedUrls y como canal activo.`,
      );
    }
  }
}

function getChangedCommunities(currentCommunities, baselineCommunities) {
  if (!Array.isArray(baselineCommunities)) {
    return [];
  }

  const baselineById = new Map();

  for (const community of baselineCommunities) {
    if (isPlainObject(community) && Number.isInteger(community.id)) {
      baselineById.set(community.id, stableStringify(community));
    }
  }

  return currentCommunities
    .filter((community) => {
      if (!isPlainObject(community) || !Number.isInteger(community.id)) {
        return true;
      }

      const baselineSerialized = baselineById.get(community.id);
      return baselineSerialized !== stableStringify(community);
    })
    .map((community) => ({
      community,
      isNew: !isPlainObject(community) || !Number.isInteger(community.id) || !baselineById.has(community.id),
    }));
}

function printIssues(title, entries) {
  if (entries.length === 0) {
    return;
  }

  console.error(`\n${title}`);

  for (const entry of entries) {
    console.error(`- ${entry.message}`);
  }
}

function validateCommunitiesMeta(meta, issues, communities, deletedCommunities) {
  if (!isPlainObject(meta)) {
    pushIssue(issues.errors, "error", "communities.meta.json debe ser un objeto.");
    return;
  }

  if (!Number.isInteger(meta.nextCommunityId) || meta.nextCommunityId < 1) {
    pushIssue(issues.errors, "error", "communities.meta.json.nextCommunityId debe ser un entero mayor que 0.");
    return;
  }

  const allIds = [];
  if (Array.isArray(communities)) {
    for (const community of communities) {
      if (isPlainObject(community) && Number.isInteger(community.id)) {
        allIds.push(community.id);
      }
    }
  }

  if (Array.isArray(deletedCommunities)) {
    for (const entry of deletedCommunities) {
      if (isPlainObject(entry) && Number.isInteger(entry.id)) {
        allIds.push(entry.id);
      }
    }
  }

  const maxKnownId = allIds.length > 0 ? Math.max(...allIds) : 0;
  if (meta.nextCommunityId <= maxKnownId) {
    pushIssue(
      issues.errors,
      "error",
      `communities.meta.json.nextCommunityId debe ser mayor que cualquier ID conocido. Valor actual: ${meta.nextCommunityId}, máximo detectado: ${maxKnownId}.`,
    );
  }
}

function validateDeletedCommunities(entries, issues, activeCommunities) {
  if (!Array.isArray(entries)) {
    pushIssue(issues.errors, "error", "deleted-communities.json debe ser un array JSON.");
    return;
  }

  const activeIds = new Set(
    Array.isArray(activeCommunities)
      ? activeCommunities
        .filter((community) => isPlainObject(community) && Number.isInteger(community.id))
        .map((community) => community.id)
      : [],
  );
  const repeatedDeletedIds = new Map();

  entries.forEach((entry, index) => {
    const prefix = `deletedCommunities[${index}]`;

    if (!isPlainObject(entry)) {
      pushIssue(issues.errors, "error", `${prefix} debe ser un objeto.`);
      return;
    }

    if (!Number.isInteger(entry.id) || entry.id < 0) {
      pushIssue(issues.errors, "error", `${prefix}.id debe ser un entero mayor o igual que 0.`);
    }

    if (!isNonEmptyString(entry.name)) {
      pushIssue(issues.errors, "error", `${prefix}.name debe ser un string no vacío.`);
    }

    if (!isValidCalendarDate(entry.deletedAt ?? "")) {
      pushIssue(issues.errors, "error", `${prefix}.deletedAt debe usar el formato dd/mm/yyyy y ser una fecha real.`);
    }

    if (!isNonEmptyString(entry.removalReason)) {
      pushIssue(issues.warnings, "warning", `${prefix}.removalReason conviene rellenarlo para mantener trazabilidad.`);
    }

    if ("communityUrl" in entry && entry.communityUrl !== "" && !isValidUrl(entry.communityUrl)) {
      pushIssue(issues.errors, "error", `${prefix}.communityUrl debe ser una URL absoluta válida cuando exista.`);
    }

    if ("deletedFromIssue" in entry && entry.deletedFromIssue !== null) {
      if (!Number.isInteger(entry.deletedFromIssue) || entry.deletedFromIssue < 1) {
        pushIssue(issues.errors, "error", `${prefix}.deletedFromIssue debe ser null o un entero mayor que 0.`);
      }
    }

    if (Number.isInteger(entry.id)) {
      repeatedDeletedIds.set(entry.id, (repeatedDeletedIds.get(entry.id) ?? 0) + 1);

      if (activeIds.has(entry.id)) {
        pushIssue(issues.errors, "error", `${prefix}.id entra en conflicto con una comunidad activa.`);
      }
    }
  });

  for (const [id, count] of repeatedDeletedIds.entries()) {
    if (count > 1) {
      pushIssue(issues.errors, "error", `deleted-communities.json contiene el ID duplicado ${id} (${count} veces).`);
    }
  }
}

/**
 * Las cifras de población (panel de estadísticas, por habitante) caducan una vez al año. Es un
 * aviso, no un error: unas cifras de hace un año siguen sirviendo, y bloquear un alta de
 * comunidad por esto sería castigar a quien no tiene nada que ver.
 */
export function validatePopulationFreshness(issues, { path = POPULATION_PATH, now = new Date() } = {}) {
  let population;
  try {
    population = JSON.parse(fs.readFileSync(path, "utf-8"));
  } catch {
    issues.warnings.push({ type: "warning", message: `No se pudo leer ${path}: el panel de estadísticas no podrá calcular por habitante.` });
    return;
  }
  if (isPopulationStale(population, now)) {
    issues.warnings.push({
      type: "warning",
      message: `${path}: las cifras de población (a ${population.referenceDate ?? "fecha desconocida"}) tienen sustituto desde el ${populationStaleAfter(population.referenceDate) ?? "?"}. Actualízalas con el anexo provincial del Real Decreto de cifras oficiales del Padrón (BOE).`,
    });
  }
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const issues = { errors: [], warnings: [] };

  let communities;
  let communitiesMeta;
  let deletedCommunities;
  let tags;
  let audience;

  try {
    communities = readCommunities();
    communitiesMeta = readJson(COMMUNITIES_META_PATH);
    deletedCommunities = readDeletedCommunities();
    tags = readJson(TAGS_PATH);
    audience = readJson(AUDIENCE_PATH);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }

  const tagIssues = validateTaxonomy(tags, "tags");
  const audienceIssues = validateTaxonomy(audience, "audience");
  issues.errors.push(...tagIssues.errors, ...audienceIssues.errors);
  issues.warnings.push(...tagIssues.warnings, ...audienceIssues.warnings);
  validateDeletedCommunities(deletedCommunities, issues, communities);
  validateCommunitiesMeta(communitiesMeta, issues, communities, deletedCommunities);
  validatePopulationFreshness(issues);

  if (!Array.isArray(communities)) {
    issues.errors.push({
      type: "error",
      message: "communities.json debe ser un array JSON.",
    });
  } else {
    const knownTagIds = new Set(tags.map((entry) => entry.id));
    const knownAudienceIds = new Set(audience.map((entry) => entry.id));
    const repeatedIds = new Map();

    communities.forEach((community, index) => {
      validateCommunityGlobal(community, index, knownTagIds, knownAudienceIds, issues);

      if (isPlainObject(community) && Number.isInteger(community.id)) {
        repeatedIds.set(community.id, (repeatedIds.get(community.id) ?? 0) + 1);
      }
    });

    for (const [id, count] of repeatedIds.entries()) {
      if (count > 1) {
        issues.errors.push({
          type: "error",
          message: `communities.json contiene el ID duplicado ${id} (${count} veces).`,
        });
      }
    }

    // Fusiones: se valida siempre sobre el listado completo, no solo sobre lo que cambia.
    // Una fusión rota (destino inexistente o también fusionado) deja la ficha prometiendo
    // una comunidad a la que no se puede llegar.
    for (const message of validateMergedReferences(communities)) {
      issues.errors.push({ type: "error", message });
    }

    // Autoría de encuentros recurrentes (issue #475): igual que las fusiones, se valida
    // sobre el listado completo. Un `organizedBy` que apunta a una ficha inexistente deja
    // la ficha diciendo que la organiza alguien a quien no se puede llegar.
    for (const message of validateOrganizedByReferences(communities)) {
      issues.errors.push({ type: "error", message });
    }

    if (options.strictChanged) {
      const baselineCommunities = options.baselineRef
        ? readCommunitiesAtRef(options.baselineRef)
        : null;

      if (!baselineCommunities) {
        issues.warnings.push({
          type: "warning",
          message:
            "No se pudo cargar el baseline para validar solo comunidades modificadas. Se omite la validación estricta diferencial.",
        });
      } else {
        const changedCommunities = getChangedCommunities(communities, baselineCommunities);

        changedCommunities.forEach(({ community, isNew }) => {
          const index = communities.findIndex((entry) => entry?.id === community?.id);
          validateCommunityStrict(community, index, issues, isNew);
        });
      }
    }
  }

  printIssues("Errores de validación", issues.errors);

  if (issues.warnings.length > 0) {
    console.warn("\nAdvertencias");
    for (const entry of issues.warnings) {
      console.warn(`- ${entry.message}`);
    }
  }

  if (issues.errors.length > 0) {
    console.error(
      `\nValidación fallida con ${issues.errors.length} error(es) y ${issues.warnings.length} advertencia(s).`,
    );
    process.exit(1);
  }

  console.log(
    `Validación correcta. ${Array.isArray(communities) ? communities.length : 0} comunidades revisadas.`,
  );

  if (issues.warnings.length > 0) {
    console.log(
      `La validación ha detectado ${issues.warnings.length} advertencia(s) que conviene revisar.`,
    );
  }
}

// El helper se importa desde los tests; sin esta guarda, importarlo lanzaría la validación.
if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
