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
