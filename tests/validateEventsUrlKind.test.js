import { describe, expect, it } from "vitest";
import { validateUrlsContainer } from "../scripts/validate-community-data.js";

const run = (urls) => {
  const issues = { errors: [], warnings: [] };
  validateUrlsContainer({ urls }, "X", issues);
  return issues;
};

describe("un enlace de plataforma marcado como «eventos» genérico", () => {
  it("avisa si el dominio tiene tipo propio (Luma, Meetup…)", () => {
    const { warnings, errors } = run([{ url: "https://luma.com/barcelonajug", kind: "eventsUrl" }]);
    expect(errors).toEqual([]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0].message).toContain('"luma"');
  });

  it("no avisa sin kind, ni en un dominio sin tipo propio", () => {
    expect(run([{ url: "https://luma.com/hackbarna" }]).warnings).toEqual([]);
    expect(run([{ url: "https://gdg.community.dev/gdg-malaga/", kind: "eventsUrl" }]).warnings).toEqual([]);
  });
});
