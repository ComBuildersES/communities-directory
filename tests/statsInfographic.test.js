import { describe, expect, it } from "vitest";
import { buildInverseIndex } from "../src/data/invertedindex.js";
import { deriveStatsFields, STATS_NONE } from "../src/lib/directoryStats.js";
import {
  buildInfographicCharts,
  buildInfographicCompareCharts,
  buildInfographicMatrixChart,
  describeMatrixInsight,
  buildStatsShareUrl,
  defaultInfographicSelection,
  infographicChartOptions,
  INFOGRAPHIC_FORMATS,
  layoutInfographic,
  wrapText,
} from "../src/lib/statsInfographic.js";
import { buildChartStats } from "../src/lib/statsView.js";
import { buildCompareChart, buildGroups, GROUP_STYLES } from "../src/lib/statsCompare.js";

const community = (id, overrides = {}) => ({
  id, status: "active", communityType: "tech-meetup", eventFormat: "in-person", tags: [], targetAudience: [],
  humanValidated: false, geographicScope: "unknown", ...overrides,
});
const raw = Array.from({ length: 30 }, (_, i) => community(i + 1, {
  communityType: i % 3 === 0 ? "conference" : "tech-meetup",
  locations: i % 5 === 0 ? [] : [{ name: i % 2 ? "Málaga" : "Madrid" }],
}));
const data = raw.map((c) => ({ ...c, ...deriveStatsFields(c) }));
const index = buildInverseIndex(data);
const filters = { status: ["active"] };
const charts = Object.fromEntries(["communityType", "provinces", "eventFormat", "openTo"].map((field) => [field, buildChartStats({ data, index, filters, field })]));
const common = {
  charts, metric: "count", locale: "es",
  options: infographicChartOptions("explore"),
  labelFor: (field, value) => `${field}:${value}`,
  titleFor: (field) => field,
  notesFor: ({ stats }) => (stats.missing ? [{ text: `${stats.missing} sin dato` }] : []),
  colorOf: () => "#000",
};

describe("buildStatsShareUrl", () => {
  it("URL de producción con los mismos filtros, panel y lectura", () => {
    expect(buildStatsShareUrl({ filters: { status: ["active"], communityType: ["conference"] }, panel: "organize", metric: "share", locale: "en" }))
      .toBe("https://directory.communitybuilders.dev/en/?ct=conference&view=stats&panel=organize&metric=share");
    expect(buildStatsShareUrl({ filters: { status: ["active"] } })).toBe("https://directory.communitybuilders.dev/es/?view=stats");
  });

  it("con grupos comparados, la URL abre esa comparación", () => {
    expect(buildStatsShareUrl({ filters: { status: ["active"] }, split: { field: "communityType", values: ["tech-meetup", "conference"] } }))
      .toBe("https://directory.communitybuilders.dev/es/?view=stats&split=ct:tech-meetup,conference");
  });
});

describe("qué gráficas van en la imagen", () => {
  it("las del panel, sin repetir, y no propone de entrada las de muestra insuficiente", () => {
    const fields = infographicChartOptions("explore").map((option) => option.field);
    expect(new Set(fields).size).toBe(fields.length);
    expect(fields).toContain("eventFormat");
    // openTo: nadie lo ha declarado → insuficiente, no se propone.
    expect(defaultInfographicSelection(common.options.filter((o) => charts[o.field]), charts, { max: 10 })).not.toContain("openTo");
  });

  it("las N primeras más «sin dato» al final, y las notas siempre", () => {
    const [chart] = buildInfographicCharts({ ...common, fields: ["provinces"], rows: 1 });
    expect(chart.rows.map((row) => row.label)).toEqual(["provinces:madrid", `provinces:${STATS_NONE}`]);
    expect(chart.rows.at(-1).none).toBe(true);
    expect(chart.hidden).toBe(1);
    const [segments] = buildInfographicCharts({ ...common, fields: ["eventFormat"] });
    expect(segments.segments.map((s) => s.label)).toEqual(["eventFormat:in-person"]);
  });
});

