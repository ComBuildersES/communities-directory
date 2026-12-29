import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildFavoritesFilters,
  isFavorite,
  normalizeFavoriteIds,
  parseFavorites,
  serializeFavorites,
  toggleFavorite,
} from "../src/lib/favoriteCommunities.js";
import { buildDirectoryStatePath, parseDirectoryFilters } from "../src/lib/communitySubmission.js";
import { searchFaceted } from "../src/data/searchFaceted.js";
import { buildInverseIndex } from "../src/data/invertedindex.js";

describe("favoritas: lógica pura", () => {
  it("guarda ids enteros, sin duplicados, y la última guardada primero", () => {
    let ids = [];
    ids = toggleFavorite(ids, 33);
    ids = toggleFavorite(ids, 145);
    expect(ids).toEqual([145, 33]);
    expect(isFavorite(ids, 33)).toBe(true);
    expect(isFavorite(ids, "33")).toBe(true);
    ids = toggleFavorite(ids, 33);
    expect(ids).toEqual([145]);
  });

  it("no guarda una comunidad sin id (alta todavía sin publicar)", () => {
    expect(toggleFavorite([1], null)).toEqual([1]);
    expect(toggleFavorite([1], undefined)).toEqual([1]);
    expect(isFavorite([1], null)).toBe(false);
  });

  it("normaliza lo que llega: cadenas numéricas sí, basura no", () => {
    expect(normalizeFavoriteIds(["3", 3, 0, -2, 1.5, "x", null, 7])).toEqual([3, 7]);
    expect(normalizeFavoriteIds("3")).toEqual([]);
  });

  it("ida y vuelta por localStorage, y un valor ilegible no rompe la página", () => {
    expect(parseFavorites(serializeFavorites([5, 2]))).toEqual([5, 2]);
    expect(parseFavorites("[4,4,9]")).toEqual([4, 9]);
    expect(parseFavorites("{roto")).toEqual([]);
    expect(parseFavorites(null)).toEqual([]);
  });
});

describe("favoritas: la lista es un enlace", () => {
  it("el enlace lleva los ids y vuelve a dar la misma lista", () => {
    const filters = buildFavoritesFilters([33, 145]);
    const path = buildDirectoryStatePath({ pathname: "/es/", filters, sortOrder: null });
    expect(path).toBe("/es/?ids=33,145");
    expect(parseDirectoryFilters(path.slice(path.indexOf("?")))).toEqual({ id: ["33", "145"] });
  });

  it("con una lista, status=active no se omite: sin `s` la lista enseña todos los estados", () => {
    const path = buildDirectoryStatePath({
      pathname: "/es/",
      filters: { id: ["33"], status: ["active"] },
      sortOrder: null,
    });
    expect(new URLSearchParams(path.slice(path.indexOf("?"))).get("s")).toBe("active");
    // Sin lista, el default se sigue omitiendo para que las URLs sean cortas.
    expect(buildDirectoryStatePath({ pathname: "/es/", filters: { status: ["active"] }, sortOrder: null }))
      .toBe("/es/");
  });

  it("filtra por id con el índice invertido, incluidas las inactivas", () => {
    const data = [
      { id: 1, status: "active" },
      { id: 2, status: "inactive" },
      { id: 3, status: "active" },
    ];
    const result = searchFaceted(data, buildInverseIndex(data), buildFavoritesFilters([2, 3]));
    expect(result.map((community) => community.id)).toEqual([2, 3]);
  });
});

describe("favoritas: store", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

  const stubStorage = (saved, { blocked = false } = {}) => {
    const fail = () => { throw new Error("SecurityError"); };
    vi.stubGlobal("window", {
      addEventListener: () => {},
      localStorage: {
        getItem: blocked ? fail : (key) => saved.get(key) ?? null,
        setItem: blocked ? fail : (key, value) => saved.set(key, value),
        removeItem: blocked ? fail : (key) => saved.delete(key),
      },
    });
  };

  it("recuerda las favoritas al volver a cargar la página", async () => {
    const saved = new Map();
    stubStorage(saved);
    let { useFavoritesStore: store } = await import("../src/stores/favorites.store.js");
    store.getState().toggleFavorite(33);
    vi.resetModules();
    ({ useFavoritesStore: store } = await import("../src/stores/favorites.store.js"));
    expect(store.getState().favoriteIds).toEqual([33]);
    store.getState().toggleFavorite(33);
    expect(saved.size).toBe(0);
  });

  it("con el almacenamiento bloqueado, guardar sigue funcionando durante la sesión", async () => {
    stubStorage(new Map(), { blocked: true });
    const { useFavoritesStore: store } = await import("../src/stores/favorites.store.js");
    expect(store.getState().favoriteIds).toEqual([]);
    store.getState().toggleFavorite(8);
    expect(store.getState().favoriteIds).toEqual([8]);
  });
});

describe("favoritas: la invitación a contribuir", () => {
  it("en una lista no dice que falten etiquetas: no es un recorte por filtros", async () => {
    const { resolveAddCommunityCTAVariant, ADD_COMMUNITY_CTA_VARIANTS } = await import("../src/lib/addCommunityCTA.js");
    expect(resolveAddCommunityCTAVariant({ filters: { id: ["33"] }, resultCount: 1, totalCount: 400 }))
      .toBe(ADD_COMMUNITY_CTA_VARIANTS.DEFAULT);
    expect(resolveAddCommunityCTAVariant({ filters: { tags: ["python"] }, resultCount: 1, totalCount: 400 }))
      .toBe(ADD_COMMUNITY_CTA_VARIANTS.FILTERED);
  });
});
