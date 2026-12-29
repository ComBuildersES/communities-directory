import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import "./FollowPanel.css";

/*
  Botón RSS + panel de "Seguir" (#350). Lo usan la ficha (`FollowCommunityButton`) y la barra de
  resultados (`SearchFollowButton`): dos copias del mismo panel acaban distintas en el primer
  cambio de texto.

  - **Un panel aunque haya una sola opción**: los navegadores ya no tienen gestor de feeds, así
    que lo único posible es copiar la URL para un lector, y un clic que copia sin decir nada
    parece no hacer nada.
  - **Icono de RSS, no campana**: la campana promete notificaciones que no existen.
  - Escape cierra el panel, no lo que lo contiene: `preventDefault` evita el `cancel` de un
    `<dialog>` (la ficha).

  `options`: `[{ key, label, hint, url }]`. `children`: notas y atajos bajo la lista.
*/
export function FollowPanel({ options, title, buttonLabel, buttonTitle, buttonText, className = "", buttonClassName, panelClassName = "", children }) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(null);
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onPointer = (event) => {
      if (!wrapRef.current?.contains(event.target)) setIsOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [isOpen]);

  if (!options?.length) return null;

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

  const close = () => setIsOpen(false);

  return (
    <div ref={wrapRef} className={`follow-panel-wrap ${className}`.trim()}
      onKeyDown={(event) => {
        if (event.key === "Escape" && isOpen) {
          event.preventDefault();
          event.stopPropagation();
          close();
          buttonRef.current?.focus();
        }
      }}>
      <button ref={buttonRef} type="button"
        className={`${buttonClassName}${isOpen ? " is-open" : ""}`}
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label={buttonLabel}
        title={buttonTitle}>
        <i className="fas fa-rss" aria-hidden="true" />
        {buttonText && <span>{buttonText}</span>}
      </button>

      {isOpen && (
        <div className={`follow-panel ${panelClassName}`.trim()} role="dialog" aria-label={title}>
          <p className="follow-panel-title">{title}</p>
          <ul className="follow-panel-list">
            {options.map((option) => (
              <li key={option.key ?? option.url} className="follow-panel-item">
                <span className="follow-panel-label">
                  <strong>{option.label}</strong>
                  {option.hint && <span className="follow-panel-hint">{option.hint}</span>}
                </span>
                <button type="button" className="button is-small follow-panel-copy"
                  onClick={() => copy(option.url)}
                  aria-label={t("follow.copyAria", { what: option.label })}>
                  <i className={`fas ${copiedUrl === option.url ? "fa-check" : "fa-copy"}`} aria-hidden="true" />
                  <span aria-live="polite">{copiedUrl === option.url ? t("follow.copied") : t("follow.copy")}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="follow-panel-note">{t("follow.note")}</p>
          {typeof children === "function" ? children({ close }) : children}
        </div>
      )}
    </div>
  );
}