describe("la conclusión como titular", () => {
  const phrase = (insight) => `${insight.key}:${insight.highlight.join(",")}`;

  it("la frase va con la gráfica y las barras que no nombra, en azul claro", () => {
    const [types, provinces] = buildInfographicCharts({ ...common, fields: ["communityType", "provinces"], phrase });
    expect(types.insight).toBe("majority:tech-meetup");
    expect(types.rows.map((row) => [row.label, row.soft])).toEqual([["communityType:tech-meetup", false], ["communityType:conference", true]]);
    // "Sin provincia" nunca se aclara: es un dato, no una barra de relleno.
    expect(provinces.rows.find((row) => row.none).soft).toBe(false);
  });

  it("sin `phrase`, como antes: título y todas en azul", () => {
    const [types] = buildInfographicCharts({ ...common, fields: ["communityType"] });
    expect(types.insight).toBeNull();
    expect(types.rows.every((row) => !row.soft)).toBe(true);
  });

  it("titular en negrita y el nombre del campo encima, en mayúsculas; cabe en todos los formatos", () => {
    for (const format of Object.keys(INFOGRAPHIC_FORMATS)) {
      const result = layoutInfographic({
        format,
        header: { brand: "Directorio", title: "Comunidades tech en España", subtitle: "", total: "30", totalCaption: "de 30" },
        footer: { source: "Datos a 29 dic 2026", url: "https://example.org" },
        charts: buildInfographicCharts({ ...common, fields: ["communityType"], phrase }),
      });
      expect(result.dropped).toEqual([]);
      const kicker = result.elements.find((element) => element.text === "COMMUNITYTYPE");
      const headline = result.elements.find((element) => element.text === "majority:tech-meetup");
      expect(kicker && headline).toBeTruthy();
      expect(headline.weight).toBe(700);
      expect(kicker.y).toBeLessThan(headline.y);
      expect(result.elements.some((element) => element.type === "rect" && element.color === "#a9c4f0")).toBe(true);
    }
  });
});

describe("maquetación", () => {
  it("parte el texto por palabras, corta lo que no tiene espacios y pone «…» si se pasa de líneas", () => {
    const measure = (text) => text.length;
    expect(wrapText("uno dos tres", 7, { measure })).toEqual(["uno dos", "tres"]);
    expect(wrapText("abcdefghij", 4, { measure })).toEqual(["abcd", "efgh", "ij"]);
    expect(wrapText("uno dos tres cuatro", 7, { measure, maxLines: 1 })).toEqual(["uno do…"]);
  });

  const layout = (fields, format) => layoutInfographic({
    format,
    header: { brand: "Directorio", title: "Comunidades tech en España", subtitle: "", total: "30", totalCaption: "de 30" },
    footer: { source: "Datos a 29 dic 2026", url: buildStatsShareUrl({ filters }) },
    charts: buildInfographicCharts({ ...common, fields }),
  });

  it("todo dentro del lienzo y con la URL en el pie", () => {
    for (const format of Object.keys(INFOGRAPHIC_FORMATS)) {
      const result = layout(["communityType", "provinces"], format);
      expect(result.overflow).toBe(false);
      for (const element of result.elements) {
        expect(element.y).toBeLessThanOrEqual(result.height);
        expect(element.x).toBeGreaterThanOrEqual(0);
      }
      expect(result.elements.some((element) => element.text?.includes("view=stats"))).toBe(true);
    }
  });

  it("lo que no cabe se quita entero y nada pisa el pie", () => {
    const many = Array(8).fill("provinces");
    const result = layout(many, "landscape");
    expect(result.overflow).toBe(true);
    expect(result.dropped.length).toBeGreaterThan(0);
    const footerTop = Math.min(...result.elements.filter((element) => element.text?.includes("Datos a")).map((element) => element.y));
    const chartTexts = result.elements.filter((element) => element.type === "text" && !element.text.includes("Datos a") && !element.text.includes("view=stats"));
    for (const element of chartTexts) expect(element.y).toBeLessThan(footerTop - 20);
  });

  it("las N primeras son las del valor filtrado, no las de la base", () => {
    const withType = { ...filters, communityType: ["conference"] };
    const provinces = buildChartStats({ data, index, filters: withType, field: "provinces" });
    const [chart] = buildInfographicCharts({ ...common, charts: { provinces }, fields: ["provinces"] });
    const counts = chart.rows.filter((row) => !row.none).map((row) => Number(row.value));
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
  });
});

