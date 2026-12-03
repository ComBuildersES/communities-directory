import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCommunityActions, useAllCommunities, useChildrenByParentId, useMergedFromById, useOrganizedById } from "../../stores/community.store.js";
import { buildContributionPath } from "../../lib/communitySubmission";
import {
  getCommunityCardProgress,
  getCommunityReviewExpiryDate,
  getCommunityReviewStatus,
  isCommunityCardUpToDate,
} from "../../lib/communityCardQuality.js";
import { normalizeCommunityLangs } from "../../lib/communityLanguages.js";
import { findMergeTarget, isMergedCommunity } from "../../lib/mergedCommunities.js";
import { findOrganizers } from "../../lib/organizedCommunities.js";
import {
  FALLBACK_GROUP,
  groupUrlEntries,
  resolveUrlGroupDisplay,
  toLegacyUrlMap,
  withEmptyUrlGroups,
} from "../../lib/communityUrls.js";
import { hasOpenToContactGap, normalizeOpenTo, resolveOpenToChannelLinks } from "../../lib/communityOpenTo.js";
import { resolveShortDescription } from "../../lib/localizedText.js";
import { getDisplayLocations, hasCoordinates, resolveHeaderPresenceLine, resolveMissingLocationReason } from "../../lib/communityLocations.js";
import { resolveFichaGaps, resolveIdentityParts, shouldAnnounceFichaGaps } from "../../lib/communityIdentity.js";
import { buildCommunityShareUrl } from "../../lib/communityShare.js";
import { useDropUp } from "../../lib/dropdownPlacement.js";
import { OteEvents } from "./OteEvents.jsx";
import "./CommunityModal.css";

const APP_URL = "https://directory.communitybuilders.dev/";

function extractDominantColor(img) {
  try {
    const SIZE = 64;
    const canvas = document.createElement("canvas");
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, SIZE, SIZE);
    const { data } = ctx.getImageData(0, 0, SIZE, SIZE);
    const buckets = {};
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 40) continue; // transparente
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const lum = (r * 299 + g * 587 + b * 114) / 1000;
      if (lum > 232 || lum < 18) continue; // near-white o near-black
      const key = `${Math.round(r / 20) * 20},${Math.round(g / 20) * 20},${Math.round(b / 20) * 20}`;
      buckets[key] = (buckets[key] || 0) + 1;
    }
    const top = Object.entries(buckets).sort((a, b) => b[1] - a[1])[0];
    if (!top) return null;
    const [r, g, b] = top[0].split(",").map(Number);
    const lum = (r * 299 + g * 587 + b * 114) / 1000;
    const ratio = 0.12 + (lum / 255) * 0.28; // colores claros → más pigmento (hasta 40%)
    const mix = (c) => Math.round(c * ratio + 255 * (1 - ratio));
    return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`;
  } catch {
    return null;
  }
}
const CB_HANDLES = {
  twitter: "@ComBuilders_ES",
  bluesky: "@communitybuilders.bsky.social",
};

function extractSocialHandle(platform, url) {
  if (!url) return null;
  try {
    const u = new URL(url);
    const segments = u.pathname.replace(/\/$/, "").split("/").filter(Boolean);
    if (!segments.length) return null;
    if (platform === "mastodon") {
      return `@${segments[segments.length - 1].replace(/^@/, "")}@${u.hostname}`;
    }
    return `@${segments[segments.length - 1].replace(/^@/, "")}`;
  } catch {
    return null;
  }
}

function buildShareLinks(community, t) {
  // Solo quiere dos handles concretos, así que pide el mapa por clave en vez de recorrer pares.
  const urls = toLegacyUrlMap(community.urls);
  const directLink = buildCommunityShareUrl(community, APP_URL);
  const enc = encodeURIComponent;

  function msg(subject, ccHandle) {
    const cc = ccHandle ? ` // cc: ${ccHandle}` : "";
    return t("communityModal.shareMsg", { subject, link: directLink, cc });
  }

  const twitterHandle = extractSocialHandle("generic", urls.twitter);
  const bskyHandle    = extractSocialHandle("generic", urls.bluesky);

  return [
    {
      key: "twitter",
      label: "X / Twitter",
      icon: "fa-brands fa-x-twitter",
      href: `https://twitter.com/intent/tweet?text=${enc(msg(twitterHandle || community.name, CB_HANDLES.twitter))}`,
    },
    {
      key: "bluesky",
      label: "Bluesky",
      icon: "fa-brands fa-bluesky",
      href: `https://bsky.app/intent/compose?text=${enc(msg(bskyHandle || community.name, CB_HANDLES.bluesky))}`,
    },
    {
      key: "linkedin",
      label: "LinkedIn",
      icon: "fa-brands fa-linkedin-in",
      href: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(directLink)}`,
    },
    {
      key: "whatsapp",
      label: "WhatsApp",
      icon: "fa-brands fa-whatsapp",
      href: `https://api.whatsapp.com/send?text=${enc(msg(community.name, null))}`,
    },
    {
      key: "telegram",
      label: "Telegram",
      icon: "fa-brands fa-telegram",
      href: `https://t.me/share/url?url=${enc(directLink)}&text=${enc(msg(community.name, null))}`,
    },
  ];
}

const STATUS_CLASS = {
  active:   "modal-badge modal-badge--active",
  inactive: "modal-badge modal-badge--inactive",
  unknown:  "modal-badge modal-badge--unknown",
  merged:   "modal-badge modal-badge--merged",
};

function isArchivedUrl(url) {
  return typeof url === "string" && url.includes("web.archive.org/web/");
}

