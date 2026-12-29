import { describe, expect, it } from "vitest";
import qrcode from "qrcode-generator";
import { layoutSpainMap, parseProvinceGeometry, qrPath } from "../src/lib/infographicMap.js";
import { layoutInfographic } from "../src/lib/statsInfographic.js";

const square = (lon, lat, size = 0.5) => [[[lon, lat], [lon + size, lat], [lon + size, lat + size], [lon, lat + size], [lon, lat]]];
const json = { features: [
  { attributes: { CODINE_PRO: 28 }, geometry: { rings: square(-3.7, 40.4) } },
  { attributes: { CODINE_PRO: 38 }, geometry: { rings: square(-16.5, 28.2) } },
  { attributes: { CODINE_PRO: 99 }, geometry: { rings: square(0, 40) } }, // sin provincia
] };
const ineIndex = new Map([[28, "madrid"], [38, "santa-cruz-de-tenerife"]]);

describe("parseProvinceGeometry", () => {
  it("casa por código INE, descarta lo demás y marca Canarias", () => {
    const provinces = parseProvinceGeometry(json, ineIndex);
    expect(provinces.map((p) => [p.provinceId, p.canarias])).toEqual([["madrid", false], ["santa-cruz-de-tenerife", true]]);
  });
});

describe("layoutSpainMap", () => {
  const provinces = parseProvinceGeometry(json, ineIndex);
  const map = layoutSpainMap({ provinces, x: 100, y: 200, width: 600, fillOf: () => "#338ced", isSelected: (id) => id === "madrid" });
  const coords = (d) => [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);

  it("todo dentro de su caja, con el alto de la proporción del mapa", () => {
    for (const element of map.elements) {
      for (const [x, y] of coords(element.d)) {
        expect(x).toBeGreaterThanOrEqual(100 - 0.1);
        expect(x).toBeLessThanOrEqual(700 + 0.1);
        expect(y).toBeGreaterThanOrEqual(200 - 0.1);
        expect(y).toBeLessThanOrEqual(200 + map.height + 0.1);
      }
    }
  });

  it("Canarias en el recuadro de abajo a la izquierda, y lo seleccionado encima", () => {
    const [canarias] = map.elements.filter((element) => element.stroke === "#ffffff");
    const [cx, cy] = coords(canarias.d)[0];
    expect(cx).toBeLessThan(100 + 600 * 0.34);
    expect(cy).toBeGreaterThan(200 + map.height / 2);
    const selectedIndex = map.elements.findIndex((element) => element.stroke === "#1f2a37");
    expect(selectedIndex).toBeGreaterThan(map.elements.indexOf(canarias));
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
  const provinces = parseProvinceGeometry(json, ineIndex);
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
        charts: [{ kind: "map", field: "map", title: "Comunidades por provincia", provinces, fillOf: () => "#338ced", isSelected: () => false,
          legendTitle: "Comunidades", legend: [{ color: "#eef1f5", label: "0" }, { color: "#338ced", label: "1–3" }], notes: [{ text: "IGN · Esri España" }] }],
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
      const mapPaths = layout.elements.filter((element) => element.type === "path" && !element.crisp);
      for (const element of mapPaths) {
        for (const m of element.d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)) expect(Number(m[2])).toBeGreaterThan(qrBottom);
      }
    });
  }
});
