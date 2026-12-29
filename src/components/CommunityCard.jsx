import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { resolveShortDescription } from "../lib/localizedText.js";
import {
  communityDateTimestamp,
  getCommunityCardProgress,
  getCommunityReviewStatus,
} from "../lib/communityCardQuality.js";
import { InfoTooltip } from "./OpenToOptions.jsx";
import { useFavoritesStore } from "../stores/favorites.store.js";
import { isFavorite } from "../lib/favoriteCommunities.js";

/**
 * Iniciales con las que se rellena el hueco cuando una comunidad no tiene logo. Una o dos,
 * saltándose los artículos y conectores, que no identifican nada.
 */
const PALABRAS_VACIAS = new Set(["de", "del", "la", "las", "el", "los", "y", "the", "of", "for", "-"]);
const REVIEW_ICONS = {
  current: "fas fa-check",
  validated: "fas fa-shield",
  pending: "far fa-clock",
  expired: "far fa-clock",
};
const REVIEW_TITLES = {
  validated: "communityCard.quality.validatedTitle",
  expired: "communityCard.quality.expiredTitle",
};

export function communityInitials(name = "") {
  const palabras = String(name)
    .split(/[\s/_-]+/)
    .map((palabra) => palabra.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter((palabra) => palabra && !PALABRAS_VACIAS.has(palabra.toLowerCase()));

  if (palabras.length === 0) return "?";
  return palabras
    .slice(0, 2)
    .map((palabra) => palabra[0].toUpperCase())
    .join("");
}

export function CommunityCard({
  community,
  isHighlighted = false,
  isMuted = false,
  showReviewDate = false,
  onOpen,
}) {
  const { t, i18n } = useTranslation();
  const {
    name: comunidad,
    thumbnailUrl: miniatura,
  } = community;
  // La descripción se resuelve contra el locale de la interfaz: el canónico está en el
  // idioma de la comunidad y hay que marcar con `lang` cuando no coinciden (src/lib/localizedText.js).
  const description = resolveShortDescription(community, i18n.resolvedLanguage);
  const descriptionId = useId();
  const progress = getCommunityCardProgress(community);
  const complete = progress.missing.length === 0;
  const progressSummary = complete
    ? t("communityCard.quality.complete")
    : t("communityCard.quality.missing");
  const reviewStatus = getCommunityReviewStatus(community);
  const upToDate = complete && reviewStatus === "current";
  const reviewBadge = upToDate ? "upToDate" : reviewStatus;
  const reviewLabel = t(`communityCard.quality.${reviewBadge}`);
  const reviewTitle = REVIEW_TITLES[reviewBadge] ? t(REVIEW_TITLES[reviewBadge]) : reviewLabel;
  const reviewDate = community.lastReviewed;
  const knownReviewDate = communityDateTimestamp(reviewDate) !== null;
  const openModal = () => onOpen?.(community.id);
  const isSaved = useFavoritesStore((state) => isFavorite(state.favoriteIds, community.id));
  // Una imagen que no carga (fichero renombrado o borrado) salía como icono roto: el `src`
  // solo caía al sustituto cuando `thumbnailUrl` venía vacío, no cuando daba 404.
  const [imagenFallida, setImagenFallida] = useState(false);
  const sinLogo = !miniatura || imagenFallida;

  const cardClassName = [
    "card",
    "mycard",
    "mycard--simple",
    isHighlighted ? "mycard--highlighted" : "",
    isMuted ? "mycard--muted" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={cardClassName}>
      <div
        className="card-image card-image--clickable"
        onClick={openModal}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            openModal();
          }
        }}
        role="button"
        tabIndex={0}
        aria-label={comunidad}
        aria-describedby={description.text ? descriptionId : undefined}
        title={t("communityCard.viewDetails", { name: comunidad })}
      >
        <figure className="image is-1by1 community-card-media">
          {sinLogo ? (
            // Sustituto local, no una imagen de relleno traída de bulma.io: hacer que la
            // cuadrícula dependa de un tercero para pintarse —y de paso contarle quién la
            // mira— es mucho a cambio de un rectángulo gris. Las iniciales al menos
            // distinguen una comunidad de otra.
            <div className="community-card-placeholder" aria-label={comunidad} role="img">
              <span>{communityInitials(comunidad)}</span>
            </div>
          ) : (
            <img src={miniatura} alt={comunidad} onError={() => setImagenFallida(true)} />
          )}
          <figcaption className="community-card-overlay">
            <div className="community-card-overlay-content">
              <span className="community-card-name">{comunidad}</span>
              {description.text && (
                <span
                  className="community-card-description"
                  id={descriptionId}
                  lang={description.isFallback ? description.lang : undefined}
                >
                  {description.text}
                </span>
              )}
            </div>
          </figcaption>
        </figure>
      </div>
      {/* Marca, no botón: una estrella pulsable en cada tarjeta es ruido en la cuadrícula
          (ver "La tarjeta no cambia" en CLAUDE.md). Se guarda desde la ficha; aquí solo se
          reconoce lo que ya está guardado. */}
      {isSaved && (
        <span className="community-card-favorite" role="img"
          aria-label={t("favorites.savedBadge")} title={t("favorites.savedBadge")}>
          <i className="fas fa-star" aria-hidden="true" />
        </span>
      )}
      <InfoTooltip
        className={`community-card-quality-badge community-card-quality-badge--${reviewStatus}`}
        label={t("communityCard.quality.progressLabel", { progress: progressSummary, name: comunidad, status: reviewLabel })}
        text={
          <>
            <strong className="community-card-quality-tip-title">{reviewTitle}</strong>
            {reviewBadge !== "validated" && (
              <span className="community-card-quality-tip-note">
                {t(`communityCard.quality.${reviewBadge}Help`, { date: reviewDate })}
              </span>
            )}
            <span className="community-card-quality-tip-note">{progressSummary}</span>
            {progress.missing.map((key) => (
              <span className="community-card-quality-tip-item" key={key}>
                {t(`contribution.cardReview.missing.${key}`)}
              </span>
            ))}
            {showReviewDate && reviewStatus !== "current" && reviewStatus !== "expired" && (
              <span className="community-card-quality-tip-note">
                {knownReviewDate
                  ? t("communityCard.quality.reviewDate", { date: reviewDate })
                  : t("communityCard.quality.noReviewDate")}
              </span>
            )}
          </>
        }
      >
        <span
          className="community-card-quality-ring"
          style={{ "--community-card-progress": `${100 * progress.completed / progress.total}%` }}
          aria-hidden="true"
        >
          <i className={REVIEW_ICONS[reviewStatus]}></i>
        </span>
      </InfoTooltip>
    </div>
  );
}