/** Ámbitos que van más allá de las ciudades de sus sedes: ahí cabe "escríbeles desde otra zona". */
const BROAD_SCOPES = new Set(["regional", "national", "international"]);

/**
 * Minúscula **sólo en la inicial**: la frase de identidad encadena etiquetas que están en
 * mayúscula de rótulo ("Presencial", "Nacional (España)") y dichas de corrido tienen que
 * sonar a prosa. Bajar la cadena entera se come los nombres propios de dentro.
 */
function lowerFirst(value, locale) {
  if (typeof value !== "string" || !value) return value;
  return value.charAt(0).toLocaleLowerCase(locale) + value.slice(1);
}

function formatPlaceList(names, locale) {
  try {
    return new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(names);
  } catch {
    return names.join(", ");
  }
}

export function CommunityModal({ community, tagsMap, audienceMap, cbHandles = [], childCount = 0, onClose, onGoToMap, onOpenCommunity }) {
  const { t, i18n } = useTranslation();
  const { filterComunities } = useCommunityActions();
  const allCommunities = useAllCommunities();
  const childrenByParentId = useChildrenByParentId();
  const mergedFromById = useMergedFromById();
  const organizedById = useOrganizedById();
  const [tagsExpanded, setTagsExpanded] = useState(false);
  const [audienceExpanded, setAudienceExpanded] = useState(false);
  const [openUrlGroup, setOpenUrlGroup] = useState(null);
  // El desplegable de canales abierto vive dentro del cuerpo con scroll: si asoma por abajo
  // alarga el contenido y pulsar el botón saca una barra de scroll (ver dropdownPlacement.js).
  const openUrlGroupRef = useRef(null);
  const urlGroupDropsUp = useDropUp(openUrlGroup, openUrlGroupRef, ".community-modal-url-dropdown");
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [expandedQualityCommunityId, setExpandedQualityCommunityId] = useState(null);
  const qualityPanelId = useId();
  const isQualityOpen = expandedQualityCommunityId === community.id;
  const [isLinkCopied, setIsLinkCopied] = useState(false);
  const [thumbBg, setThumbBg] = useState(null);
  const shareRef = useRef(null);

  const CHIPS_THRESHOLD = 3;


  /**
   * Copia el enlace a la ficha. El resto del desplegable lleva a una red concreta, y quien
   * quiere pegarlo en su propio canal (un grupo interno, un correo) no tenía de dónde
   * sacarlo: en móvil la barra de direcciones está escondida (issue #520).
   */
  const copyCommunityLink = async () => {
    const url = buildCommunityShareUrl(community, APP_URL);
    try {
      await navigator.clipboard.writeText(url);
      setIsLinkCopied(true);
      window.setTimeout(() => setIsLinkCopied(false), 2000);
    } catch {
      // Sin permiso de portapapeles (http, Safari sin gesto previo): abrir el enlace deja a
      // la persona en una pestaña cuya URL sí puede copiar a mano.
      window.open(url, "_blank", "noopener,noreferrer");
    }
  };

  /**
   * Un grupo de canales: enlace directo si es uno solo, desplegable si son varios.
   *
   * Es una función y no el cuerpo de un `.map()` porque el grupo de eventos se pinta en
   * dos sitios según la ficha: dentro de la sección de eventos cuando hay feed, y en
   * "Enlaces" cuando no. Duplicar este bloque era garantizar que los dos se separasen.
   */
  const renderUrlGroup = ({ group: groupKey, labelKey, icon, entries: groupEntries }) => {
                const includeFallback = groupKey === FALLBACK_GROUP && showFallbackUrl;
                if (groupEntries.length === 0 && !includeFallback) return null;
                const { items, isDirect, label, icon: groupItemIcon } = resolveUrlGroupDisplay({
                  entries: groupEntries,
                  fallbackItem: includeFallback
                    ? {
                      url: communityUrl,
                      label: t("communityModal.mainLink"),
                      icon: "fas fa-arrow-up-right-from-square",
                    }
                    : null,
                  groupLabel: t(labelKey),
                  groupIcon: icon,
                });

                // Un solo canal: enlace directo, sin desplegable que abrir.
                if (isDirect) {
                  return (
                    <a
                      key={groupKey}
                      href={items[0].url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="community-modal-url-group-btn community-modal-url-group-btn--direct"
                    >
                      <i className={groupItemIcon}></i>
                      <span>{label}</span>
                      <i className="fas fa-arrow-up-right-from-square community-modal-url-group-external"></i>
                    </a>
                  );
                }

                const isOpen = openUrlGroup === groupKey;
                return (
                  <div
                    key={groupKey}
                    className="community-modal-url-group"
                    ref={isOpen ? openUrlGroupRef : null}
                  >
                    <button
                      type="button"
                      className={`community-modal-url-group-btn${isOpen ? " is-open" : ""}`}
                      onClick={() => setOpenUrlGroup(isOpen ? null : groupKey)}
                    >
                      <i className={groupItemIcon}></i>
                      <span>{label}</span>
                      <span className="community-modal-url-group-count">{items.length}</span>
                      <i className="fas fa-chevron-down community-modal-url-group-chevron"></i>
                    </button>
                    {isOpen && (
                      <div className={`community-modal-url-dropdown${urlGroupDropsUp ? " is-up" : ""}`}>
                        {items.map(({ url, label: urlLabel, icon: urlIcon }) => (
                          <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="community-modal-url-dropdown-item">
                            <i className={urlIcon}></i>
                            <span>{urlLabel}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                );
  };

  const applyFilter = (key, value) => {
    filterComunities(key, value);
    onClose();
  };

  // Cerrar con Escape
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Cerrar dropdown de enlaces al clicar fuera
  useEffect(() => {
    if (!openUrlGroup) return;
    const handler = (e) => {
      if (!e.target.closest(".community-modal-url-groups")) setOpenUrlGroup(null);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [openUrlGroup]);

  // El aviso de "copiado" no sobrevive a cerrar el desplegable: al volver a abrirlo diría
  // que se acaba de copiar algo que se copió hace diez minutos.
  useEffect(() => {
    if (isShareOpen) return;
    setIsLinkCopied(false);
  }, [isShareOpen]);

  // Cerrar dropdown de compartir al clicar fuera
  useEffect(() => {
    if (!isShareOpen) return;
    const handler = (e) => {
      if (!shareRef.current?.contains(e.target)) setIsShareOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [isShareOpen]);

  const {
    name,
    status,
    communityType,
    eventFormat,
    geographicScope,
    langs,
    lastReviewed,
    contactInfo,
    communityUrl,
    urls: rawUrls,
    tags = [],
    targetAudience = [],
    matchesAllTags = false,
    matchesAllAudience = false,
    thumbnailUrl,
    humanValidated,
    parentId,
  } = community;

  const parentCommunity = parentId != null ? allCommunities.find((c) => c.id === parentId) : null;
  const siblingCount = parentId != null ? childrenByParentId.get(parentId) ?? 0 : 0;

  // Fusiones (src/lib/mergedCommunities.js): esta comunidad continúa en otra, o es el destino
  // en el que continúan otras. Las dos caras enlazan a la ficha correspondiente: quien llega
  // desde un enlace viejo tiene que poder seguir hasta la comunidad viva.
  const mergeTarget = findMergeTarget(community, allCommunities);
  const mergedFrom = mergedFromById.get(community.id) ?? [];

  // Autoría (src/lib/organizedCommunities.js): las comunidades del directorio que organizan
  // esta, y los encuentros que organiza ella. Las dos caras se pintan siempre, con el estado
  // del otro lado: una asociación dormida puede seguir sacando su conferencia, y al revés.
  const organizers = findOrganizers(community, allCommunities);
  const organizes = organizedById.get(community.id) ?? [];
  const description = resolveShortDescription(community, i18n.resolvedLanguage);
  const openToChannelLinks = resolveOpenToChannelLinks(community);


  const languages = normalizeCommunityLangs(langs);

  // Sedes (src/lib/communityLocations.js): un badge por sede, y una línea que dice dónde hay
  // actividad presencial o, si no consta ninguna, por qué. La ficha no sabe qué zona del mapa
  // está mirando la persona, así que no resalta ninguna sede.
  const locations = getDisplayLocations(community);
  // La frase que responde "¿qué es esto?" sin descifrar seis badges. Los badges siguen ahí:
  // son el control de filtrado, y quitarlos cambiaría lo que se puede hacer desde la ficha.
  const identityParts = resolveIdentityParts({
    communityType,
    eventFormat,
    geographicScope,
    places: locations.map((location) => location.name),
    langs: languages,
  });

  const fichaGaps = resolveFichaGaps(community);
  const announcesGaps = shouldAnnounceFichaGaps(fichaGaps);
  const missingLocationReason = isMergedCommunity(community) ? null : resolveMissingLocationReason(community);
  const presenceLine = resolveHeaderPresenceLine({
    locationCount: locations.length,
    geographicScope,
    broadScopes: BROAD_SCOPES,
  });
  // URLs a mostrar: las entradas de `urls`, y communityUrl como fallback si no hay ninguna web.
  // `urlsByKind` existe solo para las preguntas de clave única ("¿tiene feed OTE?"); lo que
  // se pinta son las entradas, porque puede haber dos del mismo kind con etiquetas distintas.
  const urlGroups = groupUrlEntries(rawUrls, t);

  // El grupo de canales de eventos, para pintarlo dentro de la sección de eventos. `null`
  // cuando sólo contiene el propio feed: ahí no dice nada que la sección no diga ya.
  const eventsUrlGroup = (() => {
    const group = withEmptyUrlGroups(urlGroups).find(({ group: key }) => key === "events");
    if (!group || group.entries.length === 0) return null;
    const meaningful = group.entries.filter((entry) => entry.kind !== "ote");
    return meaningful.length > 0 ? { ...group, entries: meaningful } : null;
  })();
  const urlsByKind = toLegacyUrlMap(rawUrls);
  const urlEntries = urlGroups.flatMap((group) => group.entries);
  const hasCommunityUrlInUrls = urlEntries.some((entry) => entry.url === communityUrl);
  const showFallbackUrl = communityUrl && !hasCommunityUrlInUrls;
  const communityUrlIsArchived = isArchivedUrl(communityUrl);
  const cardProgress = getCommunityCardProgress(community);
  const reviewBadge = isCommunityCardUpToDate(community, undefined, cardProgress)
    ? "upToDate"
    : getCommunityReviewStatus(community);
  const hasMissingCardDetails = cardProgress.missing.length > 0;
  const nextReviewDate = reviewBadge === "upToDate"
    ? getCommunityReviewExpiryDate(lastReviewed)
    : null;
  const cardQualityAction = hasMissingCardDetails ? "missing" : nextReviewDate ? "nextReview" : "review";

  return (
    <div className="community-modal-overlay" onClick={onClose}>
      <div
        className="community-modal-box"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={name}
      >
        {/* Cabecera */}
        <div className="community-modal-header">
          {thumbnailUrl && (
            <div
              className="community-modal-thumbnail-wrap"
              style={thumbBg ? { background: thumbBg, borderColor: thumbBg } : undefined}
            >
              <img
                src={thumbnailUrl}
                alt={name}
                className="community-modal-thumbnail"
                onLoad={(e) => {
                  const color = extractDominantColor(e.currentTarget);
                  if (color) setThumbBg(color);
                }}
              />
            </div>
          )}
          <div className="community-modal-header-info">
            <h2 className="community-modal-name">{name}</h2>
            <div className="community-modal-badges">
              <button
                type="button"
                className={STATUS_CLASS[status] || STATUS_CLASS.unknown}
                onClick={() => applyFilter("status", status)}
                title={t("communityModal.filterByStatus", { status: t(`status.${status}`) })}
              >
                {t(`status.${status}`)}
              </button>
              {communityType && communityType.toLowerCase() !== "n/a" && (
                <button
                  type="button"
                  className="modal-badge modal-badge--type"
                  onClick={() => applyFilter("communityType", communityType)}
                  title={t("communityModal.filterByType", { communityType: t(`communityType.${communityType}`) })}
                >
                  {t(`communityType.${communityType}`)}
                </button>
              )}
              {eventFormat && (
                <button
                  type="button"
                  className="modal-badge modal-badge--format"
                  onClick={() => applyFilter("eventFormat", eventFormat)}
                  title={t("communityModal.filterByFormat", { eventFormat: t(`eventFormat.${eventFormat}`) })}
                >
                  {t(`eventFormat.${eventFormat}`)}
                </button>
              )}
              {geographicScope && geographicScope !== "unknown" && (
                <button
                  type="button"
                  className="modal-badge modal-badge--scope"
                  onClick={() => applyFilter("geographicScope", geographicScope)}
                  title={t("communityModal.filterByScope", { scope: t(`geographicScope.${geographicScope}`) })}
                >
                  <i className="fas fa-compass"></i> {t(`geographicScope.${geographicScope}`)}
                </button>
              )}
              {languages.map((code) => (
                <button
                  key={code}
                  type="button"
                  className="modal-badge modal-badge--language"
                  onClick={() => applyFilter("langs", code)}
                  title={t("communityModal.filterByLanguage", { language: t(`language.${code}`) })}
                >
                  {t(`language.${code}`)}
                </button>
              ))}
              {locations.map((location) => (
                hasCoordinates(location.latLon) && onGoToMap ? (
                  <button
                    key={location.name}
                    type="button"
                    className="modal-badge modal-badge--location"
                    onClick={() => onGoToMap(location.latLon)}
                    title={t("communityModal.viewOnMap")}
                  >
                    <i className="fas fa-location-dot"></i> {location.name}
                  </button>
                ) : (
                  <span key={location.name} className="modal-badge modal-badge--location modal-badge--location-static">
                    <i className="fas fa-location-dot"></i> {location.name}
                  </span>
                )
              ))}
            </div>
            {/*
              La identidad en prosa: lo mismo que dicen los badges de arriba, pero legible de
              una pasada. Seis píldoras obligan a leerlas y recomponerlas; "Conferencia ·
              presencial · ámbito nacional · en Tenerife · en español" se entiende sin más.
            */}
            {identityParts.length > 0 && (
              <p className="community-modal-identity">
                {identityParts.map((part, index) => (
                  <span key={part.kind}>
                    {index > 0 && <span className="community-modal-identity-sep" aria-hidden="true"> · </span>}
                    {part.kind === "type" && <strong>{t(`communityType.${part.value}`)}</strong>}
                    {part.kind === "format" && lowerFirst(t(`eventFormat.${part.value}`), i18n.resolvedLanguage)}
                    {part.kind === "scope" && t("communityModal.identity.scope", {
                      scope: lowerFirst(t(`geographicScope.${part.value}`), i18n.resolvedLanguage),
                    })}
                    {part.kind === "places" && t("communityModal.identity.places", {
                      places: formatPlaceList(part.value, i18n.resolvedLanguage),
                    })}
                    {part.kind === "langs" && t("communityModal.identity.langs", {
                      langs: formatPlaceList(
                        part.value.map((code) => lowerFirst(t(`language.${code}`, code), i18n.resolvedLanguage)),
                        i18n.resolvedLanguage
                      ),
                    })}
                  </span>
                ))}
              </p>
            )}
            {presenceLine && (
              <p className="community-modal-locations-note">
                {presenceLine.showsPlaces && (
                  <strong>{t("communityModal.locations.presence", {
                    places: formatPlaceList(locations.map((location) => location.name), i18n.resolvedLanguage),
                  })}</strong>
                )}
                {presenceLine.showsPlaces && presenceLine.showsScope && " · "}
                {presenceLine.showsScope && (
                  t("communityModal.locations.broadScope")
                )}
              </p>
            )}
            {missingLocationReason && (
              <p className="community-modal-locations-note community-modal-locations-note--missing">
                <i className="fas fa-location-dot" aria-hidden="true"></i>{" "}
                {t(`communityModal.locations.missing.${missingLocationReason}`)}
              </p>
            )}
            <div className="community-modal-header-meta">
              {lastReviewed && (
                <span><i className="fas fa-clock-rotate-left"></i> {t("communityModal.reviewed", { date: lastReviewed })}</span>
              )}
              {contactInfo && (
                <span>
                  <i className="fas fa-envelope"></i>{" "}
                  <a href={`mailto:${contactInfo}`}>{contactInfo}</a>
                </span>
              )}
            </div>
          </div>
          <button className="community-modal-close" onClick={onClose} aria-label={t("communityModal.close")}>
            <i className="fas fa-times"></i>
          </button>
        </div>

        {/* Cuerpo */}
        <div className="community-modal-body">

          {/*
            El aviso va aquí, lo primero del cuerpo y no colgando del título "Colaborar":
            es un dato sobre la ficha entera, y donde estaba antes se leía como si fuese una
            advertencia sobre colaborar. No se marca en la tarjeta ni en el mapa a propósito:
            lo llevarían 570 de 657 y la cuadrícula pasaría a ser un campo de alertas.
          */}
          {/*
            Fusión: esta comunidad ya no existe por separado. El aviso va lo primero del
            cuerpo, por delante del de revisión pendiente: si la comunidad continúa en otra,
            es el único dato que importa antes de seguir leyendo la ficha.
          */}
          {isMergedCommunity(community) && (
            <div className="community-modal-merged">
              <i className="fa-solid fa-code-merge" aria-hidden="true"></i>
              <div>
                <strong>{t("communityModal.mergedTitle")}</strong>
                {mergeTarget ? (
                  <>
                    <p>{t("communityModal.mergedBody", { name: mergeTarget.name })}</p>
                    {onOpenCommunity && (
                      <button
                        type="button"
                        className="community-modal-merged-cta"
                        onClick={() => onOpenCommunity(mergeTarget.id)}
                      >
                        {t("communityModal.mergedCta", { name: mergeTarget.name })}
                        {" "}<i className="fas fa-arrow-right" aria-hidden="true"></i>
                      </button>
                    )}
                  </>
                ) : (
                  <p>{t("communityModal.mergedBodyUnknown")}</p>
                )}
              </div>
            </div>
          )}
          {parentCommunity && (
            <button
              type="button"
              className="community-modal-parent-network"
              onClick={() => applyFilter("parentId", String(parentCommunity.id))}
            >
              <i className="fa-solid fa-sitemap" aria-hidden="true"></i>
              <span>{t("communityModal.partOfNetwork", { name: parentCommunity.name })}</span>
              {siblingCount > 1 && (
                <span className="community-modal-parent-network__count">
                  {t("communityModal.networkCount", { count: siblingCount })}
                </span>
              )}
              <i className="fa-solid fa-arrow-right" aria-hidden="true"></i>
            </button>
          )}

          <div className="community-modal-section">
            <h3 className="community-modal-section-title">
              <i className="fas fa-align-left"></i> {t("communityModal.shortDescription")}
            </h3>
            {description.text && (
              <p
                className="community-modal-summary"
                lang={description.isFallback ? description.lang : undefined}
              >
                {description.text}
              </p>
            )}
            {/*
              El hueco se nombra, y **en el sitio del texto que falta**: una ficha sin
              descripción ni etiquetas era una cabecera y dos botones, que es lo que ve quien
              abre cuatro de cada diez fichas activas.

              Sustituye al "sin descripción breve todavía" en vez de sumarse a él. Apilados
              decían dos veces lo mismo, y justo debajo del aviso de ficha pendiente de revisar
              eran tres párrafos seguidos pidiendo ayuda antes de enseñar nada.
            */}
            {announcesGaps ? (
              <p className="community-modal-ficha-gaps">
                {t("communityModal.fichaGaps.body", {
                  missing: formatPlaceList(
                    fichaGaps.slice(0, 3).map((gap) => t(`communityModal.fichaGaps.item.${gap}`)),
                    i18n.resolvedLanguage
                  ),
                })}{" "}
                <a href={buildContributionPath({ mode: "edit", identifier: community.id })}>
                  {t("communityModal.fichaGaps.action")}
                </a>
              </p>
            ) : (
              !description.text && (
                <p className="community-modal-summary community-modal-summary--missing">
                  {t("communityModal.noDescription")}
                </p>
              )
            )}
            {/*
              Cuando la ficha se lee en un idioma que no es el de su descripción, se dice en
              voz alta en vez de dejar un párrafo en otro idioma sin explicación: quien lo ve
              es justo quien puede traducirlo, así que el aviso lleva la invitación.
            */}
            {description.isFallback && (
              <p className="community-modal-summary-note">
                {t("communityModal.descriptionFallback", {
                  language: t(`language.${description.lang}`, description.lang),
                })}
              </p>
            )}
          </div>

          {/*
            "De qué va" en filas etiqueta/valor, no en tres secciones.

            Lo que decidió la forma es la **ficha vacía**: 165 de las 413 activas no tienen ni
            descripción ni temáticas, y con una sección por campo el 40% del directorio enseñaba
            títulos huérfanos. Una fila que falta no deja encabezado detrás, y cuando no queda
            ninguna el hueco se nombra en vez de quedar en blanco.

            Van juntas porque responden la misma pregunta —de qué trata la comunidad y si puedo
            acercarme—, que es a lo que viene quien abre una ficha. Esto es un directorio de
            comunidades: la agenda de eventos es un extra que tienen 108 de 670.
          */}
          {(tags.length > 0 || matchesAllTags || targetAudience.length > 0 || matchesAllAudience
            || normalizeOpenTo(community.openTo).length > 0) && (
            <div className="community-modal-section">
              <h3 className="community-modal-section-title">
                <i className="fas fa-tags"></i> {t("communityModal.aboutTitle")}
              </h3>
              <dl className="community-modal-about">
                {(tags.length > 0 || matchesAllTags) && (
                  <div className="community-modal-about-row">
                    <dt>{t("communityModal.aboutRow.tags")}</dt>
                    <dd>
                      {matchesAllTags && tags.length === 0 ? (
                        <p className="community-modal-generalist-note">
                          <i className="fas fa-infinity"></i> {t("communityModal.allTopics")}
                        </p>
                      ) : (
                        <div className="community-modal-chips">
                          {(tagsExpanded ? tags : tags.slice(0, CHIPS_THRESHOLD)).map((tagId) => (
                            <button
                              key={tagId}
                              type="button"
                              className="community-modal-chip community-modal-chip--tag"
                              onClick={() => applyFilter("tags", tagId)}
                              title={t("communityModal.filterByTag", { tag: tagsMap[tagId] || tagId })}
                            >
                              {tagsMap[tagId] || tagId}
                            </button>
                          ))}
                          {!tagsExpanded && tags.length > CHIPS_THRESHOLD && (
                            <button type="button" className="community-modal-chip community-modal-chip--more" onClick={() => setTagsExpanded(true)}>
                              {t("communityModal.showMore", { count: tags.length - CHIPS_THRESHOLD })}
                            </button>
                          )}
                          {tagsExpanded && tags.length > CHIPS_THRESHOLD && (
                            <button type="button" className="community-modal-chip community-modal-chip--more" onClick={() => setTagsExpanded(false)}>
                              {t("communityModal.showLess")}
                            </button>
                          )}
                        </div>
                      )}
                    </dd>
                  </div>
                )}

                {(targetAudience.length > 0 || matchesAllAudience) && (
                  <div className="community-modal-about-row">
                    <dt>{t("communityModal.aboutRow.audience")}</dt>
                    <dd>
                      {matchesAllAudience && targetAudience.length === 0 ? (
                        <p className="community-modal-generalist-note">
                          <i className="fas fa-infinity"></i> {t("communityModal.allAudience")}
                        </p>
                      ) : (
                        <div className="community-modal-chips">
                          {(audienceExpanded ? targetAudience : targetAudience.slice(0, CHIPS_THRESHOLD)).map((audId) => (
                            <button
                              key={audId}
                              type="button"
                              className="community-modal-chip community-modal-chip--audience"
                              onClick={() => applyFilter("targetAudience", audId)}
                              title={t("communityModal.filterByAudience", { audience: audienceMap[audId] || audId })}
                            >
                              {audienceMap[audId] || audId}
                            </button>
                          ))}
                          {!audienceExpanded && targetAudience.length > CHIPS_THRESHOLD && (
                            <button type="button" className="community-modal-chip community-modal-chip--more" onClick={() => setAudienceExpanded(true)}>
                              {t("communityModal.showMore", { count: targetAudience.length - CHIPS_THRESHOLD })}
                            </button>
                          )}
                          {audienceExpanded && targetAudience.length > CHIPS_THRESHOLD && (
                            <button type="button" className="community-modal-chip community-modal-chip--more" onClick={() => setAudienceExpanded(false)}>
                              {t("communityModal.showLess")}
                            </button>
                          )}
                        </div>
                      )}
                    </dd>
                  </div>
                )}

                {normalizeOpenTo(community.openTo).length > 0 && (
                  <div className="community-modal-about-row">
                    <dt>{t("communityModal.aboutRow.openTo")}</dt>
                    <dd>
                      {/*
                        El badge filtra, como los otros siete del modal, y su `title` lo dice:
                        era el único que explicaba la opción sin avisar de que el clic filtra y
                        cierra la ficha.
                      */}
                      <div className="community-modal-badges">
                        {normalizeOpenTo(community.openTo).map((option) => <button key={option} type="button"
                          className="modal-badge" onClick={() => applyFilter("openTo", option)}
                          title={t("openTo.filterBadge", { description: t(`openTo.descriptions.${option}`) })}
                        >{t(`openTo.labels.${option}`)}</button>)}
                      </div>
                      {/*
                        Lo accionable para quien está leyendo esta ficha: el canal por donde se
                        solicita. Son como mucho dos, no uno por badge — los cinco "quiero
                        sumarme" comparten `collaborate`.
                      */}
                      {openToChannelLinks.length > 0 && (
                        <div className="community-modal-open-to-links">
                          {openToChannelLinks.map(({ kind, url }) => (
                            <a key={kind} href={url} target="_blank" rel="noopener noreferrer"
                              className="community-modal-open-to-link">
                              <i className={kind === "cfp" ? "fas fa-bullhorn" : "fas fa-handshake-angle"}
                                aria-hidden="true"></i>
                              {t(`openTo.channelLink.${kind}`)}
                              <i className="fas fa-arrow-up-right-from-square" aria-hidden="true"></i>
                            </a>
                          ))}
                        </div>
                      )}
                      {/*
                        Declararlo sin publicar por dónde es una promesa sin puerta, y le pasa a
                        la mitad de las activas.
                      */}
                      {hasOpenToContactGap(community) && (
                        <p className="community-modal-summary-note">{t("openTo.contactGap")}</p>
                      )}
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          )}

          {/* URLs agrupadas */}
          {(urlEntries.length > 0 || showFallbackUrl) && (
            <div className="community-modal-section">
              <h3 className="community-modal-section-title">
                <i className="fas fa-link"></i> {t("communityModal.links")}
              </h3>
              <div className="community-modal-url-groups">
                {withEmptyUrlGroups(urlGroups)
                  /*
                    Con feed, el grupo "Eventos" se pinta dentro de la sección de eventos: ahí
                    es donde se está hablando de eso, y aquí quedaba como un eco. En 56 de las
                    95 fichas con feed ese grupo era **sólo** el propio feed, justo debajo de
                    la línea que ya lo nombra y lo enlaza.
                  */
                  .filter(({ group: groupKey }) => !(urlsByKind.ote && groupKey === "events"))
                  .map((group) => {
                    return renderUrlGroup(group);
                                  })}
              </div>
              {communityUrlIsArchived && (
                <p className="community-modal-url-note">
                  {t("communityModal.archivedUrlNote")}
                </p>
              )}
            </div>
          )}

          {/*
            Un encuentro que no tiene canales propios (issue #475): no se copian los de la
            comunidad organizadora. Una URL repetida en dos fichas se valida dos veces y al
            archivar un canal hay que acordarse de los dos sitios. Lo que se ofrece es la vía
            para añadir el canal que falte y el enlace a los canales de quien lo organiza.
          */}
          {urlEntries.length === 0 && !showFallbackUrl && organizers.length > 0 && (
            <div className="community-modal-section">
              <h3 className="community-modal-section-title">
                <i className="fas fa-link"></i> {t("communityModal.links")}
              </h3>
              <p className="community-modal-no-channels">
                {t("communityModal.noOwnChannels")}
              </p>
              <div className="community-modal-no-channels-actions">
                <a href={buildContributionPath({ mode: "edit", identifier: community.id })}>
                  {t("communityModal.noOwnChannelsCta")} <i className="fas fa-arrow-right" aria-hidden="true"></i>
                </a>
                {organizers.map((organizer) => (
                  <button
                    key={organizer.id ?? organizer.name}
                    type="button"
                    className={`community-modal-relation${organizer.status !== "active" ? " community-modal-relation--dimmed" : ""}`}
                    onClick={() => onOpenCommunity?.(organizer.id)}
                    disabled={!onOpenCommunity || organizer.id == null}
                  >
                    {t("communityModal.noOwnChannelsOrganizer", { name: organizer.name })}
                  </button>
                ))}
              </div>
            </div>
          )}



          {/*
            Eventos: la agenda del feed y, debajo, dónde publica la comunidad. Todo lo de
            eventos en un sitio — el grupo "Eventos" de la lista de canales quedaba como un
            eco de esta sección, y en 56 de las 95 fichas con feed ese grupo era sólo el
            propio feed, justo bajo la línea que ya lo nombra.
          */}
          {urlsByKind.ote && (
            <div className="community-modal-events">
              <OteEvents feedUrl={urlsByKind.ote} communityName={name} />
              {eventsUrlGroup && (
                <div className="community-modal-events-channels">
                  <span>{t("communityModal.eventsChannels")}</span>
                  <div className="community-modal-url-groups">{renderUrlGroup(eventsUrlGroup)}</div>
                </div>
              )}
            </div>
          )}

          {/* Comunidades hijas */}
          {communityType === "umbrella-org" && childCount > 0 && (
            <div className="community-modal-children">
              <i className="fa-solid fa-sitemap" aria-hidden="true"></i>
              <span className="community-modal-children-count">
                {t("communityCard.childrenCount", { count: childCount })}
              </span>
              <button
                type="button"
                className="community-modal-children-btn"
                onClick={() => { applyFilter("parentId", String(community.id)); }}
              >
                {t("communityCard.viewChildren")}
                {" "}<i className="fa-solid fa-arrow-right" aria-hidden="true"></i>
              </button>
            </div>
          )}

          {/* Comunidades que se fusionaron en esta (cara inversa, derivada en el store) */}
          {mergedFrom.length > 0 && (
            <div className="community-modal-section">
              <h3 className="community-modal-section-title">
                <i className="fa-solid fa-code-merge"></i> {t("communityModal.mergedFromTitle")}
              </h3>
              <p className="community-modal-merged-from-intro">{t("communityModal.mergedFromBody")}</p>
              <div className="community-modal-merged-from">
                {mergedFrom.map((merged) => (
                  <button
                    key={merged.id ?? merged.name}
                    type="button"
                    className="community-modal-merged-from-item"
                    onClick={() => onOpenCommunity?.(merged.id)}
                    disabled={!onOpenCommunity || merged.id == null}
                  >
                    {merged.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Quién organiza esta comunidad (issue #475) */}
          {organizers.length > 0 && (
            <div className="community-modal-section">
              <h3 className="community-modal-section-title">
                <i className="fa-solid fa-people-group"></i> {t("communityModal.organizedByTitle")}
                {/*
                  La advertencia de que aquí sólo salen las comunidades del directorio
                  —no las empresas, patrocinadores ni el apoyo institucional— pasa a un
                  tooltip: eran tres líneas de letra pequeña debajo de una lista que suele
                  tener uno o dos elementos.
                */}
                <span className="community-modal-title-info-anchor" tabIndex={0} role="note">
                  <i className="fa-solid fa-circle-info community-modal-title-info-icon"></i>
                  <span className="community-modal-title-info">{t("communityModal.organizedByNote")}</span>
                </span>
              </h3>
              <div className="community-modal-relations">
                {organizers.map((organizer) => (
                  <button
                    key={organizer.id ?? organizer.name}
                    type="button"
                    className={`community-modal-relation${organizer.status !== "active" ? " community-modal-relation--dimmed" : ""}`}
                    onClick={() => onOpenCommunity?.(organizer.id)}
                    disabled={!onOpenCommunity || organizer.id == null}
                  >
                    <span>{organizer.name}</span>
                    {organizer.status !== "active" && (
                      <span className="community-modal-relation__status">
                        {t(`status.${organizer.status}`)}
                      </span>
                    )}
                  </button>
                ))}
              </div>
              {/*
                Un encuentro tiene muchos más organizadores reales (empresas, patrocinadores,
                apoyo institucional) que el directorio no lista. Sin esta nota, una lista con
                una sola comunidad se lee como "lo organiza solo esta gente".
              */}
            </div>
          )}

          {/* Encuentros que organiza esta comunidad (cara inversa, derivada en el store) */}
          {organizes.length > 0 && (
            <div className="community-modal-section">
              <h3 className="community-modal-section-title">
                <i className="fa-solid fa-calendar-days"></i> {t("communityModal.organizesTitle")}
              </h3>
              <div className="community-modal-relations">
                {organizes.map((organized) => (
                  <button
                    key={organized.id ?? organized.name}
                    type="button"
                    className={`community-modal-relation${organized.status !== "active" ? " community-modal-relation--dimmed" : ""}`}
                    onClick={() => onOpenCommunity?.(organized.id)}
                    disabled={!onOpenCommunity || organized.id == null}
                  >
                    <span>{organized.name}</span>
                    {organized.status !== "active" && (
                      <span className="community-modal-relation__status">
                        {t(`status.${organized.status}`)}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}


          {/* Colaborar + Community Builders */}
          <div className="community-modal-two-col">
            <div className="community-modal-section">
              <h3 className="community-modal-section-title community-modal-collaboration-title" aria-labelledby={`${qualityPanelId}-heading`}>
                <span id={`${qualityPanelId}-heading`}>
                  <i className="fas fa-pen-to-square" aria-hidden="true"></i> {t("communityModal.collaborate")}
                </span>
                <button
                  type="button"
                  className="community-modal-card-quality-action"
                  aria-expanded={isQualityOpen}
                  aria-controls={qualityPanelId}
                  onClick={() => setExpandedQualityCommunityId(isQualityOpen ? null : community.id)}
                >
                  {t(`communityModal.cardQuality.${cardQualityAction}`)}
                  <i className="fas fa-chevron-down" aria-hidden="true"></i>
                </button>
              </h3>
              <div className="community-modal-card-quality" id={qualityPanelId} hidden={!isQualityOpen}>
                <strong>{t(reviewBadge === "pending"
                  ? "communityModal.pendingReviewTitle"
                  : `communityCard.quality.${reviewBadge}`)}</strong>
                {!humanValidated && <p>{t("communityModal.pendingReviewBody")}</p>}
                {hasMissingCardDetails ? (
                  <ul>
                    {cardProgress.missing.map((key) => (
                      <li key={key}>{t(`contribution.cardReview.missing.${key}`)}</li>
                    ))}
                  </ul>
                ) : nextReviewDate && <p>{t("communityModal.cardQuality.renewOn", { date: nextReviewDate })}</p>}
                {reviewBadge === "expired" && <p>{t("communityCard.quality.expiredHelp", { date: lastReviewed })}</p>}
                {reviewBadge === "validated" && <p>{t("communityCard.quality.noReviewDate")}</p>}
              </div>
              <div className="community-modal-urls community-modal-collaboration-actions">
                <a
                  href={buildContributionPath({ mode: "edit", identifier: community.id })}
                  className="community-modal-url-item community-modal-share-btn"
                >
                    <i className="fas fa-pen-to-square"></i>
                    <span>{t(humanValidated ? "communityModal.edit" : "communityModal.pendingReviewCta")}</span>
                </a>
                <div className="community-modal-url-group" ref={shareRef}>
                  <button
                    type="button"
                    className={`community-modal-url-item community-modal-share-btn${isShareOpen ? " is-open" : ""}`}
                    onClick={() => setIsShareOpen((v) => !v)}
                  >
                    <i className="fas fa-share-nodes"></i>
                    <span>{t("communityModal.share")}</span>
                    <i className="fas fa-chevron-down community-modal-url-group-chevron"></i>
                  </button>
                  {isShareOpen && (
                    <div className="community-modal-url-dropdown community-modal-share-dropdown">
                      <button
                        type="button"
                        className="community-modal-url-dropdown-item community-modal-url-dropdown-item--action"
                        onClick={copyCommunityLink}
                      >
                        <i className={isLinkCopied ? "fas fa-check" : "fas fa-link"}></i>
                        <span>{isLinkCopied ? t("communityModal.copyLinkDone") : t("communityModal.copyLink")}</span>
                      </button>
                      <span className="community-modal-url-dropdown-separator" aria-hidden="true"></span>
                      {buildShareLinks(community, t).map(({ key, label, icon, href }) => (
                        <a
                          key={key}
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="community-modal-url-dropdown-item"
                        >
                          <i className={icon}></i>
                          <span>{label}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="community-modal-section">
              <h3 className="community-modal-section-title">
                <i className="fa-solid fa-people-group"></i> Community Builders
                {cbHandles.length > 0 && (
                  <span className="community-modal-cb-tooltip-anchor" tabIndex={0} role="note">
                    <i className="fa-solid fa-circle-info community-modal-cb-info-icon"></i>
                    <span className="community-modal-cb-tooltip">
                      {t("communityModal.cbTooltip")}
                    </span>
                  </span>
                )}
              </h3>
              {cbHandles.length > 0 ? (
                <div className="community-modal-cb-members">
                  {cbHandles.map((handle) => (
                    <a key={handle} href={`https://github.com/${handle}`} target="_blank" rel="noopener noreferrer" className="community-modal-cb-member" title={t("communityModal.githubHandle", { handle })}>
                      <img src={`https://github.com/${handle}.png?size=40`} alt={handle} className="community-modal-cb-avatar" />
                      <span>@{handle}</span>
                    </a>
                  ))}
                </div>
              ) : (
                <p className="community-modal-cb-inline-cta">
                  {t("communityModal.cbCta")}{" "}
                  <a href="https://combuilderses.github.io/" target="_blank" rel="noopener noreferrer">
                    {t("communityModal.cbCtaLink")}
                  </a>
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
