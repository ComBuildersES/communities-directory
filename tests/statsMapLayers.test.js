import { describe, expect, it } from "vitest";
import {
  buildProvinceAttributes,
  findProvinceAt,
  pointInRings,
  sizeForCount,
  buildSizeStops,
  donutLabelFrom,
  venueSizeStops,
  labelThreshold,
  mercatorAspect,
  projectProvinces,
  provinceAnchor,
  STATS_CANARIAS_EXTENT,
  STATS_INSET_WIDTH,
  STATS_MAP_EXTENT,
  toWebMercator,
} from "../src/lib/statsMapLayers.js";

describe("toWebMercator", () => {
  it("proyecta el origen y Madrid", () => {
    expect(toWebMercator([0, 0])).toEqual([0, 0]);
    const [x, y] = toWebMercator([-3.7038, 40.4168]);
    expect(x).toBeCloseTo(-412305, -2);
    expect(y).toBeCloseTo(4926700, -3);
  });
});

describe("provinceAnchor", () => {
  it("es el centroide del anillo mayor, no de todos", () => {
    const big = [[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]];
    const islet = [[10, 10], [10.2, 10], [10.2, 10.2], [10, 10.2], [10, 10]];
    const [x, y] = provinceAnchor([islet, big]);
    expect(x).toBeCloseTo(2);
    expect(y).toBeCloseTo(2);
  });

  it("no depende del sentido del anillo", () => {
    const ring = [[0, 0], [0, 2], [2, 2], [2, 0], [0, 0]];
    const [x, y] = provinceAnchor([ring]);
    expect(x).toBeCloseTo(1);
    expect(y).toBeCloseTo(1);
  });

  it("sin anillos no hay ancla", () => {
    expect(provinceAnchor([])).toBeNull();
  });
});

describe("encuadre", () => {
  it("el recuadro de Canarias acaba antes de Huelva", () => {
    const width = STATS_MAP_EXTENT.xmax - STATS_MAP_EXTENT.xmin;
    expect(STATS_MAP_EXTENT.xmin + width * STATS_INSET_WIDTH).toBeLessThan(-7.45);
    expect(mercatorAspect(STATS_CANARIAS_EXTENT)).toBeGreaterThan(2);
  });

  it("caben Ceuta, Melilla y Baleares", () => {
    expect(STATS_MAP_EXTENT.ymin).toBeLessThan(35.26);
    expect(STATS_MAP_EXTENT.xmax).toBeGreaterThan(4.33);
  });
});

describe("buildProvinceAttributes", () => {
  it("lleva recuento, tasa, clase y selección", () => {
    const provinces = projectProvinces([
      { provinceId: "madrid", rings: [[[-4, 40], [-3, 40], [-3, 41], [-4, 41], [-4, 40]]] },
      { provinceId: "soria", rings: [[[-3, 41], [-2, 41], [-2, 42], [-3, 42], [-3, 41]]] },
    ]);
    expect(provinces[0].anchor).toEqual(toWebMercator([-3.5, 40.5]).map((v) => expect.closeTo(v, -3)));
    const rows = buildProvinceAttributes(provinces, {
      counts: new Map([["madrid", 80]]),
      rates: new Map([["madrid", 1.1], ["soria", 0]]),
      classOf: (id) => (id === "madrid" ? 4 : -1),
      selected: new Set(["soria"]),
      nameOf: (id) => id.toUpperCase(),
    });
    expect(rows).toEqual([
      { ObjectID: 1, provinceId: "madrid", name: "MADRID", count: 80, rate: 1.1, cls: 4, selected: 0 },
      { ObjectID: 2, provinceId: "soria", name: "SORIA", count: 0, rate: 0, cls: -1, selected: 1 },
    ]);
  });
});

describe("buildSizeStops", () => {
  it("crece con la raíz: el área es proporcional al recuento", () => {
    const stops = buildSizeStops(100, { maxSize: 40, minSize: 1 });
    expect(stops.at(-1)).toEqual({ value: 100, size: 40 });
    const quarter = stops.find((stop) => stop.value === 20);
    expect(quarter.size).toBeCloseTo(40 * Math.sqrt(0.2), 1);
  });

  it("sin valores repetidos con máximos pequeños", () => {
    const values = buildSizeStops(3).map((stop) => stop.value);
    expect(values).toEqual([...new Set(values)]);
    expect(values[0]).toBe(1);
  });

  it("sin datos no hay paradas", () => {
    expect(buildSizeStops(0)).toEqual([]);
  });
});

