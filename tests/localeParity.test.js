import { describe, expect, it } from "vitest";

import en from "../src/i18n/locales/en.json";
import es from "../src/i18n/locales/es.json";

/**
 * El explorador de temáticas se publicó sin su bloque en `en.json`, y nadie se enteró: los
 * componentes llamaban a `t()` con un `defaultValue` en castellano, así que una clave que
 * faltaba se veía perfecta en `/es/` y salía en castellano dentro de `/en/` sin romper nada.
 *
 * Esto convierte ese silencio en un test que falla.
 */
const PLURAL_SUFFIXES = new Set(["zero", "one", "two", "few", "many", "other"]);

function flatten(value, prefix = "") {
  return Object.entries(value).flatMap(([key, entry]) =>
    entry && typeof entry === "object" && !Array.isArray(entry)
      ? flatten(entry, `${prefix}${key}.`)
      : [`${prefix}${key}`]
  );
}

/** `title_one` y `title_other` son la misma cadena traducible en dos idiomas con reglas de plural distintas. */
function baseKey(key) {
  const [stem, suffix] = [key.slice(0, key.lastIndexOf("_")), key.slice(key.lastIndexOf("_") + 1)];
  return stem && PLURAL_SUFFIXES.has(suffix) ? stem : key;
}

const esKeys = new Set(flatten(es).map(baseKey));
const enKeys = new Set(flatten(en).map(baseKey));

// Traducción aplazada hasta el cierre de la mejora de fichas al día.
const PENDING_CARD_TRANSLATIONS = new Set([
  "communityCard.quality.complete",
  "communityCard.quality.current",
  "communityCard.quality.currentHelp",
  "communityCard.quality.expired",
  "communityCard.quality.expiredHelp",
  "communityCard.quality.expiredTitle",
  "communityCard.quality.missing",
  "communityCard.quality.noReviewDate",
  "communityCard.quality.pending",
  "communityCard.quality.pendingHelp",
  "communityCard.quality.progressLabel",
  "communityCard.quality.reviewDate",
  "communityCard.quality.upToDate",
  "communityCard.quality.upToDateHelp",
  "communityCard.quality.validated",
  "communityCard.quality.validatedTitle",
  "communityModal.cardQuality.missing",
  "communityModal.cardQuality.nextReview",
  "communityModal.cardQuality.renewOn",
  "communityModal.cardQuality.review",
  "contribution.cardReview.missing.audience",
  "contribution.cardReview.missing.contact",
  "contribution.cardReview.missing.description",
  "contribution.cardReview.missing.events",
  "contribution.cardReview.missing.format",
  "contribution.cardReview.missing.location",
  "contribution.cardReview.missing.topics",
  "contribution.cardReview.title",
  "resultsBar.sort.label",
  "resultsBar.sort.recent",
  "resultsBar.sort.upToDate",
]);

const PENDING_MODAL_TRANSLATIONS = [
  "communityModal.aboutRecord",
  "communityModal.communityData",
  "communityModal.jumpToEvents",
  "communityModal.previousNames",
  "communityModal.linksAndContact",
  "communityModal.oteEvents.emptyFromSource",
  "communityModal.sendEmail",
  "communityModal.unreportedFormat",
  "communityModal.venues",
  "communityModal.viewVenueOnMap",
  "communityModal.viewVenuesOnMap",
];

const PENDING_SEARCH_TRANSLATIONS = [
  "mobileFilters.back",
  "mobileFilters.clear",
  "mobileFilters.clearFacet",
  "mobileFilters.communityType",
  "mobileFilters.eventFormat",
  "mobileFilters.parentCommunity",
  "mobileFilters.resetStatus",
  "mobileFilters.selected",
  "mobileFilters.showMap",
  "mobileFilters.unselected",
  "resultsBar.anyStatus",
  "resultsBar.clearFilters",
  "resultsBar.clearGroup",
  "resultsBar.closeFilters",
  "resultsBar.groupLabel.tags",
  "resultsBar.groupLabel.targetAudience",
  "resultsBar.moreFilters",
  "resultsBar.sort.short",
  "tagSearch.compactPlaceholder",
];

describe("paridad entre locales", () => {
  it("cada clave del castellano existe en inglés o tiene una traducción aplazada", () => {
    expect(new Set([...esKeys].filter((key) => !enKeys.has(key)))).toEqual(
      new Set([...PENDING_CARD_TRANSLATIONS, ...PENDING_MODAL_TRANSLATIONS, ...PENDING_SEARCH_TRANSLATIONS])
    );
  });

  it("cada clave del inglés existe en castellano", () => {
    expect([...enKeys].filter((key) => !esKeys.has(key)).sort()).toEqual([]);
  });

  it("ninguna cadena del inglés se quedó con el texto castellano", () => {
    // Los nombres propios y las siglas coinciden a propósito ("Community Builders", "ES").
    const shared = flatten(es).filter((key) => {
      const value = read(en, key);
      return typeof value === "string" && value === read(es, key) && value.split(" ").length > 3;
    });

    expect(shared).toEqual([]);
  });
});

function read(source, key) {
  return key.split(".").reduce((node, part) => (node == null ? node : node[part]), source);
}
