import { describe, expect, it } from "vitest";
import { resolveSearchFeeds, resolveZoneFromProvinces } from "../src/lib/searchFeeds.js";

const types = ["conference", "tech-meetup"];
const SITE = "https://directory.communitybuilders.dev";

describe("resolveZoneFromProvinces", () => {
  it("una provincia, su comunidad autónoma o nada", () => {
    expect(resolveZoneFromProvinces(["malaga", "malaga"])).toEqual({ province: "malaga" });
    expect(resolveZoneFromProvinces(["malaga", "sevilla"])).toEqual({ region: "andalucia" });
    expect(resolveZoneFromProvinces(["malaga", "madrid"])).toBeNull();
    expect(resolveZoneFromProvinces([])).toBeNull();
  });
});

describe("resolveSearchFeeds", () => {
  it("sin tipo ni zona no ofrece nada: ningún feed sigue esa búsqueda", () => {
    expect(resolveSearchFeeds({ filters: { status: ["active"], tags: ["python"] }, communityTypes: types }).options).toEqual([]);
    // En la lista (sin mapa) la zona no cuenta.
    expect(resolveSearchFeeds({ filters: {}, communityTypes: types, zoneProvinceIds: null }).options).toEqual([]);
  });

  it("un tipo filtrado da su feed, y no es más amplio si es lo único filtrado", () => {
    const { options, isBroader } = resolveSearchFeeds({ filters: { status: ["active"], communityType: ["conference"] }, communityTypes: types });
    expect(options.map((option) => option.url)).toEqual([`${SITE}/feeds/es/type/conference.xml`]);
    expect(isBroader).toBe(false);
  });

  it("dos tipos o uno inexistente no dan feed de tipo", () => {
    expect(resolveSearchFeeds({ filters: { communityType: types }, communityTypes: types }).options).toEqual([]);
    expect(resolveSearchFeeds({ filters: { communityType: ["nope"] }, communityTypes: types }).options).toEqual([]);
  });

  it("en el mapa, la zona de los pins da sus novedades y su agenda", () => {
    const { options, isBroader } = resolveSearchFeeds({ locale: "en", filters: {}, communityTypes: types, zoneProvinceIds: ["malaga", "granada"] });
    expect(options.map((option) => option.url)).toEqual([
      `${SITE}/feeds/en/region/andalucia.xml`,
      `${SITE}/feeds/en/agenda/region/andalucia.xml`,
    ]);
    expect(isBroader).toBe(false);
  });

  it("avisa de que el feed es más amplio con otros filtros, o con zona y tipo a la vez", () => {
    expect(resolveSearchFeeds({ filters: { tags: ["python"] }, communityTypes: types, zoneProvinceIds: ["malaga"] }).isBroader).toBe(true);
    expect(resolveSearchFeeds({ filters: { communityType: ["conference"] }, communityTypes: types, zoneProvinceIds: ["malaga"] }).isBroader).toBe(true);
  });
});
