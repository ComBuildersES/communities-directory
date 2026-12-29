import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildTagFamilyIndex, TAG_FAMILIES, tagFamiliesOf } from "../src/lib/tagFamilies.js";
import { searchFaceted } from "../src/data/searchFaceted.js";
import { buildInverseIndex } from "../src/data/invertedindex.js";

const read = (path) => JSON.parse(readFileSync(path, "utf8"));

describe("familias de temática", () => {
  // Una categoría nueva en el catálogo sin su familia aquí dejaría esas temáticas fuera de
  // cualquier familia en silencio.
  for (const path of ["public/data/tags.json", "public/data/tags.en.json"]) {
    it(`cada categoría de ${path} tiene familia`, () => {
      const index = buildTagFamilyIndex(read(path));
      const orphans = read(path).filter((tag) => !index.has(tag.id.toLowerCase())).map((tag) => `${tag.id} (${tag.category})`);
      expect(orphans).toEqual([]);
    });
  }

  it("los dos catálogos dan la misma familia a cada temática", () => {
    const es = buildTagFamilyIndex(read("public/data/tags.json"));
    const en = buildTagFamilyIndex(read("public/data/tags.en.json"));
    for (const [tag, family] of es) expect({ tag, family: en.get(tag) }).toEqual({ tag, family });
  });

  it("ids únicos", () => {
    expect(new Set(TAG_FAMILIES.map((family) => family.id)).size).toBe(TAG_FAMILIES.length);
  });

  it("familias sin repetir y en orden fijo; las generalistas, sin familia", () => {
    const index = new Map([["owasp", "security"], ["arduino", "hardware"], ["pentesting", "security"]]);
    expect(tagFamiliesOf({ tags: ["pentesting", "arduino", "owasp"] }, index)).toEqual(["security", "hardware"]);
    expect(tagFamiliesOf({ tags: ["owasp"], matchesAllTags: true }, index)).toEqual([]);
  });

  it("el filtro por familia incluye a las generalistas, como el de temática", () => {
    const data = [
      { id: 1, tagFamilies: ["security"] },
      { id: 2, tagFamilies: ["hardware"] },
      { id: 3, tagFamilies: [], matchesAllTags: true },
    ];
    const index = buildInverseIndex(data);
    expect(searchFaceted(data, index, { tagFamilies: ["security"] }).map((c) => c.id)).toEqual([1, 3]);
  });
});
