import { describe, expect, it } from "vitest";
import qrcode from "qrcode-generator";
import { layoutInfographicMap, parseProvinceGeometry, qrPath } from "../src/lib/infographicMap.js";
import { buildProvinceAttributes, projectProvinces } from "../src/lib/statsMapLayers.js";
import { layoutInfographic } from "../src/lib/statsInfographic.js";

const square = (lon, lat, size = 0.5) => [[[lon, lat], [lon + size, lat], [lon + size, lat + size], [lon, lat + size], [lon, lat]]];
const json = { features: [
  { attributes: { CODINE_PRO: 28 }, geometry: { rings: square(-3.7, 40.4) } },
  { attributes: { CODINE_PRO: 38 }, geometry: { rings: square(-16.5, 28.2) } },
  { attributes: { CODINE_PRO: 51 }, geometry: { rings: square(-5.35, 35.88, 0.04) } },
  { attributes: { CODINE_PRO: 99 }, geometry: { rings: square(0, 40) } }, // sin provincia
] };
const ineIndex = new Map([[28, "madrid"], [38, "santa-cruz-de-tenerife"], [51, "ceuta"]]);
const projected = () => projectProvinces(parseProvinceGeometry(json, ineIndex));
const attributesOf = (provinces, counts) => buildProvinceAttributes(provinces, {
  counts: new Map(Object.entries(counts)), rates: null, classOf: () => -1, selected: new Set(), nameOf: (id) => id.toUpperCase(),
});

describe("parseProvinceGeometry", () => {
  it("casa por código INE, descarta lo demás y marca Canarias", () => {
    const provinces = parseProvinceGeometry(json, ineIndex);
    expect(provinces.map((p) => [p.provinceId, p.canarias])).toEqual([["madrid", false], ["santa-cruz-de-tenerife", true], ["ceuta", false]]);
  });
});

describe("layoutInfographicMap", () => {
  const provinces = projected();
  const attributes = attributesOf(provinces, { madrid: 70, "santa-cruz-de-tenerife": 40, ceuta: 0 });
  const map = layoutInfographicMap({ provinces, attributes, x: 100, y: 200, width: 600 });

  it("dos imágenes (península y Canarias) con lo que ArcGIS tiene que pintar", () => {
    const images = map.elements.filter((element) => element.type === "image");
    expect(images.map((image) => image.view)).toEqual(["main", "canarias"]);
    const [main, canarias] = images;
    expect(main).toMatchObject({ x: 100, y: 200, width: 600 });
    expect(main.height).toBeCloseTo(map.height);
    // Canarias abajo a la izquierda, dentro del mapa.
    expect(canarias.x).toBe(100);
    expect(canarias.y + canarias.height).toBeCloseTo(200 + map.height);
    expect(canarias.width).toBeLessThan(600 * 0.3);
    expect(main.render.stops.at(-1)).toEqual({ value: 70, size: 42 });
  });

  it("los números van en vectorial sobre su provincia, cada una en su vista", () => {
    const texts = map.elements.filter((element) => element.type === "text");
    const madrid = texts.find((element) => element.text === "70");
    const tenerife = texts.find((element) => element.text === "40");
    expect(madrid.x).toBeGreaterThan(100 + 600 * 0.5);
    expect(madrid.y).toBeLessThan(200 + map.height * 0.6);
    const canarias = map.elements.find((element) => element.view === "canarias");
    expect(tenerife.x).toBeGreaterThan(canarias.x);
    expect(tenerife.x).toBeLessThan(canarias.x + canarias.width);
    expect(tenerife.y).toBeGreaterThan(canarias.y);
  });

  it("con una provincia filtrada, sólo se escribe la suya, aunque no quepa en el círculo", () => {
    const rows = attributesOf(provinces, { madrid: 70, "santa-cruz-de-tenerife": 2, ceuta: 0 })
      .map((row) => ({ ...row, selected: row.provinceId === "santa-cruz-de-tenerife" ? 1 : 0 }));
    const filtered = layoutInfographicMap({ provinces, attributes: rows, x: 0, y: 0, width: 600 });
    const numbers = filtered.elements.filter((element) => element.type === "text" && /^\d+$/.test(element.text));
    expect(numbers.map((element) => element.text)).toEqual(["2"]);
    expect(numbers[0].halo).toBe("#ffffff");
  });

  it("Ceuta lleva su nombre aunque no tenga comunidades", () => {
    const ceuta = map.elements.find((element) => element.text === "CEUTA");
    expect(ceuta).toBeTruthy();
    expect(ceuta.y).toBeGreaterThan(200 + map.height * 0.8);
  });

  it("con las sedes no hay texto encima: donuts y números los pinta ArcGIS, que es quien agrupa", () => {
    const venues = layoutInfographicMap({ provinces, attributes, x: 0, y: 0, width: 600, venues: true });
    expect(venues.elements.filter((element) => element.type === "text")).toEqual([]);
    const [main] = venues.elements.filter((element) => element.type === "image");
    expect(main.render).toMatchObject({ venues: true });
    expect(main.render.donutMin).toBeGreaterThanOrEqual(14);
    expect(main.render.labelSize).toBeGreaterThan(0);
  });
});

