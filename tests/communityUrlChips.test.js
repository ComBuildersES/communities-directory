import { describe, expect, it } from "vitest";
import { URL_CHIP_LIMIT, flattenUrlGroups } from "../src/lib/communityUrls.js";

const entry = (url, label) => ({ url, label, icon: "fas fa-link" });

describe("flattenUrlGroups", () => {
  it("conserva el orden de los grupos", () => {
    const { visible } = flattenUrlGroups({
      groups: [
        { group: "community", entries: [entry("https://web", "Web")] },
        { group: "chat", entries: [entry("https://t.me/x", "Telegram")] },
        { group: "social", entries: [entry("https://x.com/y", "X")] },
      ],
    });
    expect(visible.map((item) => item.label)).toEqual(["Web", "Telegram", "X"]);
  });

  it("mete la URL principal al frente del grupo Comunidad", () => {
    const { visible } = flattenUrlGroups({
      groups: [
        { group: "community", entries: [entry("https://blog", "Blog")] },
        { group: "chat", entries: [entry("https://t.me/x", "Telegram")] },
      ],
      fallbackItem: entry("https://principal", "Enlace principal"),
    });
    expect(visible.map((item) => item.label)).toEqual(["Enlace principal", "Blog", "Telegram"]);
  });

  it("no pinta la URL principal si ningún grupo es el de Comunidad", () => {
    const { visible } = flattenUrlGroups({
      groups: [{ group: "chat", entries: [entry("https://t.me/x", "Telegram")] }],
      fallbackItem: entry("https://principal", "Enlace principal"),
    });
    expect(visible.map((item) => item.label)).toEqual(["Telegram"]);
  });

  it("no agrupa nada mientras quepa", () => {
    const groups = [{ group: "social", entries: Array.from({ length: URL_CHIP_LIMIT }, (_, i) => entry(`https://x/${i}`, `R${i}`)) }];
    const { visible, hidden } = flattenUrlGroups({ groups });
    expect(visible).toHaveLength(URL_CHIP_LIMIT);
    expect(hidden).toEqual([]);
  });

  it("deja hueco para el propio control al cortar", () => {
    const groups = [{ group: "social", entries: Array.from({ length: URL_CHIP_LIMIT + 5 }, (_, i) => entry(`https://x/${i}`, `R${i}`)) }];
    const { visible, hidden } = flattenUrlGroups({ groups });
    expect(visible).toHaveLength(URL_CHIP_LIMIT - 1);
    expect(hidden).toHaveLength(6);
    expect(visible.length + hidden.length).toBe(URL_CHIP_LIMIT + 5);
  });
});
