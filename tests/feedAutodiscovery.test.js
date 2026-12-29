import { describe, expect, it } from "vitest";
import { resolveFeedLinks, syncFeedLinks } from "../src/lib/feedAutodiscovery.js";

const labels = {
  all: "Todo",
  agenda: "Agenda",
  cfp: "CFP",
  community: (name) => `Ficha ${name}`,
  province: (id) => `Provincia ${id}`,
  agendaRegion: (id) => `Agenda ${id}`,
  type: (type) => `Tipo ${type}`,
};
const types = ["conference", "tech-meetup"];

describe("resolveFeedLinks", () => {
  it("sin contexto ofrece solo los generales del idioma que se lee", () => {
    const links = resolveFeedLinks({ locale: "en", labels, communityTypes: types });
    expect(links.map((link) => link.href)).toEqual([
      "https://directory.communitybuilders.dev/feeds/en/all.xml",
      "https://directory.communitybuilders.dev/feeds/en/agenda/all.xml",
      "https://directory.communitybuilders.dev/feeds/en/cfp/all.xml",
    ]);
  });

  it("con una ficha abierta antepone su feed, su provincia y la agenda de su zona", () => {
    const community = { id: 42, name: "Málaga JUG", locations: [{ name: "Málaga" }] };
    const links = resolveFeedLinks({ locale: "es", community, labels, communityTypes: types });
    expect(links.slice(0, 3)).toEqual([
      { href: "https://directory.communitybuilders.dev/feeds/es/community/42.xml", title: "Ficha Málaga JUG" },
      { href: "https://directory.communitybuilders.dev/feeds/es/province/malaga.xml", title: "Provincia malaga" },
      { href: "https://directory.communitybuilders.dev/feeds/es/agenda/region/andalucia.xml", title: "Agenda andalucia" },
    ]);
  });

  it("una ficha sin id no anuncia un feed que aún no existe", () => {
    const links = resolveFeedLinks({ community: { id: null, name: "X", locations: [] }, labels, communityTypes: types });
    expect(links.some((link) => link.href.includes("/community/"))).toBe(false);
  });

  it("el feed de tipo solo con un único tipo válido filtrado", () => {
    const one = resolveFeedLinks({ filters: { communityType: ["conference"] }, labels, communityTypes: types });
    expect(one[0].href).toMatch(/\/type\/conference\.xml$/);
    const two = resolveFeedLinks({ filters: { communityType: ["conference", "tech-meetup"] }, labels, communityTypes: types });
    expect(two.some((link) => link.href.includes("/type/"))).toBe(false);
    const bogus = resolveFeedLinks({ filters: { communityType: ["nope"] }, labels, communityTypes: types });
    expect(bogus.some((link) => link.href.includes("/type/"))).toBe(false);
  });
});

// Sin entorno DOM en los tests: lo justo de `document` para lo que toca `syncFeedLinks`.
function fakeDocument(initial) {
  const children = [];
  const make = (attrs = {}) => {
    const element = {
      attrs: { ...attrs },
      getAttribute: (name) => element.attrs[name] ?? null,
      setAttribute: (name, value) => { element.attrs[name] = String(value); },
      remove: () => children.splice(children.indexOf(element), 1),
    };
    return element;
  };
  initial.forEach((attrs) => children.push(make(attrs)));
  return {
    createElement: () => make(),
    head: {
      children,
      appendChild: (element) => children.push(element),
      querySelectorAll: () => children.filter((element) =>
        element.attrs.rel === "alternate" && element.attrs.type === "application/atom+xml"),
    },
  };
}

describe("syncFeedLinks", () => {
  it("sustituye los estáticos de los dos idiomas por los del contexto", () => {
    const document = fakeDocument([
      { rel: "alternate", type: "application/atom+xml", hreflang: "es", title: "es", href: "/feeds/es/all.xml" },
      { rel: "alternate", type: "application/atom+xml", hreflang: "en", title: "en", href: "/feeds/en/all.xml" },
      { rel: "alternate", hreflang: "en", href: "/en/" },
    ]);
    const links = resolveFeedLinks({ locale: "es", labels, communityTypes: types });
    syncFeedLinks(document, links, "es");
    const feeds = document.head.querySelectorAll();
    expect(feeds.map((element) => element.getAttribute("href"))).toEqual(links.map((link) => link.href));
    expect(feeds.every((element) => element.getAttribute("hreflang") === "es")).toBe(true);
    // Los alternates de idioma de la página no son feeds: se quedan.
    expect(document.head.children.some((element) => element.attrs.href === "/en/")).toBe(true);

    // Mismo resultado: no se toca el DOM.
    const first = feeds[0];
    syncFeedLinks(document, links, "es");
    expect(document.head.querySelectorAll()[0]).toBe(first);
  });
});