describe("describeInfographicFilters", () => {
  it("zona al título, resto al subtítulo y la base aparte", async () => {
    const { describeInfographicFilters } = await import("../src/lib/statsInfographic.js");
    const result = describeInfographicFilters(
      { status: ["active"], provinces: ["malaga", "sevilla"], communityType: ["conference"], tagMatch: ["all"] },
      { labelFor: (key, value) => value.toUpperCase(), categoryOf: (key) => key },
    );
    expect(result).toEqual({ zone: "MALAGA, SEVILLA", others: "communityType: CONFERENCE", base: "status: ACTIVE" });
  });
  it("sin zona ni filtros extra", async () => {
    const { describeInfographicFilters } = await import("../src/lib/statsInfographic.js");
    expect(describeInfographicFilters({}, { labelFor: (k, v) => v, categoryOf: (k) => k })).toEqual({ zone: null, others: "", base: "" });
  });
});

describe("defaultInfographicSelection con filtros", () => {
  it("no propone la gráfica del propio filtro ni las de una barra", () => {
    const options = infographicChartOptions("explore");
    const withFilter = { ...filters, communityType: ["conference"] };
    const filteredCharts = Object.fromEntries(["communityType", "provinces", "eventFormat"].map((field) => [field, buildChartStats({ data, index, filters: withFilter, field })]));
    const picked = defaultInfographicSelection(options, filteredCharts, { filters: withFilter });
    expect(picked).not.toContain("communityType");
    // eventFormat: todas presenciales → una sola barra.
    expect(picked).not.toContain("eventFormat");
    expect(picked).toContain("provinces");
  });
});

