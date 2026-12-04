import { describe, expect, it } from "vitest";
import {
  COMMUNITY_SORT,
  getCommunityCardProgress,
  getCommunityReviewExpiryDate,
  getCommunityReviewStatus,
  isCommunityCardUpToDate,
  sortCommunityCards,
} from "../src/lib/communityCardQuality.js";

const now = Date.parse("2026-12-03T12:00:00Z");
const community = {
  id: 1,
  name: "Prueba",
  status: "active",
  communityType: "tech-meetup",
  eventFormat: "online",
  shortDescription: "Compartimos proyectos de software libre.",
  tags: ["open-source"],
  targetAudience: ["developers"],
  communityUrl: "https://example.org",
  urls: [{ kind: "meetup", url: "https://www.meetup.com/prueba/" }],
  locations: [],
  lastReviewed: "09/11/2026",
};

describe("Fichas al día", () => {
  it("adapta los datos esenciales al formato y acepta una sola vía pública", () => {
    expect(getCommunityCardProgress(community)).toEqual({ missing: [], total: 6, completed: 6 });
    expect(getCommunityCardProgress({
      ...community, tags: [], matchesAllTags: true, eventFormat: "hybrid",
      locations: [{ name: "Sin completar" }],
    })).toEqual({ missing: ["location"], total: 7, completed: 6 });
    // Sin canales ni web viva no hay vía pública: el Meetup del resto del fixture la daría.
    expect(getCommunityCardProgress({
      ...community, communityUrl: "", urls: [], archivedUrls: ["https://example.org"],
    }).missing).toEqual(["contact", "events"]);
  });

  /*
    Sin ninguna vía para saber cuándo se reúnen, la ficha no responde la pregunta por la que
    mucha gente llega. Cualquier canal de eventos vale: exigir un feed OTE saltaría en 328 de
    las 424 activas. Y no se le pide a quien no organiza nada ni al paraguas, cuya actividad
    la organizan sus comunidades.
  */
  it("pide una vía para saber cuándo se reúnen, y acepta cualquiera", () => {
    const sinAgenda = { ...community, urls: [] };
    expect(getCommunityCardProgress(sinAgenda).missing).toEqual(["events"]);
    expect(getCommunityCardProgress({ ...sinAgenda, urls: [{ kind: "ote", url: "https://x/feed.json" }] }).missing).toEqual([]);
    expect(getCommunityCardProgress({ ...sinAgenda, urls: [{ kind: "telegram", url: "https://t.me/x" }] }).missing).toEqual(["events"]);
    for (const exenta of [{ status: "inactive" }, { status: "merged" }, { communityType: "umbrella-org" }]) {
      expect(getCommunityCardProgress({ ...sinAgenda, ...exenta }).missing).toEqual([]);
    }
  });

  it("cuenta temáticas y públicos por separado y reconoce las declaraciones generalistas", () => {
    const withoutAudience = { ...community, targetAudience: [] };
    expect(getCommunityCardProgress(withoutAudience).missing).toEqual(["audience"]);
    expect(getCommunityCardProgress({
      ...withoutAudience, tags: [], matchesAllAudience: true,
    }).missing).toEqual(["topics"]);
    expect(getCommunityCardProgress({
      ...withoutAudience, tags: [], matchesAllAudience: true, matchesAllTags: true,
    }).missing).toEqual([]);
    expect(isCommunityCardUpToDate({
      ...withoutAudience, humanValidated: true, lastReviewed: "02/12/2026",
    }, now)).toBe(false);
  });

  it("requiere validación humana y una revisión de menos de 365 días", () => {
    expect(isCommunityCardUpToDate(community, now)).toBe(false);
    expect(isCommunityCardUpToDate({
      ...community, humanValidated: true, lastReviewed: "04/12/2025",
    }, now)).toBe(true);
    expect(isCommunityCardUpToDate({
      ...community, humanValidated: true, lastReviewed: "03/12/2025",
    }, now)).toBe(false);
  });

  it("da la fecha exacta de renovación aunque el periodo cruce un año bisiesto", () => {
    expect(getCommunityReviewExpiryDate("01/03/2023")).toBe("29/02/2024");
    expect(getCommunityReviewExpiryDate("31/02/2026")).toBeNull();
  });

  it("distingue una revisión caducada de una ficha por revisar y una revisada con datos pendientes", () => {
    const expired = { ...community, humanValidated: true, lastReviewed: "03/12/2025" };
    const reviewed = { ...community, humanValidated: true, shortDescription: "", lastReviewed: "02/12/2026" };
    expect(getCommunityReviewStatus(community, now)).toBe("pending");
    expect(getCommunityReviewStatus(expired, now)).toBe("expired");
    expect(getCommunityReviewStatus(reviewed, now)).toBe("current");
    expect(isCommunityCardUpToDate(reviewed, now)).toBe(false);
  });

  it("reconoce la validación humana sin atribuir vigencia a fechas ausentes o futuras", () => {
    const validated = { ...community, humanValidated: true, lastReviewed: undefined };
    expect(getCommunityReviewStatus(validated, now)).toBe("validated");
    expect(isCommunityCardUpToDate(validated, now)).toBe(false);
    expect(getCommunityReviewStatus({
      ...validated, lastReviewed: "04/12/2026",
    }, now)).toBe("validated");
  });

  it("prioriza las fichas al día, después las validadas, y permite ordenar por actualización", () => {
    const current = { ...community, humanValidated: true };
    const newer = { ...community, id: 2, name: "Reciente", lastReviewed: "01/12/2026" };
    const incomplete = { ...newer, id: 3, name: "Incompleta", shortDescription: "" };
    const validated = {
      ...incomplete, id: 4, name: "Validada", humanValidated: true, lastReviewed: "03/12/2025",
    };
    const cards = [newer, incomplete, current, validated];
    expect(sortCommunityCards(cards, COMMUNITY_SORT.UP_TO_DATE, now).map(({ id }) => id)).toEqual([1, 4, 2, 3]);
    expect(sortCommunityCards(cards, COMMUNITY_SORT.RECENT, now).map(({ id }) => id)).toEqual([3, 2, 1, 4]);
    expect(cards.map(({ id }) => id)).toEqual([2, 3, 1, 4]);
  });

  it("mantiene el orden durante la semana y rota las fichas del mismo nivel al cambiar de semana", () => {
    const peers = Array.from({ length: 10 }, (_, index) => ({ ...community, id: index + 1 }));
    const orderOn = (date) => sortCommunityCards(peers, COMMUNITY_SORT.UP_TO_DATE, Date.parse(date))
      .map(({ id }) => id);
    expect(orderOn("2026-12-03T12:00:00Z")).toEqual(orderOn("2026-12-06T12:00:00Z"));
    expect(orderOn("2026-12-03T12:00:00Z")).not.toEqual(orderOn("2026-12-07T12:00:00Z"));
  });

});
