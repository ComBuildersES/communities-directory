import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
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
  COLLABORATE_PURPOSE_LABEL_KEY,
  flattenUrlGroups,
  getOteFeedUrls,
  groupUrlEntries,
  resolveEventsChannelsLabelKey,
  toLegacyUrlMap,
  withEmptyUrlGroups,
} from "../../lib/communityUrls.js";
import { hasOpenToContactGap, normalizeOpenTo, resolveOpenToChannelLinks } from "../../lib/communityOpenTo.js";
import { resolveShortDescription } from "../../lib/localizedText.js";
import { getDisplayLocations, hasCoordinates, resolveHeaderPresenceLine, resolveMissingLocationReason } from "../../lib/communityLocations.js";
import { resolveFichaGaps, resolveIdentityParts, shouldAnnounceFichaGaps } from "../../lib/communityIdentity.js";
import { buildCommunityShareUrl } from "../../lib/communityShare.js";
import { OteEvents } from "./OteEvents.jsx";
import { FollowCommunityButton } from "./FollowCommunityButton.jsx";
import { ModalSection } from "./ModalSection.jsx";
import { useFavoritesStore } from "../../stores/favorites.store.js";
import { isFavorite } from "../../lib/favoriteCommunities.js";
import "./CommunityModal.css";

const WIDE_MODAL_QUERY = "(min-width: 768px) and (min-height: 521px)";
const APP_URL = "https://directory.communitybuilders.dev/";
const CB_SITE_URL = "https://combuilderses.github.io/";
const WIDE_FACT_CHARS = 24;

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

function isArchivedUrl(url) {
  return typeof url === "string" && url.includes("web.archive.org/web/");
}

/** Ámbitos que van más allá de las ciudades de sus sedes: ahí cabe "escríbeles desde otra zona". */
const BROAD_SCOPES = new Set(["regional", "national", "international"]);

function formatPlaceList(names, locale) {
  try {
    return new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(names);
  } catch {
    return names.join(", ");
  }
}