describe("formatos, destinos y bloques", async () => {
  const lib = await import("../src/lib/statsInfographic.js");
  const header = { brand: "Directorio", title: "Comunidades tech en España", subtitle: "", total: "30", totalCaption: "de 30" };
  const footer = { source: "Datos a 29 dic 2026", url: buildStatsShareUrl({ filters }) };
  const charts = (overrides = {}) => buildInfographicCharts({ ...common, fields: ["communityType"] }).map((chart) => ({ ...chart, ...overrides }));

  it("cada destino propone formatos que existen; a medida no propone ninguno", () => {
    for (const destination of lib.INFOGRAPHIC_DESTINATIONS) {
      for (const format of destination.formats) expect(lib.INFOGRAPHIC_FORMATS[format]).toBeTruthy();
    }
    expect(lib.INFOGRAPHIC_DESTINATIONS.find((d) => d.id === "custom").formats).toEqual([]);
  });

  it("a medida se queda dentro de los límites, y un nombre desconocido cae al de defecto", () => {
    expect(lib.resolveInfographicSize({ width: 100, height: 99999 })).toEqual({ width: 600, height: 4096 });
    expect(lib.resolveInfographicSize("nope")).toEqual(lib.INFOGRAPHIC_FORMATS[lib.DEFAULT_INFOGRAPHIC_FORMAT]);
  });

  it("en todos los formatos, y en uno a medida estrecho, cabe una gráfica sin salirse", () => {
    for (const format of [...Object.keys(lib.INFOGRAPHIC_FORMATS), { width: 600, height: 1800 }, { width: 2400, height: 800 }]) {
      const result = layoutInfographic({ format, header, footer, charts: charts() });
      expect(result.dropped).toEqual([]);
      for (const element of result.elements) {
        if (element.type !== "text") continue;
        expect(element.y).toBeLessThanOrEqual(result.height);
        expect(element.x).toBeLessThanOrEqual(result.width);
      }
    }
  });

  it("dos columnas sólo en apaisado; a todo el ancho ocupa las dos, y una gráfica sola también", () => {
    expect(lib.infographicScale(lib.INFOGRAPHIC_FORMATS.square).columns).toBe(1);
    expect(lib.infographicScale(lib.INFOGRAPHIC_FORMATS.story).columns).toBe(1);
    expect(lib.infographicScale(lib.INFOGRAPHIC_FORMATS.landscape).columns).toBe(2);
    const two = (first) => [...charts(first), ...charts().map((chart) => ({ ...chart, field: "other" }))];
    // Primer número alineado a la derecha: dónde acaba el primer bloque.
    const firstRight = (layout) => layout.elements.find((e) => e.anchor === "end").x;
    const half = layoutInfographic({ format: "landscape", header, footer, charts: two({}) });
    const full = layoutInfographic({ format: "landscape", header, footer, charts: two({ fullWidth: true }) });
    expect(firstRight(full)).toBeGreaterThan(firstRight(half) + 100);
    const alone = layoutInfographic({ format: "landscape", header, footer, charts: charts() });
    expect(firstRight(alone)).toBe(firstRight(full));
  });

  it("reparte el alto sobrante entre los bloques sin salirse del área", () => {
    const blocks = [...charts(), ...charts().map((chart) => ({ ...chart, field: "other" }))];
    const titlesY = (layout) => layout.elements.filter((e) => e.text === "communityType:".slice(0, 0) + blocks[0].title).map((e) => e.y);
    const tall = layoutInfographic({ format: "story", header, footer, charts: blocks });
    const [first, second] = titlesY(tall);
    // Hay hueco antes del primero y entre los dos (no todo pegado arriba)…
    const ruleY = tall.elements.find((e) => e.type === "rect" && e.width > 500 && e.height <= 3).y;
    // Sin reparto, el título queda a ~74 px de la línea (62 px × escala 1,19 de la historia).
    expect(first - ruleY).toBeGreaterThan(120);
    expect(second).toBeGreaterThan(first);
    // …y el último texto de gráfica sigue por encima del pie.
    const footerY = Math.min(...tall.elements.filter((e) => e.text?.startsWith("Datos a")).map((e) => e.y));
    const chartBottom = Math.max(...tall.elements.filter((e) => e.type === "text" && e.y < footerY - 1).map((e) => e.y));
    expect(chartBottom).toBeLessThan(footerY - 20);
  });

  it("un bloque grande ocupa más alto que uno pequeño", () => {
    const bottom = (size) => Math.max(...layoutInfographic({ format: "portrait", header, footer, charts: charts({ size }) })
      .elements.filter((e) => e.type === "text" && !e.text.includes("Datos a") && !e.text.includes("view=stats")).map((e) => e.y));
    expect(bottom("large")).toBeGreaterThan(bottom("normal"));
    expect(bottom("normal")).toBeGreaterThan(bottom("small"));
  });

});

describe("el mapa no va a todo el ancho", async () => {
  const { layoutInfographic: layout } = await import("../src/lib/statsInfographic.js");
  it("se queda en su columna aunque lo pida", () => {
    const map = { kind: "map", field: "map", title: "Mapa", provinces: [], attributes: [], byRate: false, legendTitle: "L", legend: [], sizeTitle: "S", notes: [], fullWidth: true };
    const other = { kind: "bars", field: "x", title: "Otra", rows: [{ label: "a", value: "1", ratio: 1 }], notes: [] };
    const result = layout({ format: "landscape", header: { brand: "", title: "T", subtitle: "", total: "1", totalCaption: "" }, footer: { source: "s", url: "u" }, charts: [map, other] });
    expect(result.dropped).toEqual([]);
  });
});

