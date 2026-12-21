import { expect, it } from "vitest";
import { resolveCommunityFromIdentifier as resolve } from "../src/lib/communitySubmission.js";
import { scoreCommunityNames } from "../src/lib/fuzzyMatch.js";
import { searchFaceted } from "../src/data/searchFaceted.js";
import { buildInverseIndex } from "../src/data/invertedindex.js";

const current = { id: 411, name: "Frontier ALICANTE", previousNames: ["ReactAlicante", "React Alicante"], status: "active" };

it("abre los dos enlaces históricos y prioriza identificadores vigentes", () => {
  for (const key of ["411", "frontier-alicante", "reactalicante", "react-alicante"]) {
    expect(resolve([current], key)).toBe(current);
  }
  const other = { id: 42, name: "React Alicante", previousNames: ["ReactAlicante", "411"] };
  expect(resolve([current, other], "react-alicante")).toBe(other);
  expect(resolve([other, current], "411")).toBe(current);
  expect(resolve([current, other], "reactalicante")).toBeNull();
});

it("encuentra la ficha una vez por sus alias y respeta los demás filtros", () => {
  const index = buildInverseIndex([current]);
  for (const query of ["reactalicante", "React Alicante", "frontier"]) {
    expect(searchFaceted([current], index, { nameQuery: [query] })).toEqual([current]);
    expect(searchFaceted([current], index, { nameQuery: [query], status: ["inactive"] })).toEqual([]);
    expect(scoreCommunityNames(query, current, "direct")).toBeGreaterThan(0);
    expect(scoreCommunityNames(query, current, "related")).toBeNull();
  }
});