describe("labelThreshold", () => {
  it("escribe sólo los mayores", () => {
    expect(labelThreshold([90, 50, 30, 10, 9, 8, 7, 6, 5, 1], { top: 4 })).toBe(10);
    expect(labelThreshold([2, 1], { top: 4 })).toBe(3);
    expect(labelThreshold([])).toBe(Infinity);
  });
});

describe("sizeForCount", () => {
  const stops = [{ value: 1, size: 5 }, { value: 10, size: 14 }, { value: 100, size: 40 }];
  it("interpola entre paradas", () => {
    expect(sizeForCount(1, stops)).toBe(5);
    expect(sizeForCount(55, stops)).toBeCloseTo(27);
    expect(sizeForCount(500, stops)).toBe(40);
    expect(sizeForCount(0, stops)).toBe(0);
  });
});

describe("findProvinceAt", () => {
  const square = (x0, y0, size) => [[[x0, y0], [x0 + size, y0], [x0 + size, y0 + size], [x0, y0 + size], [x0, y0]]];
  const polygons = [
    { provinceId: "toledo", rings: square(0, 0, 10) },
    { provinceId: "madrid", rings: square(10, 0, 10) },
  ];

  it("el polígono que contiene el punto", () => {
    expect(findProvinceAt({ screen: { x: 0, y: 0 }, mapPoint: [5, 5], polygons })).toBe("toledo");
    expect(findProvinceAt({ screen: { x: 0, y: 0 }, mapPoint: [15, 5], polygons })).toBe("madrid");
    expect(findProvinceAt({ screen: { x: 0, y: 0 }, mapPoint: [30, 5], polygons })).toBeNull();
  });

  it("un círculo que se sale de su provincia manda sobre el polígono", () => {
    const markers = [{ provinceId: "madrid", x: 100, y: 100, radius: 20 }];
    expect(findProvinceAt({ screen: { x: 85, y: 100 }, mapPoint: [5, 5], markers, polygons })).toBe("madrid");
    expect(findProvinceAt({ screen: { x: 70, y: 100 }, mapPoint: [5, 5], markers, polygons })).toBe("toledo");
  });

  it("entre dos círculos, el más cercano", () => {
    const markers = [
      { provinceId: "a", x: 0, y: 0, radius: 30 },
      { provinceId: "b", x: 20, y: 0, radius: 10 },
    ];
    expect(findProvinceAt({ screen: { x: 15, y: 0 }, markers })).toBe("b");
  });

  it("los huecos de un anillo quedan fuera", () => {
    const withHole = [...square(0, 0, 10), [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]];
    expect(pointInRings([5, 5], withHole)).toBe(false);
    expect(pointInRings([1, 1], withHole)).toBe(true);
  });
});

describe("donutLabelFrom", () => {
  it("el número sólo va donde el hueco del donut lo deja leer", () => {
    const stops = buildSizeStops(60, { maxSize: 40 });
    const from = donutLabelFrom(stops);
    expect(sizeForCount(from, stops) * 0.5).toBeGreaterThanOrEqual(13);
    expect(sizeForCount(from - 1, stops) * 0.5).toBeLessThan(13);
    // Con donuts pequeños no se rotula ninguno.
    expect(donutLabelFrom(buildSizeStops(60, { maxSize: 20 }))).toBe(Infinity);
  });
});

describe("venueSizeStops", () => {
  it("agranda los donuts sin romper la proporción de área entre ellos", () => {
    const stops = buildSizeStops(60, { maxSize: 40 });
    const donuts = venueSizeStops(stops);
    expect(donuts.map((stop) => stop.value)).toEqual(stops.map((stop) => stop.value));
    const last = donuts.at(-1);
    const mid = donuts.at(-2);
    expect((mid.size / last.size) ** 2).toBeCloseTo(mid.value / last.value, 1);
  });
});