describe("paginateInfographic", async () => {
  const { paginateInfographic } = await import("../src/lib/statsInfographic.js");
  const header = { brand: "Directorio", title: "Comunidades tech en España", subtitle: "", total: "30", totalCaption: "comunidades" };
  const footer = { source: "Datos a 29 dic 2026", url: buildStatsShareUrl({ filters }) };
  const many = ["communityType", "provinces", "eventFormat", "openTo"].flatMap((field, i) =>
    buildInfographicCharts({ ...common, fields: [field] }).map((chart) => ({ ...chart, field: `${field}-${i}` })));
  const charts = Array.from({ length: 4 }, (_, copy) => many.map((chart) => ({ ...chart, field: `${chart.field}-${copy}` }))).flat();

  it("reparte todo en varias imágenes, en orden y numeradas", () => {
    const { pages, pageOf, tooBig } = paginateInfographic({ format: "wide", header, footer, charts });
    expect(pages.length).toBeGreaterThan(1);
    expect(tooBig).toEqual([]);
    const order = charts.map((chart) => pageOf[chart.field]);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    for (const page of pages) expect(page.dropped).toEqual([]);
    expect(pages[0].elements.some((element) => element.text === `1/${pages.length}`)).toBe(true);
  });

  it("una sola imagen no lleva número, y lo que no cabe ni solo se quita y se dice", () => {
    expect(paginateInfographic({ format: "portrait", header, footer, charts: many.slice(0, 1) }).pages[0].elements.some((e) => e.text === "1/1")).toBe(false);
    const huge = { ...many[0], field: "huge", rows: Array.from({ length: 60 }, (_, i) => ({ label: `r${i}`, value: "1", ratio: 1 })) };
    const result = paginateInfographic({ format: "wide", header, footer, charts: [huge, many[0]] });
    expect(result.tooBig).toEqual(["huge"]);
    expect(result.pages).toHaveLength(1);
  });
});

describe("numeración opcional", async () => {
  const { paginateInfographic } = await import("../src/lib/statsInfographic.js");
  const header = { brand: "Directorio", title: "Comunidades tech en España", subtitle: "", total: "30", totalCaption: "comunidades" };
  // Un pie que casi llena la línea: el número es lo que lo pasaría a dos.
  const footer = { source: "Datos del 29 dic 2026 · directory.communitybuilders.dev · CC BY 4.0", url: "https://directory.communitybuilders.dev/es/?view=stats&metric=share&x=12345" };
  const base = buildInfographicCharts({ ...common, fields: ["communityType", "provinces", "eventFormat"] });
  const charts = Array.from({ length: 5 }, (_, copy) => base.map((chart) => ({ ...chart, field: `${chart.field}-${copy}` }))).flat();

  for (const numbered of [true, false]) {
    it(`${numbered ? "con" : "sin"} número: ninguna imagen pierde gráficas al pintarse`, () => {
      const { pages } = paginateInfographic({ format: "wide", header, footer, charts, numbered });
      expect(pages.length).toBeGreaterThan(1);
      for (const page of pages) expect(page.dropped).toEqual([]);
      const labelled = pages[0].elements.some((element) => element.text === `1/${pages.length}`);
      expect(labelled).toBe(numbered);
    });
  }
});

describe("buildInfographicCharts con campos de otra pestaña", async () => {
  const { buildInfographicCharts: build } = await import("../src/lib/statsInfographic.js");
  it("salta los campos sin gráfica en vez de romper", () => {
    const result = build({
      fields: ["communityType", "noExiste"],
      options: [], charts: { communityType: charts.communityType }, metric: "count", locale: "es",
      labelFor: (field, value) => `${field}:${value}`, titleFor: (field) => field, notesFor: () => [], colorOf: () => "#000",
    });
    expect(result.map((chart) => chart.field)).toEqual(["communityType"]);
  });
});

describe("«Ver como» en la imagen", () => {
  const draw = (fields, views) => layoutInfographic({
    header: { brand: "Directorio", title: "Comunidades", subtitle: "", total: "30", totalCaption: "de 30" },
    footer: { source: "Datos", url: buildStatsShareUrl({ filters }) },
    charts: buildInfographicCharts({ ...common, fields, views, colorOf: () => "#257de0" }),
  });

  it("la cuadrícula pinta 100 celdas; la barra al 100 %, no", () => {
    const cells = (layout) => layout.elements.filter((e) => e.type === "rect" && e.color === "#257de0" && e.width === e.height).length;
    const [segments] = buildInfographicCharts({ ...common, fields: ["eventFormat"] });
    // 100 celdas + un cuadrado de leyenda por segmento.
    expect(cells(draw(["eventFormat"], { eventFormat: "waffle" }))).toBe(100 + segments.segments.length);
    expect(cells(draw(["eventFormat"], {}))).toBeLessThan(100);
  });

  it("la piruleta pone un punto por fila; las barras, ninguno", () => {
    const [chart] = buildInfographicCharts({ ...common, fields: ["communityType"] });
    const dots = (layout) => layout.elements.filter((e) => e.type === "circle").length;
    expect(dots(draw(["communityType"], { communityType: "lollipop" }))).toBe(chart.rows.length);
    expect(dots(draw(["communityType"], {}))).toBe(0);
  });

  it("una forma que no vale para la gráfica se ignora (cuadrícula en barras)", () => {
    const [chart] = buildInfographicCharts({ ...common, fields: ["communityType"], views: { communityType: "waffle" } });
    expect(chart.view).toBe("bars");
  });
});

