import { describe, expect, it } from "vitest";
import { resolveEventsChannelsLabelKey } from "../src/lib/communityUrls.js";

describe("resolveEventsChannelsLabelKey", () => {
  it("dice lo concreto cuando sólo hay sitios donde se publica la agenda", () => {
    expect(resolveEventsChannelsLabelKey([{ kind: "eventosWiki" }, { kind: "meetup" }]))
      .toBe("communityModal.eventsChannels");
  });

  // Una convocatoria de ponencias no es un sitio donde se publique la agenda: cae en el grupo
  // "events" por la taxonomía, no porque sea lo mismo.
  it("nombra las dos cosas cuando hay un CFP", () => {
    expect(resolveEventsChannelsLabelKey([{ kind: "eventosWiki" }, { kind: "cfp" }]))
      .toBe("communityModal.eventsChannelsWithCfp");
  });

  it("no se rompe sin entradas", () => {
    expect(resolveEventsChannelsLabelKey()).toBe("communityModal.eventsChannels");
  });
});
