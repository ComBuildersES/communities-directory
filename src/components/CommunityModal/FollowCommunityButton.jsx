import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { resolveFollowOptions } from "../../lib/feedSubscriptions.js";

/*
  "Seguir" en la cabecera de la ficha, junto a la estrella (#350).

  - **Un botón que abre un panel**, no un icono por feed: "cambios en el directorio" y "sus
    eventos" son dos preguntas distintas, y el panel las explica justo cuando importa.
  - **No suscribe con un clic**: los navegadores ya no tienen gestor de feeds, así que lo que
    se puede hacer es copiar la URL para pegarla en un lector. Por eso es un panel aunque haya
    una sola opción: un clic que copia sin decir nada parece no hacer nada.
  - **Icono de RSS, no campana**: la campana promete notificaciones que no existen.
  - **El calendario no se repite aquí**: vive en la sección de eventos (con "este evento" y
    "toda la agenda"); el panel lleva un atajo a ella. Dos sitios con los mismos destinos se
    desincronizan en el primer cambio.
*/
export function FollowCommunityButton({ community, name, onJumpToEvents }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || "es";
  const [isOpen, setIsOpen] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(null);
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const options = resolveFollowOptions(community, { locale });

  useEffect(() => {
    if (!isOpen) return undefined;
    const onPointer = (event) => {
      if (!wrapRef.current?.contains(event.target)) setIsOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [isOpen]);

  if (options.length === 0) return null;
  const hasAgenda = options.some((option) => option.kind === "agenda");

  const copy = async (url) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      setTimeout(() => setCopiedUrl((current) => (current === url ? null : current)), 2000);
    } catch {
      // Sin permiso de portapapeles: abrir la URL es mejor que fallar en silencio.
      window.open(url, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <div ref={wrapRef} className="community-modal-follow"
      onKeyDown={(event) => {
        // Escape cierra el panel, no la ficha entera: `preventDefault` evita el `cancel` del <dialog>.
        if (event.key === "Escape" && isOpen) {
          event.preventDefault();
          event.stopPropagation();
          setIsOpen(false);
          buttonRef.current?.focus();
        }
      }}>
      <button ref={buttonRef} type="button"
        className={`community-modal-favorite${isOpen ? " is-open" : ""}`}
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label={t("follow.button", { name })}
        title={t("follow.buttonTitle")}>
        <i className="fas fa-rss" aria-hidden="true" />
      </button>

      {isOpen && (
        <div className="community-modal-follow-panel" role="dialog" aria-label={t("follow.title", { name })}>
          <p className="community-modal-follow-title">{t("follow.title", { name })}</p>
          <ul className="community-modal-follow-list">
            {options.map((option) => (
              <li key={option.url} className="community-modal-follow-item">
                <span className="community-modal-follow-label">
                  <strong>{t(`follow.${option.kind}`)}</strong>
                  <span className="community-modal-follow-hint">
                    {option.host ? `${option.host} · ` : ""}{t(`follow.${option.kind}Hint`)}
                  </span>
                </span>
                <button type="button" className="button is-small community-modal-follow-copy"
                  onClick={() => copy(option.url)}
                  aria-label={t("follow.copyAria", { what: t(`follow.${option.kind}`) })}>
                  <i className={`fas ${copiedUrl === option.url ? "fa-check" : "fa-copy"}`} aria-hidden="true" />
                  <span aria-live="polite">{copiedUrl === option.url ? t("follow.copied") : t("follow.copy")}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="community-modal-follow-note">{t("follow.note")}</p>
          {hasAgenda && onJumpToEvents && (
            <button type="button" className="community-modal-follow-link"
              onClick={() => { setIsOpen(false); onJumpToEvents(); }}>
              <i className="fas fa-calendar-days" aria-hidden="true" />
              <span>{t("follow.calendar")}</span>
            </button>
          )}
          <p className="community-modal-follow-note">{t("follow.many")}</p>
        </div>
      )}
    </div>
  );
}
