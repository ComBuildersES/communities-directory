import { resolveDerivedValueLabel } from "./directoryStats.js";

export const DEFAULT_DIRECTORY_FILTERS = { status: ["active"] };
export const FILTER_MATCH_KEYS = { tags: "tagMatch", targetAudience: "audienceMatch" };

export function getActiveFilterEntries(filters, hasData) {
  const entries = Object.entries(filters).filter(([key, values]) =>
    values.length > 0
    && key !== "tagMatch"
    && key !== "audienceMatch"
    && !(key === "status" && values.length === 1 && values[0] === "active")
  );

  // Quitar el estado predeterminado deja visibles todos los estados en esta sesión.
  if (hasData && !filters.status?.length) entries.unshift(["status", [null]]);
  return entries;
}

const ENUM_FILTERS = ["status", "eventFormat", "communityType", "geographicScope"];

/**
 * Texto de un valor de filtro. Lo comparten los chips de la barra de resultados y las barras
 * del panel de estadísticas: si dijeran cosas distintas, el chip que aparece al pulsar una
 * barra no se reconocería como esa barra.
 */
export function resolveFilterValueLabel(key, value, {
  t, locale = "es", allTags = [], allAudience = [], allCommunities = [],
} = {}) {
  if (value === null) return t("resultsBar.anyStatus", { defaultValue: t("resultsBar.filterLabel.status") });
  if (ENUM_FILTERS.includes(key)) return t(`${key}.${value}`, { defaultValue: value });
  const derivedLabel = resolveDerivedValueLabel(key, value, { t, locale });
  if (derivedLabel !== null) return derivedLabel;
  switch (key) {
    case "tags": return allTags.find((tag) => tag.id === value)?.label ?? value;
    case "tagFamilies": return t(`tagFamilies.${value}`, { defaultValue: value });
    case "targetAudience": return allAudience.find((audience) => audience.id === value)?.label ?? value;
    case "openTo": return t(`openTo.labels.${value}`, { defaultValue: value });
    case "langs": return t(`language.${value}`, { defaultValue: value.toUpperCase() });
    case "humanValidated": return t(String(value) === "true" ? "review.chipReviewed" : "review.chipPending");
    case "parentId": return allCommunities.find((community) => String(community.id) === value)?.name ?? value;
    case "cbMembers": return `@${value}`;
    case "id": return allCommunities.find((community) => String(community.id) === value)?.name ?? `#${value}`;
    case "tagMatch": return t("topicExplorer.all");
    case "audienceMatch": return t("topicExplorer.audience.all");
    default: return value;
  }
}
