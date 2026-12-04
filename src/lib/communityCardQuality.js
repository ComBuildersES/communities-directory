import { getDisplayLocations } from "./communityLocations.js";
import { hasEventsChannel, requiresEventsChannel, toUrlEntries } from "./communityUrls.js";

const DAY_MS = 86_400_000;
const madridDate = new Intl.DateTimeFormat("es-ES", {
  timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit",
});
export const COMMUNITY_REVIEW_DAYS = 365;
export const COMMUNITY_SORT = { UP_TO_DATE: "up-to-date", RECENT: "recent" };

export function isCommunitySort(value) {
  return Object.values(COMMUNITY_SORT).includes(value);
}

export function communityDateTimestamp(value) {
  const match = typeof value === "string" && /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) return null;
  const [, day, month, year] = match;
  const iso = `${year}-${month}-${day}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(iso)
    ? date.getTime()
    : null;
}

export function getCommunityReviewDate(now = Date.now()) {
  return madridDate.format(now);
}

export function getCommunityReviewExpiryDate(reviewDate) {
  const reviewed = communityDateTimestamp(reviewDate);
  return reviewed === null ? null : getCommunityReviewDate(reviewed + COMMUNITY_REVIEW_DAYS * DAY_MS);
}

function isPublicUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function getCommunityCardProgress(community) {
  const physical = ["in-person", "hybrid"].includes(community.eventFormat);
  const needsLocation = physical && community.communityType !== "umbrella-org";
  const needsAgenda = requiresEventsChannel(community);
  const checks = {
    description: Boolean(community.shortDescription?.trim()),
    topics: community.matchesAllTags === true || (Array.isArray(community.tags) && community.tags.length > 0),
    audience: community.matchesAllAudience === true
      || (Array.isArray(community.targetAudience) && community.targetAudience.length > 0),
    format: physical || community.eventFormat === "online",
    contact: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(community.contactInfo ?? "")
      || isPublicUrl(community.communityUrl)
      || toUrlEntries(community.urls).some(({ url }) => isPublicUrl(url)),
    ...(needsLocation ? { location: getDisplayLocations(community).length > 0 } : {}),
    /*
      Sin ninguna vía para saber cuándo se reúnen, la ficha no responde la pregunta por la que
      mucha gente llega. No se exige un feed OTE: eso saltaría en 328 de las 424 activas, y un
      aviso que sale casi siempre esconde los que sí se van a atender.
    */
    ...(needsAgenda ? { events: hasEventsChannel(community.urls) } : {}),
  };
  const missing = Object.keys(checks).filter((key) => !checks[key]);
  const total = Object.keys(checks).length;
  return { missing, total, completed: total - missing.length };
}

export function getCommunityReviewStatus(community, now = Date.now()) {
  if (community.humanValidated !== true) return "pending";
  const reviewed = communityDateTimestamp(community.lastReviewed);
  const today = communityDateTimestamp(getCommunityReviewDate(now));
  if (reviewed === null || reviewed > today) return "validated";
  return today - reviewed < COMMUNITY_REVIEW_DAYS * DAY_MS ? "current" : "expired";
}

export function isCommunityCardUpToDate(community, now = Date.now(), progress) {
  return getCommunityReviewStatus(community, now) === "current"
    && (progress ?? getCommunityCardProgress(community)).missing.length === 0;
}

function weeklyOrder(community, week) {
  const key = `${week}:${community.id ?? community.name}`;
  let hash = 2166136261;
  for (const character of key) {
    hash = Math.imul(hash ^ character.codePointAt(0), 16777619);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x7feb352d);
  return (hash ^ (hash >>> 15)) >>> 0;
}

export function sortCommunityCards(communities, order, now = Date.now()) {
  const week = Math.floor((communityDateTimestamp(getCommunityReviewDate(now)) / DAY_MS + 3) / 7);
  return communities.map((community) => {
    if (order === COMMUNITY_SORT.RECENT) {
      return { community, recent: communityDateTimestamp(community.lastReviewed) ?? -Infinity };
    }

    const progress = getCommunityCardProgress(community);
    return {
      community,
      reviewPriority: isCommunityCardUpToDate(community, now, progress) ? 2 : Number(community.humanValidated === true),
      coverage: progress.completed / progress.total,
      weekly: weeklyOrder(community, week),
    };
  }).sort((a, b) => {
    if (order !== COMMUNITY_SORT.RECENT) {
      return b.reviewPriority - a.reviewPriority
        || b.coverage - a.coverage
        || a.weekly - b.weekly
        || a.community.name.localeCompare(b.community.name, "es");
    }
    return b.recent - a.recent || a.community.name.localeCompare(b.community.name, "es");
  }).map(({ community }) => community);
}
