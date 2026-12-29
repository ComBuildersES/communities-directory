import { describe, expect, it } from "vitest";
import { locateFocusedEvent } from "../src/components/CommunityModal/oteEvents.js";

const NOW = new Date("2026-12-29T12:00:00Z");
const feed = (events) => ({ status: "ready", feed: { events } });
const ev = (id, startDate, extra = {}) => ({ id, name: `Evento ${id}`, startDate, ...extra });

describe("locateFocusedEvent (ficha abierta desde Novedades)", () => {
  it("coloca el carrusel en el evento pulsado, no en el primero", () => {
    const results = [{ url: "a", ...feed([ev("1", "2027-01-10"), ev("2", "2027-02-10")]) }];
    expect(locateFocusedEvent(results, { id: "2", feedUrl: "a" }, { now: NOW })).toEqual({ feedUrl: "a", index: 1 });
  });

  it("lo busca en otro feed de la ficha: el build pudo quedarse con la otra copia", () => {
    const results = [
      { url: "wiki", ...feed([ev("x", "2027-01-10")]) },
      { url: "web", ...feed([ev("w-1", "2027-03-01", { sameAs: ["wiki-1"] })]) },
    ];
    expect(locateFocusedEvent(results, { id: "wiki-1", feedUrl: "wiki" }, { now: NOW })).toEqual({ feedUrl: "web", index: 0 });
  });

  it("sin id, mismo día y mismo nombre o URL; nunca por parecido", () => {
    const results = [{ url: "a", ...feed([ev("1", "2027-01-10", { name: "BilboStack 2027 — La Previa" }), ev("2", "2027-01-10T09:00", { name: "BilboStack  2027" })]) }];
    expect(locateFocusedEvent(results, { name: "bilbostack 2027", startDate: "2027-01-10" }, { now: NOW })).toEqual({ feedUrl: "a", index: 1 });
    expect(locateFocusedEvent(results, { name: "BilboStack", startDate: "2027-01-10" }, { now: NOW })).toBeNull();
    expect(locateFocusedEvent(results, { name: "BilboStack 2027", startDate: "2027-01-11" }, { now: NOW })).toBeNull();
  });

  it("ignora los feeds que no cargaron, y sin foco no hace nada", () => {
    const results = [{ url: "a", status: "error", feed: null }];
    expect(locateFocusedEvent(results, { id: "1" }, { now: NOW })).toBeNull();
    expect(locateFocusedEvent([{ url: "a", ...feed([ev("1", "2027-01-10")]) }], null)).toBeNull();
  });
});