function useMediaQuery(query) {
  const [matches, setMatches] = useState(() =>
    typeof window !== "undefined" && window.matchMedia(query).matches
  );
  useEffect(() => {
    const media = window.matchMedia(query);
    const sync = () => setMatches(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [query]);
  return matches;
}

export function CommunityModal({ community, tagsMap, audienceMap, cbHandles = [], childCount = 0, onClose, onGoToMap, onOpenCommunity, focusEvent = null }) {
  const { t, i18n } = useTranslation();
  const { filterComunities } = useCommunityActions();
  const allCommunities = useAllCommunities();
  const childrenByParentId = useChildrenByParentId();
  const mergedFromById = useMergedFromById();
  const organizedById = useOrganizedById();
  const wideModal = useMediaQuery(WIDE_MODAL_QUERY);

  const [tagsExpanded, setTagsExpanded] = useState(false);
  const [audienceExpanded, setAudienceExpanded] = useState(false);
  const [extraChannelsOpen, setExtraChannelsOpen] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const titleId = useId();
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  const bodyRef = useRef(null);
  const eventsRef = useRef(null);
  // Lo usan el chip "Ir a eventos" y el panel de "Seguir" (atajo al calendario).
  const jumpToEvents = () => {
    const head = eventsRef.current;
    if (!head) return;
    // La sección de eventos ya no siempre es un <details>: sólo se abre si lo es.
    const parent = head.closest("details");
    if (parent) parent.open = true;
    head.focus({ preventScroll: true });
    head.scrollIntoView({ block: "start" });
  };
  const [isLinkCopied, setIsLinkCopied] = useState(false);
  const [thumbBg, setThumbBg] = useState(null);
  const shareRef = useRef(null);
  const isSaved = useFavoritesStore((state) => isFavorite(state.favoriteIds, community.id));
  const toggleSaved = useFavoritesStore((state) => state.toggleFavorite);
  const canSave = Number.isInteger(community.id);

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
   * Un canal, un chip. Sin desplegables: ver `flattenUrlGroups`.
   *
   * Es una función con nombre y no el cuerpo de un `.map()` porque los canales de eventos se
   * pintan en dos sitios según la ficha —dentro de la sección de eventos cuando hay feed, y en
   * "Enlaces" cuando no—, y duplicar el bloque era garantizar que los dos se separasen.
   */
  const renderUrlChip = ({ url, label, icon }) => (
    <a key={url} href={url} target="_blank" rel="noopener noreferrer"
      className="community-modal-url-chip" title={label}>
      <i className={icon} aria-hidden="true" />
      <span>{label}</span>
      <i className="fas fa-arrow-up-right-from-square community-modal-url-chip-external" aria-hidden="true" />
    </a>
  );

  const renderUrlChips = (groups, { fallbackItem = null } = {}) => {
    const { visible, hidden } = flattenUrlGroups({ groups, fallbackItem });
    if (visible.length === 0) return null;
    return (
      <>
        {visible.map(renderUrlChip)}
        {hidden.length > 0 && (extraChannelsOpen
          ? hidden.map(renderUrlChip)
          : (
            <button type="button" className="community-modal-url-chip community-modal-url-chip--more"
              onClick={() => setExtraChannelsOpen(true)}>
              {t("communityModal.moreChannels", { count: hidden.length })}
            </button>
          ))}
      </>
    );
  };

  /*
    Una fila de relación: el nombre lleva a la otra ficha y, si el otro lado no está activo, lo
    dice. Los dos lados tienen ciclo de vida propio (una asociación dormida que sigue sacando su
    conferencia), así que el vínculo se pinta siempre, con el estado de quien está al otro lado.
  */
  const renderRelation = (related) => (
    <button
      key={related.id ?? related.name}
      type="button"
      className={`community-modal-relation${related.status !== "active" ? " community-modal-relation--dimmed" : ""}`}
      onClick={() => onOpenCommunity?.(related.id)}
      disabled={!onOpenCommunity || related.id == null}
    >
      <span>{related.name}</span>
      {related.status !== "active" && (
        <span className="community-modal-relation__status">{t(`status.${related.status}`)}</span>
      )}
    </button>
  );

  const applyFilter = (key, value) => {
    filterComunities(key, value);
    onClose();
  };

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (previousFocus === document.body || !previousFocus?.isConnected) {
        document.querySelector(".results-summary")?.focus({ preventScroll: true });
      }
    };
  }, []);

  useLayoutEffect(() => {
    bodyRef.current.scrollTop = 0;
    closeRef.current.focus({ preventScroll: true });
  }, [community.id, community.name]);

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
  const identity = resolveIdentityParts({ communityType, eventFormat });
  const type = identity.find((part) => part.kind === "type")?.value;
  const format = identity.find((part) => part.kind === "format")?.value;
  const subtitle = [
    type && t(`communityType.${type}`),
    locations.length === 1 ? locations[0].name : format && t(`eventFormat.${format}`),
  ].filter(Boolean).join(" · ");

  const fichaGaps = resolveFichaGaps(community);
  const announcesGaps = shouldAnnounceFichaGaps(fichaGaps);
  const missingLocationReason = isMergedCommunity(community) ? null : resolveMissingLocationReason(community);
  const presenceLine = resolveHeaderPresenceLine({
    locationCount: locations.length,
    geographicScope,
    broadScopes: BROAD_SCOPES,
  });
  // URLs a mostrar: las entradas de `urls`, y communityUrl como fallback si no hay ninguna web.
  // Lo que se pinta son las entradas, porque puede haber dos del mismo kind con etiquetas
  // distintas. Ni siquiera "¿tiene feed OTE?" se responde ya con el mapa por clave: también
  // de ésos puede haber varios (`getOteFeedUrls`).
  const urlGroups = groupUrlEntries(rawUrls, t);

  // El grupo de canales de eventos, para pintarlo dentro de la sección de eventos. `null`
  // cuando sólo contiene el propio feed: ahí no dice nada que la sección no diga ya.
  const eventsUrlGroup = (() => {
    const group = withEmptyUrlGroups(urlGroups).find(({ group: key }) => key === "events");
    if (!group || group.entries.length === 0) return null;
    const meaningful = group.entries.filter((entry) => entry.kind !== "ote");
    return meaningful.length > 0 ? { ...group, entries: meaningful } : null;
  })();
  // Todos los feeds declarados, no sólo el primero: cuál se enseña lo decide el contenido al
  // abrir la ficha (`selectActiveFeedIndex`). `toLegacyUrlMap` se queda con el primero, y con
  // él DevBcn enseñaba la agenda vacía de eventos.wiki teniendo al lado la de su edición.
  const oteFeedUrls = getOteFeedUrls(rawUrls);
  const hasOteFeed = oteFeedUrls.length > 0;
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
  const contactGroups = withEmptyUrlGroups(urlGroups)
    .filter(({ group }) => !(hasOteFeed && group === "events"))
    .map((group) => ({
      ...group,
      entries: group.entries.filter(({ url }) => !openToChannelLinks.some((channel) => channel.url === url)),
    }))
    .filter(({ group, entries }) => entries.length > 0 || (group === FALLBACK_GROUP && showFallbackUrl));
  // Cuenta los canales, no las acciones (correo, mapa, salto a la agenda): lo que el número
  // tiene que responder es "¿cuántos sitios suyos hay ahí dentro?".
  const contactChannelCount = (() => {
    const { visible, hidden } = flattenUrlGroups({
      groups: contactGroups,
      fallbackItem: showFallbackUrl ? { url: communityUrl } : null,
    });
    return visible.length + hidden.length;
  })();
  const mapLocations = onGoToMap ? locations.filter(({ latLon }) => hasCoordinates(latLon)) : [];
  const firstMapLocation = mapLocations[0];
  /*
    A partir de aquí la celda de sedes deja de caber en una columna de la rejilla. El umbral es
    de caracteres y no de número de sedes: "Madrid" y "San Sebastián de los Reyes" son una sede
    cada una y no ocupan lo mismo.
  */
  /*
    Sin sedes, la celda no repite lo que ya dice otra celda de la misma rejilla: "Comunidad
    online: no tiene sede física" iba dos celdas a la derecha de "Formato de eventos: Online",
    y la de paraguas, dos a la derecha de "Tipo de comunidad: Organización paraguas". Es la
    misma regla que la cabecera ya aplica con sus badges, que aquí no se había aplicado.

    Se queda un valor de dos palabras —la pregunta "¿dónde se reúnen?" sigue teniendo respuesta,
    que es distinto de no tener fila— y la frase entera pasa al tooltip.

    `pending` **no** se acorta: "aún no consta dónde se reúne" no lo dice ninguna otra celda, y
    además es lo que pide ayuda para completar la ficha.
  */
  // Las variantes con y sin espacios conservan sus enlaces, pero se muestran una vez.
  const formerNames = [];
  const seenNames = new Set();
  for (const formerName of community.previousNames ?? []) {
    const key = formerName.replace(/\s/g, "").toLowerCase();
    if (!seenNames.has(key)) formerNames.push(formerName);
    seenNames.add(key);
  }

  const venuesTooltip = missingLocationReason && missingLocationReason !== "pending"
    ? t(`communityModal.locations.missing.${missingLocationReason}`)
    : null;
  const venuesText = locations.length > 0
    ? formatPlaceList(locations.map(({ name }) => name), i18n.resolvedLanguage)
    : (missingLocationReason
      ? t(`communityModal.locations.missing${venuesTooltip ? "Short" : ""}.${missingLocationReason}`)
      : "");
  /*
    Los indicativos de la cabecera van **sólo donde varían y donde cambian la decisión de
    abrir**: cuántos canales hay y cuántas comunidades relacionadas. En "Datos" serían siempre
    los mismos 4-6 campos y en "Cómo participar" siempre 2-3: un número constante es ruido, y
    enseña a ignorar la esquina donde sí hay información.
  */
  const relatedCount = organizers.length + organizes.length + mergedFrom.length
    + (parentCommunity ? 1 : 0)
    + (communityType === "umbrella-org" ? childCount : 0);
  const hasRelations = organizers.length > 0 || organizes.length > 0 || mergedFrom.length > 0
    || Boolean(parentCommunity) || (communityType === "umbrella-org" && childCount > 0);
  const showOrganizerChannels = contactGroups.length === 0 && !contactInfo && !hasOteFeed && organizers.length > 0;

  return (
    <dialog ref={dialogRef} className="community-modal-overlay" aria-labelledby={titleId}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
    >
      <div className="community-modal-box">
        <div className="community-modal-header">
          {thumbnailUrl && (
            <div className="community-modal-thumbnail-wrap"
              style={thumbBg ? { background: thumbBg, borderColor: thumbBg } : undefined}>
              <img src={thumbnailUrl} alt="" className="community-modal-thumbnail"
                onLoad={(event) => {
                  const color = extractDominantColor(event.currentTarget);
                  if (color) setThumbBg(color);
                }} />
            </div>
          )}
          <h2 id={titleId} className="community-modal-name">{name}</h2>
          {/* En la cabecera, junto al nombre: guardar es una decisión sobre la comunidad
              entera, y abajo competiría con "Revisar ficha", que es otra cosa. Una alta aún
              sin id no se puede guardar (el id es lo que sobrevive a un cambio de nombre). */}
          {canSave && (
            <button type="button"
              className={`community-modal-favorite${isSaved ? " is-active" : ""}`}
              onClick={() => toggleSaved(community.id)}
              aria-pressed={isSaved}
              aria-label={t(isSaved ? "favorites.remove" : "favorites.add", { name })}
              title={t(isSaved ? "favorites.removeTitle" : "favorites.addTitle")}>
              <i className={isSaved ? "fas fa-star" : "far fa-star"} aria-hidden="true" />
            </button>
          )}
          {/* Junto a la estrella: guardar es "en este navegador", seguir es "en tu lector". */}
          <FollowCommunityButton community={community} name={name}
            onJumpToEvents={hasOteFeed ? jumpToEvents : null} />
          <button ref={closeRef} type="button" className="community-modal-close" onClick={onClose}
            aria-label={t("communityModal.close")}>
            <i className="fas fa-times" aria-hidden="true" />
          </button>
        </div>

        <div ref={bodyRef} className="community-modal-body">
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
          {!wideModal && (subtitle || status === "inactive") && (
            <div className="community-modal-intro">
              {subtitle && <p>{subtitle}</p>}
              {status === "inactive" && <span className="modal-badge modal-badge--inactive">{t("status.inactive")}</span>}
            </div>
          )}

          <ModalSection className="community-modal-sec--lead" defaultOpen
            title={t("communityModal.shortDescription")} icon="fas fa-align-left">
            {formerNames.length > 0 && (
              <p className="community-modal-previous-names">
                {t("communityModal.previousNames", { names: formatPlaceList(formerNames, i18n.resolvedLanguage) })}
              </p>
            )}
            {description.text && (
              <p
                className="community-modal-summary"
                lang={description.isFallback ? description.lang : undefined}
              >
                {description.text}
              </p>
            )}
            {announcesGaps ? (
              <p className="community-modal-ficha-gaps">
                {t("communityModal.fichaGaps.body", {
                  missing: formatPlaceList(
                    fichaGaps.slice(0, 3).map((gap) => t(`communityModal.fichaGaps.item.${gap}`)),
                    i18n.resolvedLanguage
                  ),
                })}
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
          </ModalSection>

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
          {(tags.length > 0 || matchesAllTags || targetAudience.length > 0 || matchesAllAudience) && (
            <ModalSection title={t("communityModal.aboutTitle")} icon="fas fa-tags" defaultOpen>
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
              </dl>
            </ModalSection>
          )}

          {(status || type || eventFormat || (geographicScope && geographicScope !== "unknown")
            || languages.length > 0 || locations.length > 0 || missingLocationReason) && (
            <ModalSection key={`data-${community.id ?? name}`} className="community-modal-data"
              title={t("communityModal.communityData")} icon="fas fa-list-ul">
                <dl className="community-modal-facts">
                  {status && (
                    <div><dt>{t("resultsBar.filterLabel.status")}</dt><dd>{t(`status.${status}`)}</dd></div>
                  )}
                  {type && (
                    <div><dt>{t("mobileFilters.communityType")}</dt><dd>{t(`communityType.${type}`)}</dd></div>
                  )}
                  {eventFormat && (
                    <div><dt>{t("mobileFilters.eventFormat")}</dt>
                      <dd>{format ? t(`eventFormat.${format}`) : t("communityModal.unreportedFormat")}</dd>
                    </div>
                  )}
                  {geographicScope && geographicScope !== "unknown" && (
                    <div><dt>{t("resultsBar.filterLabel.geographicScope")}</dt><dd>{t(`geographicScope.${geographicScope}`)}</dd></div>
                  )}
                  {languages.length > 0 && (
                    <div><dt><i className="fas fa-language" aria-hidden="true" /> {t("sidebar.langs")}</dt>
                      <dd>{formatPlaceList(languages.map((code) => t(`language.${code}`)), i18n.resolvedLanguage)}</dd>
                    </div>
                  )}
                  {/*
                    Las sedes son el único dato que a veces es una frase y no una palabra: tres
                    ciudades, o la explicación de por qué no hay ninguna. Cuando pasa de corto,
                    la celda ocupa la fila entera en vez de estirar de alto a sus dos vecinas y
                    partir una ciudad en dos líneas.
                  */}
                  {(locations.length > 0 || missingLocationReason) && (
                    <div className={venuesText.length > WIDE_FACT_CHARS ? "community-modal-fact--wide" : undefined}>
                      <dt><i className="fas fa-location-dot" aria-hidden="true" /> {t("communityModal.venues")}</dt>
                      <dd>
                        {venuesText}
                        {venuesTooltip && (
                          <span className="community-modal-title-info-anchor" tabIndex={0} role="note">
                            <i className="fa-solid fa-circle-info community-modal-title-info-icon"></i>
                            <span className="community-modal-title-info">{venuesTooltip}</span>
                          </span>
                        )}
                      </dd>
                    </div>
                  )}
                </dl>
                {presenceLine?.showsScope && <p className="community-modal-locations-note">{t("communityModal.locations.broadScope")}</p>}
            </ModalSection>
          )}

          {(contactGroups.length > 0 || contactInfo || firstMapLocation || showOrganizerChannels) && (
            <ModalSection key={`links-${community.id ?? name}`} className="community-modal-contact"
              title={t("communityModal.linksAndContact")} icon="fas fa-link"
              meta={contactChannelCount || null}>
                <div className="community-modal-url-groups">
                  {renderUrlChips(contactGroups, {
                    fallbackItem: showFallbackUrl
                      ? { url: communityUrl, label: t("communityModal.mainLink"), icon: "fas fa-arrow-up-right-from-square" }
                      : null,
                  })}
                </div>
                {/*
                  Correo, mapa y el salto a la agenda no son canales de la comunidad: son
                  acciones de la ficha. Van en su propia rejilla, no con un margen suelto
                  dentro de la de canales — en una rejilla de columnas iguales, un margen en
                  una celda rompe justo la alineación que la rejilla viene a dar.
                */}
                {(contactInfo || mapLocations.length > 0 || hasOteFeed) && (
                <div className="community-modal-url-groups community-modal-url-groups--actions">
                  {contactInfo && (
                    <a href={`mailto:${contactInfo}`} className="community-modal-url-chip community-modal-url-chip--action" title={contactInfo}>
                      <i className="fas fa-envelope" aria-hidden="true" />
                      <span>{t("communityModal.sendEmail")}</span>
                    </a>
                  )}
                  {mapLocations.length === 1 && (
                    <button type="button" className="community-modal-url-chip community-modal-url-chip--action"
                      aria-label={t("communityModal.viewVenueOnMap", { name: firstMapLocation.name })}
                      onClick={() => onGoToMap(firstMapLocation.latLon)}>
                      <i className="fas fa-location-dot" aria-hidden="true" />
                      <span>{t("communityModal.viewOnMap")}</span>
                    </button>
                  )}
                  {mapLocations.length > 1 && (
                    <details key={`map-${community.id ?? name}`} className="community-modal-map-links">
                      <summary className="community-modal-url-chip community-modal-url-chip--action">
                        <i className="fas fa-location-dot" aria-hidden="true" />
                        <span>{t("communityModal.viewVenuesOnMap")}</span>
                        <i className="fas fa-chevron-down community-modal-url-group-chevron" aria-hidden="true" />
                      </summary>
                      <ul className="community-modal-map-venues">
                        {mapLocations.map(({ name: venueName, latLon }) => (
                          <li key={venueName}>
                            <button type="button" className="community-modal-url-chip"
                              aria-label={t("communityModal.viewVenueOnMap", { name: venueName })} onClick={() => onGoToMap(latLon)}>
                              <span>{venueName}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  {hasOteFeed && (
                    <button type="button" className="community-modal-url-chip community-modal-url-chip--action" onClick={jumpToEvents}>
                      <i className="fas fa-calendar-days" aria-hidden="true" />
                      <span>{t("communityModal.jumpToEvents")}</span>
                    </button>
                  )}
                </div>
                )}
                {showOrganizerChannels && (
                  <>
                    <p className="community-modal-no-channels">
                      {t("communityModal.noOwnChannels")}
                    </p>
                    <div className="community-modal-no-channels-actions">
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
                  </>
                )}
                {communityUrlIsArchived && (
                  <p className="community-modal-url-note">
                    {t("communityModal.archivedUrlNote")}
                  </p>
                )}
            </ModalSection>
          )}


          {/*
            "Cómo participar" sale de "De qué va" —que responde de qué trata la comunidad— y se
            junta con su canal: qué aceptan y por dónde se pide son las dos mitades de la misma
            pregunta, y estaban en el mismo `dd` sin que nada lo dijera.

            Aquí los badges **no filtran**. Un chip de temáticas que filtra es descubrimiento y
            encaja con quien explora; en esta sección quien lee quiere actuar (apuntarse), y el
            clic le cerraba la ficha y le reordenaba el listado por debajo. Era la misma etiqueta
            haciendo dos trabajos opuestos según dónde viviese. El filtrado por "abierta a" sigue
            en el panel de filtros, que es donde se piden los recortes del directorio.
          */}
          {normalizeOpenTo(community.openTo).length > 0 && (
            <ModalSection title={t("communityModal.participateTitle")} icon="fas fa-user-plus"
              className="community-modal-participate">
              <dl className="community-modal-about">
                <div className="community-modal-about-row">
                  <dt>{t("communityModal.participateAccepts")}</dt>
                  <dd>
                    <div className="community-modal-badges">
                      {normalizeOpenTo(community.openTo).map((option) => (
                        <span key={option} className="modal-badge modal-badge--open-to"
                          title={t(`openTo.descriptions.${option}`)}
                        >{t(`openTo.labels.${option}`)}</span>
                      ))}
                    </div>
                  </dd>
                </div>
                {/*
                  Lo accionable para quien está leyendo esta ficha: el canal por donde se
                  solicita. No es uno por badge —los cinco "quiero sumarme" comparten
                  `collaborate`—, pero sí uno por destino: una ficha puede publicar una página
                  para colaborar y otra para patrocinio, y cada una se lee por su etiqueta.
                */}
                {openToChannelLinks.length > 0 && (
                  <div className="community-modal-about-row">
                    <dt>{t("communityModal.participateChannel")}</dt>
                    <dd>
                      {/*
                        El canal se pinta como los chips de "Enlaces y contacto": es la misma
                        clase de cosa —un enlace que saca de la ficha— y así alinea con los
                        badges de arriba en vez de empezar medio centímetro a su izquierda.
                        El icono del megáfono dice "convocatoria"; el de información, que
                        detrás hay una página que lo explica. El anterior era un apretón de
                        manos en ángulo, que no lo reconoce nadie.
                      */}
                      <div className="community-modal-open-to-links">
                        {openToChannelLinks.map(({ kind, url, label, purpose }) => (
                          <a key={url} href={url} target="_blank" rel="noopener noreferrer"
                            className="community-modal-url-chip">
                            <i className={kind === "cfp" ? "fas fa-bullhorn" : "fas fa-circle-info"}
                              aria-hidden="true"></i>
                            {/* Lo que nombra la puerta: el nombre propio si lo hay, y si no
                                el id de `purpose`, que se traduce. */}
                            <span>
                              {label
                                ?? (purpose && t(COLLABORATE_PURPOSE_LABEL_KEY(purpose)))
                                ?? t(`openTo.channelLink.${kind}`)}
                            </span>
                            <i className="fas fa-arrow-up-right-from-square community-modal-url-chip-external"
                              aria-hidden="true"></i>
                          </a>
                        ))}
                      </div>
                    </dd>
                  </div>
                )}
              </dl>
              {/*
                Declararlo sin publicar por dónde es una promesa sin puerta, y le pasa a la
                mitad de las activas. El aviso vive aquí, que es donde se nota el hueco.
              */}
              {hasOpenToContactGap(community) && (
                <p className="community-modal-summary-note">{t("openTo.contactGap")}</p>
              )}
            </ModalSection>
          )}

          {/*
            Un encuentro que no tiene canales propios (issue #475): no se copian los de la
            comunidad organizadora. Una URL repetida en dos fichas se valida dos veces y al
            archivar un canal hay que acordarse de los dos sitios. Lo que se ofrece es la vía
            para añadir el canal que falte y el enlace a los canales de quien lo organiza.
          */}
          {/*
            Eventos: la agenda del feed y, debajo, dónde publica la comunidad. Todo lo de
            eventos en un sitio — el grupo "Eventos" de la lista de canales quedaba como un
            eco de esta sección, y en 56 de las 95 fichas con feed ese grupo era sólo el
            propio feed, justo bajo la línea que ya lo nombra.
          */}
          {hasOteFeed && (
            <OteEvents key={community.id ?? name} feedUrls={oteFeedUrls} communityName={name} summaryRef={eventsRef}
              focusEvent={focusEvent} onFocusReady={jumpToEvents}
              agendaLinks={eventsUrlGroup ? renderUrlChips([eventsUrlGroup]) : null}
              agendaLabelKey={eventsUrlGroup ? resolveEventsChannelsLabelKey(eventsUrlGroup.entries) : null} />
          )}

          {/*
            Todas las relaciones en una sección, con filas iguales: rol · nombre · estado.
            Eran cinco bloques sueltos con cinco diseños, flotando entre las secciones, y cada
            uno obligaba a entender de nuevo qué estaba mirando.

            El aviso de fusión **de la propia ficha** no entra aquí: sigue arriba del todo,
            porque no es una relación más sino una redirección — quien llega por un enlace
            viejo tiene que poder seguir hasta la comunidad viva antes de leer nada.
          */}
          {hasRelations && (
            <ModalSection className="community-modal-related"
              title={t("communityModal.relatedTitle")} icon="fa-solid fa-sitemap"
              meta={relatedCount || null}>
              <dl className="community-modal-about">
                {organizers.length > 0 && (
                  <div className="community-modal-about-row">
                    <dt>
                      {t("communityModal.organizedByTitle")}
                      {/*
                        La advertencia de que aquí sólo salen las comunidades del directorio
                        —no las empresas, patrocinadores ni el apoyo institucional— va en un
                        tooltip: eran tres líneas de letra pequeña debajo de una lista que
                        suele tener uno o dos elementos.
                      */}
                      <span className="community-modal-title-info-anchor" tabIndex={0} role="note">
                        <i className="fa-solid fa-circle-info community-modal-title-info-icon"></i>
                        <span className="community-modal-title-info">{t("communityModal.organizedByNote")}</span>
                      </span>
                    </dt>
                    <dd><div className="community-modal-relations">{organizers.map(renderRelation)}</div></dd>
                  </div>
                )}

                {organizes.length > 0 && (
                  <div className="community-modal-about-row">
                    <dt>{t("communityModal.organizesTitle")}</dt>
                    <dd><div className="community-modal-relations">{organizes.map(renderRelation)}</div></dd>
                  </div>
                )}

                {parentCommunity && (
                  <div className="community-modal-about-row">
                    <dt>{t("communityModal.relatedRow.network")}</dt>
                    <dd>
                      <div className="community-modal-relations">
                        {renderRelation(parentCommunity)}
                        <button type="button" className="community-modal-relation-link"
                          onClick={() => applyFilter("parentId", String(parentCommunity.id))}>
                          {t("communityCard.viewChildren")}
                          {siblingCount > 1 && ` ${t("communityModal.networkCount", { count: siblingCount })}`}
                          {" "}<i className="fa-solid fa-arrow-right" aria-hidden="true"></i>
                        </button>
                      </div>
                    </dd>
                  </div>
                )}

                {communityType === "umbrella-org" && childCount > 0 && (
                  <div className="community-modal-about-row">
                    <dt>{t("communityModal.relatedRow.children")}</dt>
                    <dd>
                      <div className="community-modal-relations">
                        <span className="community-modal-children-count">
                          {t("communityCard.childrenCount", { count: childCount })}
                        </span>
                        <button type="button" className="community-modal-relation-link"
                          onClick={() => applyFilter("parentId", String(community.id))}>
                          {t("communityCard.viewChildren")}
                          {" "}<i className="fa-solid fa-arrow-right" aria-hidden="true"></i>
                        </button>
                      </div>
                    </dd>
                  </div>
                )}

                {mergedFrom.length > 0 && (
                  <div className="community-modal-about-row">
                    <dt>
                      {t("communityModal.mergedFromTitle")}
                      <span className="community-modal-title-info-anchor" tabIndex={0} role="note">
                        <i className="fa-solid fa-circle-info community-modal-title-info-icon"></i>
                        <span className="community-modal-title-info">{t("communityModal.mergedFromBody")}</span>
                      </span>
                    </dt>
                    <dd><div className="community-modal-relations">{mergedFrom.map(renderRelation)}</div></dd>
                  </div>
                )}
              </dl>
            </ModalSection>
          )}


          {/*
            Community Builders: lo que este bloque tiene que hacer es **reclutar**. Que quien
            dinamiza la comunidad y aterriza en su ficha entienda que detrás del directorio hay
            una red de gente que organiza comunidades tech en español. Eso no se decía en
            ninguna parte: lo que había era una rejilla de avatares de GitHub bajo el título
            "Community Builders", que a quien no conoce la iniciativa no le dice nada — y que
            además pedía una imagen a avatars.githubusercontent.com por cada handle.

            Sin recuento a propósito: una cifra pequeña resta, y mantenerla cuesta.

            El dato sigue significando lo mismo que antes —hay alguien del programa, activo o
            pasado—, y por eso nunca se escribe "mantenida por": no es autoría de la ficha.
          */}
          <ModalSection className="community-modal-cb" title="Community Builders"
            icon="fa-solid fa-people-group">
            {cbHandles.length > 0 ? (
              <>
                <p className="community-modal-cb-reps">
                  {t("communityModal.cb.representatives", {
                    count: cbHandles.length,
                    names: formatPlaceList(cbHandles.map((handle) => `@${handle}`), i18n.resolvedLanguage),
                  })}
                </p>
                <p className="community-modal-cb-inline-cta">
                  <a href={CB_SITE_URL} target="_blank" rel="noopener noreferrer">
                    {t("communityModal.cb.meetCta")}
                    {" "}<i className="fas fa-arrow-up-right-from-square" aria-hidden="true"></i>
                  </a>
                </p>
              </>
            ) : (
              <>
                <p className="community-modal-cb-invite">
                  <strong>{t("communityModal.cb.inviteTitle")}</strong>{" "}
                  {t("communityModal.cb.inviteBody")}
                </p>
                <p className="community-modal-cb-inline-cta">
                  <a href={CB_SITE_URL} target="_blank" rel="noopener noreferrer">
                    {t("communityModal.cb.inviteCta")}
                    {" "}<i className="fas fa-arrow-up-right-from-square" aria-hidden="true"></i>
                  </a>
                </p>
              </>
            )}
          </ModalSection>

          {/*
            El metadato del registro, en una sola columna — dejó de tener tres contenidos sin relación
            entre sí cuando las acciones se fueron a la barra fija y CB a su propia sección.
          */}
          <ModalSection key={`review-${community.id ?? name}`} className="community-modal-record"
            title={t("communityModal.aboutRecord")} icon="fas fa-file-lines">
            <div className="community-modal-card-quality">
              <strong>{t(reviewBadge === "pending"
                ? "communityModal.pendingReviewTitle"
                : `communityCard.quality.${reviewBadge}`)}</strong>
              {lastReviewed && reviewBadge !== "expired" && <p>{t("communityModal.reviewed", { date: lastReviewed })}</p>}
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
          </ModalSection>
        </div>
        {/*
          Editar y Compartir son acciones de la ficha entera, no de una sección: vivían dentro
          de un colapsable opcional al final, que es donde nadie las encontraba. En barra fija
          quedan fuera del scroll y, en móvil, a tiro de pulgar — que es justo donde tiene que
          estar "Revisar ficha", la acción que el proyecto quiere empujar.
        */}
        <div className="community-modal-actions">
          <a
            href={buildContributionPath({ mode: "edit", identifier: community.id })}
            className="community-modal-url-item community-modal-edit-btn"
          >
            <i className="fas fa-pen-to-square" aria-hidden="true" />
            <span>{t(humanValidated ? "communityModal.edit" : "communityModal.pendingReviewCta")}</span>
          </a>
          <div className="community-modal-url-group" ref={shareRef}>
            <button
              type="button"
              className={`community-modal-url-item community-modal-share-btn${isShareOpen ? " is-open" : ""}`}
              aria-expanded={isShareOpen}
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
    </dialog>
  );
}
