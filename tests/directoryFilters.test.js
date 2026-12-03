import { describe, expect, it } from "vitest";
import {
  buildDirectoryStatePath,
  parseDirectoryFilters,
  parseDirectorySort,
} from "../src/lib/communitySubmission.js";

describe("orden de tarjetas compartido", () => {
  it("mantiene el orden explícito junto a los filtros y el enlace de ficha", () => {
    const path = buildDirectoryStatePath({
      pathname: "/es/",
      filters: { tags: ["python"] },
      communityIdentifier: "mi-comunidad",
      sortOrder: "up-to-date",
    });
    const search = path.slice(path.indexOf("?"));
    expect(parseDirectorySort(search)).toBe("up-to-date");
    expect(parseDirectoryFilters(search)).toEqual({ tags: ["python"] });
    expect(new URLSearchParams(search).get("community")).toBe("mi-comunidad");
  });

  it("ignora órdenes desconocidos sin convertirlos en filtros", () => {
    expect(parseDirectorySort("?sort=recent")).toBe("recent");
    expect(parseDirectorySort("?sort=unknown")).toBeNull();
    expect(parseDirectoryFilters("?sort=recent")).toEqual({});
    expect(buildDirectoryStatePath({ pathname: "/es/", sortOrder: "unknown" })).toBe("/es/");
  });
});

describe("consulta por nombre compartida", () => {
  it("conserva consulta, comas, acentos y otros filtros al compartir el enlace", () => {
    const filters = { nameQuery: ["GDG Almería, cloud"], tags: ["python"] };
    const path = buildDirectoryStatePath({ pathname: "/es/", filters });
    expect(path).toContain("q=");
    expect(parseDirectoryFilters(path.slice(path.indexOf("?")))).toEqual(filters);
  });
});

describe("directory langs filters", () => {
  it("serializa langs en la URL usando la clave larga", () => {
    const path = buildDirectoryStatePath({
      pathname: "/es/",
      filters: {
        status: ["active"],
        langs: ["es", "en"],
      },
    });

    expect(path).toBe("/es/?langs=es,en");
  });

  it("parsea langs desde la query string", () => {
    expect(parseDirectoryFilters("?langs=es,en")).toEqual({
      langs: ["es", "en"],
    });
  });
});

describe("filtro de revisión humana", () => {
  it("serializa humanValidated con la clave corta hv", () => {
    const path = buildDirectoryStatePath({
      pathname: "/es/",
      filters: { status: ["active"], humanValidated: ["true"] },
    });

    expect(path).toBe("/es/?hv=true");
  });

  it("parsea hv desde la query string", () => {
    expect(parseDirectoryFilters("?hv=false")).toEqual({
      humanValidated: ["false"],
    });
  });

  /**
   * Es el enlace que necesita un responsable provincial: lo que le queda por revisar.
   * Si la clave no viaja en la URL, ese listado no se puede compartir.
   */
  it("convive con el resto de filtros en la URL", () => {
    const path = buildDirectoryStatePath({
      pathname: "/es/",
      filters: { status: ["active"], tags: ["python"], humanValidated: ["false"] },
    });

    expect(parseDirectoryFilters(path.slice(path.indexOf("?")))).toEqual({
      tags: ["python"],
      humanValidated: ["false"],
    });
  });
});
