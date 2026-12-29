import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDropUp } from "../../lib/dropdownPlacement.js";
import {
  buildEventIcsFilename,
  buildEventIcsHref,
  buildFeedCalendarUrls,
  buildGoogleCalendarUrl,
} from "../../lib/eventCalendar.js";
import { buildOteReaderUrl } from "../CommunityModal/oteEvents.js";
import "../CommunityModal/CommunityModal.css";

/*
  Los dos desplegables de calendario de un evento OTE (#605). Los usan la ficha de la comunidad
  (`OteEvents.jsx`) y la vista de Novedades: dos copias acaban ofreciendo cosas distintas.

  Son **dos botones y no uno** a propósito: "añadir este evento" y "suscribirse a toda la
  agenda" son dos preguntas, y con un solo desplegable alguien se suscribía a dieciséis eventos
  por querer apuntar una fecha.

  Calendario primero y RSS después: lo habitual es apuntar una fecha o tener la agenda en el
  calendario; el lector de feeds es el caso minoritario.
*/

const PANEL_SELECTOR = ".community-modal-ote-add-dropdown";

/** Abierto/cerrado con clic fuera y Escape. Escape no cierra lo que lo contiene (un `<dialog>`). */
function useDropdown() {
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!isOpen) return undefined;
    const onPointer = (event) => {
      if (!ref.current?.contains(event.target)) setIsOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [isOpen]);
  const onKeyDown = (event) => {
    if (event.key === "Escape" && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
    }
  };
  return { isOpen, setIsOpen, ref, onKeyDown };
}

/**
 * Añadir **este** evento: Google Calendar y `.ics`. Sólo el icono: el texto del evento sigue
 * mandando y la fila no gana altura; lleva `aria-label` y `title`.
 */