describe("comparar grupos en la imagen", () => {
  const split = { field: "communityType", values: ["tech-meetup", "conference"] };
  const grouping = buildGroups({ data, index, filters, split });
  const compareCharts = { provinces: buildCompareChart({ data, index, filters, split, field: "provinces", groups: grouping.groups }) };
  const build = (extra = {}) => buildInfographicCompareCharts({
    fields: ["provinces"], compareCharts, labelFor: common.labelFor, titleFor: (field) => field, groupStyles: GROUP_STYLES, ...extra,
  });

  it("cada fila trae el porcentaje de cada grupo y el del total; «sin dato» al final", () => {
    const [chart] = build({ rows: 1 });
    expect(chart.kind).toBe("compare");
    expect(chart.groups.map((group) => group.shape)).toEqual(["circle", "square"]);
    expect(chart.rows.map((row) => row.label)).toEqual(["provinces:madrid", `provinces:${STATS_NONE}`]);
    const source = compareCharts.provinces.rows.find((row) => row.value === "madrid");
    expect(chart.rows[0].shares).toEqual(source.shares);
    expect(chart.rows[0].referenceShare).toBe(source.referenceShare);
    expect(chart.rows[0].values).toHaveLength(2);
  });

  it("una marca por grupo y fila, y la leyenda de grupos en la cabecera", () => {
    const [chart] = build();
    const result = layoutInfographic({
      format: "portrait",
      header: {
        brand: "Directorio", title: "Comunidades", subtitle: "", total: "30", totalCaption: "de 30",
        groups: grouping.groups.map((group, position) => ({ label: `g${position}`, total: String(group.total), ...GROUP_STYLES[position] })),
        reference: { label: "Todo el directorio", total: "30" },
        note: "Porcentaje sobre cada grupo.",
      },
      footer: { source: "Datos", url: "https://example.org" },
      charts: [chart],
    });
    expect(result.dropped).toEqual([]);
    const legend = result.elements.filter((element) => /^g\d \(\d+\)$/.test(element.text ?? ""));
    expect(legend).toHaveLength(2);
    const blue = result.elements.filter((element) => element.type === "circle" && element.color === GROUP_STYLES[0].color);
    // Una en la leyenda, una por fila (el punto) y una como cabecera de su columna de cifras.
    expect(blue).toHaveLength(1 + chart.rows.length + 1);
    // Las cifras, en columnas fijas: en el orden de los grupos y el total al final, alineadas a
    // la derecha en el mismo x en todas las filas.
    const cells = (row) => result.elements
      .filter((element) => element.anchor === "end" && element.y === result.elements.find((e) => e.text === row.label)?.y && [...row.values, row.referenceValue].includes(element.text))
      .sort((a, b) => a.x - b.x);
    const [a, b] = chart.rows;
    expect(cells(a).map((element) => element.text)).toEqual([...a.values, a.referenceValue]);
    expect(cells(a).map((element) => element.x)).toEqual(cells(b).map((element) => element.x));
    expect(result.elements.some((element) => element.text === "Porcentaje sobre cada grupo.")).toBe(true);
    // La raya gris tiene su entrada en la leyenda, con el total sobre el que se calcula.
    expect(result.elements.some((element) => element.text === "Todo el directorio (30)")).toBe(true);
    // El eje se escribe: una etiqueta por marca, de 0 % a la escala.
    for (const label of chart.tickLabels) expect(result.elements.some((element) => element.text === label)).toBe(true);
    expect(chart.ticks.at(-1)).toBe(chart.scale);
  });
});

