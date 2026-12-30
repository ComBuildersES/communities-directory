import { describe, expect, it } from "vitest";
import { buildTopicSpecialization } from "../src/lib/topicSpecialization.js";

const community = (provinces, tagFamilies, extra = {}) => ({ provinces, tagFamilies, ...extra });
const many = (n, provinces, tagFamilies) => Array.from({ length: n }, () => community(provinces, tagFamilies));

describe("buildTopicSpecialization", () => {
  const data = [
    ...many(5, ["malaga"], ["security"]),
    ...many(5, ["malaga"], ["data"]),
    ...many(2, ["madrid"], ["security"]),
    ...many(18, ["madrid"], ["data"]),
    community(["madrid", "malaga"], ["security"]), // dos sedes: una vez en la zona
    community(["madrid"], ["data"], { matchesAllTags: true }), // generalista: fuera
    community(["madrid"], []), // sin temática: fuera
    ...many(3, ["soria"], ["security"]),
  ];
  const result = buildTopicSpecialization(data, { families: ["security"], domain: ["malaga", "madrid", "soria"] });

  it("la zona cuenta cada comunidad una vez, sin generalistas ni sin temática", () => {
    expect(result.national).toEqual({ total: 34, matching: 11, share: 11 / 34 });
  });

  it("cociente frente a la zona, y sin comparar provincias con poca muestra", () => {
    const malaga = result.byProvince.get("malaga");
    expect(malaga).toMatchObject({ total: 11, matching: 6, sample: true });
    expect(malaga.ratio).toBeCloseTo((6 / 11) / (11 / 34));
    expect(result.byProvince.get("madrid").ratio).toBeLessThan(1);
    expect(result.byProvince.get("soria")).toMatchObject({ total: 3, sample: false, ratio: null });
  });

  it("una provincia de la zona sin comunidades sale con total 0", () => {
    const empty = buildTopicSpecialization([], { families: ["security"], domain: ["cuenca"] });
    expect(empty.byProvince.get("cuenca")).toMatchObject({ total: 0, share: null, sample: false });
  });
});