export function AddEventToCalendar({ event, locale, className = "" }) {
  const { t } = useTranslation();
  const { isOpen, setIsOpen, ref, onKeyDown } = useDropdown();
  const dropsUp = useDropUp(isOpen, ref, PANEL_SELECTOR);
  if (!event) return null;

  const icsHref = buildEventIcsHref(event, { locale });
  /*
    La plantilla de Google sólo tiene `text`, `dates`, `location` y `details`: la URL del
    evento y el CFP viajan dentro de los detalles. Las etiquetas las pone quien pinta, porque
    `eventCalendar.js` es lógica pura y no conoce i18next.
  */
  const googleUrl = buildGoogleCalendarUrl(event, {
    locale,
    labels: {
      eventUrl: t("communityModal.oteEvents.details.eventUrl"),
      cfp: t("communityModal.oteEvents.details.cfp"),
      cfpDeadline: t("communityModal.oteEvents.details.cfpDeadline"),
    },
  });
  if (!googleUrl && !icsHref) return null;

  return (
    <div className={`community-modal-ote-add ${className}`.trim()} ref={ref} onKeyDown={onKeyDown}>
      <button
        type="button"
        className={`community-modal-ote-add-icon${isOpen ? " is-open" : ""}`}
        aria-expanded={isOpen}
        aria-label={t("communityModal.oteEvents.addEvent")}
        title={t("communityModal.oteEvents.addEvent")}
        onClick={() => setIsOpen((open) => !open)}
      >
        <i className="fas fa-calendar-plus" aria-hidden="true"></i>
      </button>
      {isOpen && (
        <div className={`community-modal-url-dropdown community-modal-ote-add-dropdown${dropsUp ? " is-up" : ""}`}>
          <p className="community-modal-ote-add-scope">{t("communityModal.oteEvents.addEvent")}</p>
          {googleUrl && (
            <a href={googleUrl} target="_blank" rel="noopener noreferrer"
              className="community-modal-url-dropdown-item" onClick={() => setIsOpen(false)}>
              <i className="fas fa-calendar-day" aria-hidden="true"></i>
              <span>{t("communityModal.oteEvents.addToGoogle")}</span>
            </a>
          )}
          {icsHref && (
            <a href={icsHref} download={buildEventIcsFilename(event, locale)}
              className="community-modal-url-dropdown-item" onClick={() => setIsOpen(false)}>
              <i className="fas fa-file-arrow-down" aria-hidden="true"></i>
              <span>{t("communityModal.oteEvents.addToIcs")}</span>
            </a>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Suscribirse a **toda la agenda** de un feed: Google Calendar, Apple/Outlook (webcal), RSS y
 * el lector de OTE. El feed en crudo no se ofrece: es JSON y ningún calendario lo lee. Los
 * conversores son de OTE y sólo se visitan al pulsar.
 *
 * `extra`: algo que pintar al final del panel (la vista de Novedades avisa de las otras
 * fuentes de la misma comunidad).
 */
export function FollowAgendaMenu({ feedUrl, communityName, locale, className = "", buttonClassName = "", label, extra = null }) {
  const { t } = useTranslation();
  const { isOpen, setIsOpen, ref, onKeyDown } = useDropdown();
  const dropsUp = useDropUp(isOpen, ref, PANEL_SELECTOR);
  const feedCalendar = buildFeedCalendarUrls(feedUrl, { locale });
  const readerUrl = buildOteReaderUrl(feedUrl);
  if (!feedCalendar && !readerUrl) return null;
  const close = () => setIsOpen(false);

  return (
    <div className={`community-modal-ote-add ${className}`.trim()} ref={ref} onKeyDown={onKeyDown}>
      <button
        type="button"
        className={`community-modal-url-group-btn community-modal-ote-subscribe ${buttonClassName}${isOpen ? " is-open" : ""}`.trim()}
        aria-expanded={isOpen}
        aria-label={communityName ? t("communityModal.oteEvents.scopeFeedNamed", { community: communityName }) : undefined}
        onClick={() => setIsOpen((open) => !open)}
      >
        <i className="fas fa-bell" aria-hidden="true"></i>
        <span>{label ?? t("communityModal.oteEvents.followAgenda")}</span>
        <i className="fas fa-chevron-down community-modal-url-group-chevron" aria-hidden="true"></i>
      </button>
      {isOpen && (
        <div className={`community-modal-url-dropdown community-modal-ote-add-dropdown${dropsUp ? " is-up" : ""}`}>
          <p className="community-modal-ote-add-scope">
            {communityName
              ? t("communityModal.oteEvents.scopeFeedNamed", { community: communityName })
              : t("communityModal.oteEvents.scopeFeed")}
          </p>
          {feedCalendar && (
            <>
              <a href={feedCalendar.google} target="_blank" rel="noopener noreferrer"
                className="community-modal-url-dropdown-item" onClick={close}>
                <i className="fas fa-calendar-days" aria-hidden="true"></i>
                <span>{t("communityModal.oteEvents.subscribeGoogle")}</span>
              </a>
              <a href={feedCalendar.webcal} className="community-modal-url-dropdown-item" onClick={close}>
                <i className="fas fa-calendar-check" aria-hidden="true"></i>
                <span>{t("communityModal.oteEvents.subscribeWebcal")}</span>
              </a>
              <a href={feedCalendar.rss} target="_blank" rel="noopener noreferrer"
                className="community-modal-url-dropdown-item" onClick={close}>
                <i className="fas fa-rss" aria-hidden="true"></i>
                <span>{t("communityModal.oteEvents.subscribeRss")}</span>
              </a>
            </>
          )}
          {readerUrl && (
            <a href={readerUrl} target="_blank" rel="noopener noreferrer"
              className="community-modal-url-dropdown-item" onClick={close}>
              <i className="fas fa-binoculars" aria-hidden="true"></i>
              <span>{t("communityModal.oteEvents.openReader")}</span>
            </a>
          )}
          {extra}
        </div>
      )}
    </div>
  );
}