describe("matriz en la imagen", () => {
  const cellOf = (region, count, cls, comparable = true) => ({ region, count, cls: comparable ? cls : null, comparable, ratio: comparable ? [0.3, 0.6, 1, 1.5, 2.5][cls] : null });
  const regions = Array.from({ length: 10 }, (_, n) => `r${n}`);
  const matrix = {
    columns: regions.map((value, n) => ({ value, total: 40 - n, sample: n < 6, selected: value === "r9" })),
    rows: Array.from({ length: 10 }, (_, n) => ({
      value: `f${n}`, total: 50 - n, share: 0.1, selected: false,
      cells: regions.map((region, m) => (n === 0 && m === 1 ? cellOf(region, 8, 4) : cellOf(region, 2, m % 5, m < 6))),
    })),
  };
  const chart = buildInfographicMatrixChart({
    matrix, labelFor: (field, value) => `${field}:${value}`, title: "Matriz",
    legend: [{ color: "#000", label: "a" }], weakLabel: "No se compara",
    colorOf: () => "#123456", textColorOf: () => "#ffffff",
    phrase: (best) => `${best.family}@${best.region}`,
  });

  it("8 × 8, y la zona filtrada entra aunque sea pequeña", () => {
    expect(chart.rows).toHaveLength(8);
    expect(chart.columns).toHaveLength(8);
    expect(chart.columns.at(-1)).toMatchObject({ label: "regions:r9", selected: true });
    expect(chart.hiddenColumns).toBe(2);
    expect(chart.rows[0].cells[5].weak).toBe(false);
    expect(chart.rows[0].cells.at(-1).weak).toBe(true);
  });

  it("el titular nombra la celda que más se aparta con al menos 3", () => {
    expect(describeMatrixInsight(matrix)).toMatchObject({ family: "f0", region: "r1", count: 8 });
    expect(chart.insight).toBe("f0@r1");
    // Una celda destacada fuera de lo que se ve no puede ser el titular.
    const hidden = { ...matrix, rows: matrix.rows.map((row, n) => (n === 9 ? { ...row, cells: row.cells.map((cell) => (cell.region === "r2" ? cellOf("r2", 20, 4) : cell)) } : row)) };
    hidden.rows[9].cells[2].ratio = 9;
    const rebuilt = buildInfographicMatrixChart({ matrix: hidden, labelFor: (f, v) => v, title: "", colorOf: () => "#000", textColorOf: () => "#fff", phrase: (best) => `${best.family}@${best.region}` });
    expect(rebuilt.insight).toBe("f0@r1");
  });

  it("cabe en el apaisado y en el vertical, con las zonas giradas", () => {
    for (const format of ["portrait", "wide"]) {
      const result = layoutInfographic({
        format,
        header: { brand: "Directorio", title: "Comunidades", subtitle: "", total: "30", totalCaption: "de 30" },
        footer: { source: "Datos", url: "https://example.org" },
        charts: [chart],
      });
      expect(result.dropped).toEqual([]);
      const heads = result.elements.filter((element) => element.rotate === -90);
      expect(heads).toHaveLength(8);
      expect(result.elements.filter((element) => element.type === "rect" && element.color === "#123456").length).toBeGreaterThan(0);
    }
  });
});

