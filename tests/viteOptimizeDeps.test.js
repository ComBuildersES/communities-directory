import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(jsx?|tsx?)$/.test(name) ? [path] : [];
  });
}

describe("optimizeDeps de Vite", () => {
  it("incluye cada import de @arcgis del código (si no, Vite reoptimiza a mitad de sesión)", () => {
    const config = readFileSync("vite.config.js", "utf8");
    const specifiers = new Set();
    for (const file of sourceFiles("src")) {
      for (const match of readFileSync(file, "utf8").matchAll(/(?:from\s+|import\s*\(?\s*)["'](@arcgis\/[^"']+)["']/g)) {
        specifiers.add(match[1]);
      }
    }
    expect(specifiers.size).toBeGreaterThan(0);
    const missing = [...specifiers].filter((specifier) => !config.includes(`'${specifier}'`));
    expect(missing).toEqual([]);
  });
});