describe("qrPath", () => {
  const qr = qrcode(0, "M");
  qr.addData("https://directory.communitybuilders.dev/es/?pr=malaga&view=stats");
  qr.make();
  const matrix = { count: qr.getModuleCount(), isDark: (r, c) => qr.isDark(r, c) };

  it("módulos de píxeles enteros y un tamaño real que no pasa del pedido", () => {
    const { d, size } = qrPath(matrix, { x: 10.4, y: 20.6, size: 170 });
    expect(size).toBeLessThanOrEqual(170);
    expect(size % (matrix.count + 4)).toBe(0);
    expect(d).not.toMatch(/\.\d/);
  });
});

describe("layoutInfographic con mapa y QR", () => {
  const provinces = projected();
  const qr = qrcode(0, "M");
  qr.addData("https://directory.communitybuilders.dev/es/?view=stats");
  qr.make();
  const matrix = { count: qr.getModuleCount(), isDark: (r, c) => qr.isDark(r, c) };
  for (const format of ["portrait", "landscape"]) {
    it(`${format}: el mapa cabe y el QR va arriba a la derecha, sin pisar título ni mapa`, () => {
      const layout = layoutInfographic({
        format,
        header: { brand: "Directorio", title: "Comunidades tech en España", subtitle: "", total: "402", totalCaption: "Estado: Activa" },
        footer: { source: "Datos del 29 dic 2026 · directory.communitybuilders.dev · CC BY 4.0", url: "https://directory.communitybuilders.dev/es/?view=stats" },
        qr: matrix,
        charts: [{ kind: "map", field: "map", title: "Comunidades por provincia", provinces, attributes: attributesOf(provinces, { madrid: 70 }),
          byRate: false, legendTitle: "Por 100.000 hab.", legend: [], sizeTitle: "Comunidades", notes: [{ text: "IGN · Esri España" }] }],
      });
      expect(layout.dropped).toEqual([]);
      const qrElement = layout.elements.find((element) => element.crisp);
      expect(qrElement).toBeTruthy();
      const qrPoints = [...qrElement.d.matchAll(/M(\d+) (\d+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
      const qrLeft = Math.min(...qrPoints.map(([x]) => x));
      const qrBottom = Math.max(...qrPoints.map(([, y]) => y));
      // El texto de la cabecera acaba antes del QR, y el mapa empieza por debajo.
      for (const element of layout.elements.filter((e) => e.type === "text" && e.y < qrBottom)) {
        expect(element.x + element.text.length * element.size * 0.55).toBeLessThan(qrLeft + 4);
      }
      const images = layout.elements.filter((element) => element.type === "image");
      expect(images).toHaveLength(2);
      for (const element of images) expect(element.y).toBeGreaterThan(qrBottom);
      // La leyenda de tamaño: círculos que caben en la imagen.
      const circles = layout.elements.filter((element) => element.type === "circle");
      expect(circles.length).toBeGreaterThan(0);
      for (const circle of circles) expect(circle.x + circle.r).toBeLessThanOrEqual(layout.width);
    });
  }
});

describe("fitsInCircle", async () => {
  const { fitsInCircle } = await import("../src/lib/infographicMap.js");
  it("dos cifras de 13 px no caben en 20 px, sí en 30", () => {
    expect(fitsInCircle(14, 20, 13)).toBe(false);
    expect(fitsInCircle(14, 30, 13)).toBe(true);
    expect(fitsInCircle(9, 15, 13)).toBe(true);
  });
});