describe("cabecera y mapa de la imagen", async () => {
  const { layoutInfographic: layout } = await import("../src/lib/statsInfographic.js");
  const footer = { source: "s", url: "u" };
  const map = { kind: "map", field: "map", title: "Mapa", provinces: [], attributes: [], byRate: false, legendTitle: "L", legend: [], sizeTitle: "S", notes: [] };

  it("sin cifra destacada, la cabecera no pinta la fila del total y es más baja", () => {
    const bars = { kind: "bars", field: "x", title: "Otra", rows: [{ label: "a", value: "1", ratio: 1 }], notes: [] };
    const withTotal = layout({ format: "portrait", footer, charts: [bars], header: { brand: "B", title: "33 comunidades tech en Málaga", subtitle: "", total: "33", totalCaption: "comunidades" } });
    const without = layout({ format: "portrait", footer, charts: [bars], header: { brand: "B", title: "33 comunidades tech en Málaga", subtitle: "" } });
    expect(without.elements.some((element) => element.text === "33")).toBe(false);
    const firstChartY = (result) => result.elements.find((element) => element.text === "Otra").y;
    expect(firstChartY(without)).toBeLessThan(firstChartY(withTotal));
  });

  it("mapa y leyenda van centrados en el bloque, no pegados a la izquierda", () => {
    // En el cuadrado el alto limita el mapa y sobra ancho: antes quedaba todo a la izquierda.
    const bars = { kind: "bars", field: "x", title: "Otra", rows: [{ label: "a", value: "1", ratio: 1 }], notes: [] };
    const result = layout({ format: "square", footer, charts: [map, bars], header: { brand: "B", title: "T", subtitle: "" } });
    const image = result.elements.find((element) => element.type === "image" && element.view === "main");
    const padding = result.elements.find((element) => element.text === "B").x;
    expect(image.x - padding).toBeGreaterThan(40);
  });

  it("las notas de fuente del mapa se centran con él; alineado a la izquierda, todo va al margen", () => {
    const bars = { kind: "bars", field: "x", title: "Otra", rows: [{ label: "a", value: "1", ratio: 1 }], notes: [] };
    const withNotes = { ...map, notes: [{ text: "Mapa: IGN" }] };
    const header = { brand: "B", title: "T", subtitle: "" };
    const centered = layout({ format: "square", footer, charts: [withNotes, bars], header });
    const note = centered.elements.find((element) => element.text === "Mapa: IGN");
    expect(note.anchor).toBe("middle");
    expect(centered.elements.find((element) => element.text === "Mapa").anchor).toBe("middle");
    const left = layout({ format: "square", footer, charts: [{ ...withNotes, align: "start" }, bars], header });
    const padding = left.elements.find((element) => element.text === "B").x;
    const image = left.elements.find((element) => element.type === "image" && element.view === "main");
    expect(image.x).toBe(padding);
    expect(left.elements.find((element) => element.text === "Mapa: IGN").anchor ?? "start").toBe("start");
  });

  it("un titular reescrito manda sobre la conclusión y conserva el nombre encima", () => {
    const bars = { kind: "bars", field: "x", title: "Otra", insight: "Auto", customHeadline: "Mi titular", rows: [{ label: "a", value: "1", ratio: 1 }], notes: [] };
    const header = { brand: "B", title: "T", subtitle: "" };
    const result = layout({ format: "portrait", footer, charts: [bars], header });
    const texts = result.elements.map((element) => element.text);
    expect(texts).toContain("Mi titular");
    expect(texts).toContain("OTRA");
    expect(texts).not.toContain("Auto");
    const blank = layout({ format: "portrait", footer, charts: [{ ...bars, customHeadline: "  " }], header });
    expect(blank.elements.map((element) => element.text)).toContain("Auto");
    const noInsight = layout({ format: "portrait", footer, charts: [{ ...bars, insight: null }], header });
    expect(noInsight.elements.map((element) => element.text)).toContain("Mi titular");
  });

  it("el titular de una gráfica se puede centrar", () => {
    const bars = { kind: "bars", field: "x", title: "Otra", align: "center", rows: [{ label: "a", value: "1", ratio: 1 }], notes: [] };
    const result = layout({ format: "portrait", footer, charts: [bars], header: { brand: "B", title: "T", subtitle: "" } });
    expect(result.elements.find((element) => element.text === "Otra").anchor).toBe("middle");
  });
});

describe("reorderAmong", async () => {
  const { reorderAmong } = await import("../src/lib/statsInfographic.js");
  it("reordena los marcados en sus huecos sin mover los demás", () => {
    expect(reorderAmong(["a", "x", "b", "y", "c"], ["c", "a", "b"])).toEqual(["c", "x", "a", "y", "b"]);
  });
  it("añadir al final de los marcados", () => {
    expect(reorderAmong(["n", "a", "x", "b"], ["a", "b", "n"])).toEqual(["a", "b", "x", "n"]);
  });
  it("una secuencia con ids desconocidos no toca nada", () => {
    expect(reorderAmong(["a", "b"], ["a", "z"])).toEqual(["a", "b"]);
  });
});
