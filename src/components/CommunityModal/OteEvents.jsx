import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDropUp } from "../../lib/dropdownPlacement.js";
import {
  buildEventIcsFilename,
  buildEventIcsHref,
  buildFeedCalendarUrls,
  buildGoogleCalendarUrl,
} from "../../lib/eventCalendar.js";
import { resolveOteText } from "../../lib/oteText.js";
import {
  buildOteReaderUrl,
  fetchOteFeed,
  formatEventDate,
  getEventLocationLabel,
  getFeedAttribution,
  resolveCfpState,
  resolveEventDateNoteKey,
  selectCarouselEvents,
} from "./oteEvents.js";

const OTE_ABOUT_URL = "https://opentechevents.org/";

/** El `lang` del elemento, sólo si el texto no está en el idioma de la página. */
function textLang(resolved, locale) {
  const lang = resolved?.lang;
  if (!lang) return undefined;
  return lang.toLowerCase().split("-")[0] === String(locale ?? "").toLowerCase().split("-")[0]
    ? undefined
    : lang;
}

/** Feed de la comunidad; si no admite CORS, quedan disponibles sus enlaces. */
export function OteEvents({ feedUrl, communityName }) {
  const { t, i18n } = useTranslation();
  const [state, setState] = useState({ status: "loading", feed: null });
  const [activeIndex, setActiveIndex] = useState(0);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const addRef = useRef(null);
  // Vuelca hacia arriba si no cabe debajo: ver `dropdownPlacement.js`.
  const dropsUp = useDropUp(isAddOpen, addRef, ".community-modal-ote-add-dropdown");

  useEffect(() => {
    if (!feedUrl) return undefined;
    const controller = new AbortController();
    setState({ status: "loading", feed: null });
    setActiveIndex(0);
    fetchOteFeed(feedUrl, { signal: controller.signal })
      .then((feed) => setState({ status: "ready", feed }))
      .catch((error) => {
        if (error.name === "AbortError") return;
        setState({ status: "error", feed: null });
      });
    return () => controller.abort();
  }, [feedUrl]);

  useEffect(() => {
    if (!isAddOpen) return undefined;
    const onPointer = (event) => {
      if (!event.target.closest(".community-modal-ote-add")) setIsAddOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setIsAddOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [isAddOpen]);

  if (!feedUrl) return null;

  const { feed, status } = state;
  const { events, upcoming } = selectCarouselEvents(feed?.events);
  const attribution = status === "ready" ? getFeedAttribution(feed, feedUrl) : { label: null, url: null };
  const readerUrl = buildOteReaderUrl(feedUrl);
  const index = Math.min(activeIndex, Math.max(0, events.length - 1));
  const event = events[index];
  const place = event ? getEventLocationLabel(event) : null;
  const dateNoteKey = event ? resolveEventDateNoteKey(event) : null;
  const cfp = event ? resolveCfpState(event) : null;
  /*
    El locale activo viaja a todo lo que lleva texto del feed: lo que la comunidad haya
    traducido se enseña y se añade al calendario en el idioma en que se está leyendo el
    directorio, y lo que no, se queda en el suyo marcado con su idioma.
  */
  const locale = i18n.resolvedLanguage;
  const eventName = event ? resolveOteText(event, "name", locale) : null;
  const icsHref = event ? buildEventIcsHref(event, { locale }) : null;
  /*
    La plantilla de Google sólo tiene `text`, `dates`, `location` y `details`: la URL del
    evento y el CFP no tienen campo propio y viajan dentro de los detalles. Las etiquetas
    las pone la ficha porque `eventCalendar.js` es lógica pura y no conoce i18next.
  */
  const googleUrl = event ? buildGoogleCalendarUrl(event, {
    locale,
    labels: {
      eventUrl: t("communityModal.oteEvents.details.eventUrl"),
      cfp: t("communityModal.oteEvents.details.cfp"),
      cfpDeadline: t("communityModal.oteEvents.details.cfpDeadline"),
    },
  }) : null;
  const feedCalendar = buildFeedCalendarUrls(feedUrl, { locale });
  const title = t(`communityModal.oteEvents.${events.length ? (upcoming ? 'upcoming' : 'past') : 'title'}`);
  const move = (direction) => setActiveIndex(Math.max(0, Math.min(events.length - 1, index + direction)));

  return (
    <section className="community-modal-section community-modal-ote" aria-label={title}>
      <div className="community-modal-ote-header">
        {/*
          La procedencia va **en la línea del título**, no en un pie: "Próximos eventos vía
          eventos.wiki, con OTE" se lee de corrido y ocupa lo que ocupaba el encabezado solo.
          Como pie eran cuatro enlaces de vocabulario interno —feed, OTE, lector— debajo de
          una sección que a veces no dice nada.

          Qué es OTE lo cuenta el tooltip sobre un enlace (no un `abbr`, que no recibe foco),
          así que el acrónimo explica y lleva a la especificación sin gastar una línea. El
          enlace al feed desaparece: ya está en el desplegable de canales de la ficha.
        */}
        <h3 className="community-modal-section-title">
          <i className="fas fa-calendar-days" aria-hidden="true"></i> {title}
          {attribution.label && (
            <span className="community-modal-ote-source">
              {" "}
              <a href={attribution.url ?? feedUrl} target="_blank" rel="noopener noreferrer">
                {t("communityModal.oteEvents.viaSource", { source: attribution.label })}
              </a>
              {", "}
              <a href={OTE_ABOUT_URL} target="_blank" rel="noopener noreferrer"
                className="community-modal-ote-spec" title={t("communityModal.oteEvents.oteTooltip")}>
                {t("communityModal.oteEvents.poweredByOte")}
              </a>
            </span>
          )}
        </h3>
        {events.length > 1 && <div className="community-modal-ote-controls">
          <button type="button" onClick={() => move(-1)} disabled={index === 0}
            aria-label={t("communityModal.oteEvents.previous")}>&lt;</button>
          <span className="community-modal-ote-position">{index + 1} / {events.length}</span>
          <button type="button" onClick={() => move(1)} disabled={index === events.length - 1}
            aria-label={t("communityModal.oteEvents.next")}>&gt;</button>
        </div>}
      </div>

      {status === "loading" && <p className="community-modal-ote-note">{t("communityModal.oteEvents.loading")}</p>}
      {status === "error" && <p className="community-modal-ote-note">{t("communityModal.oteEvents.error")}</p>}
      {status === "ready" && !event && <p className="community-modal-ote-note">{t("communityModal.oteEvents.empty")}</p>}

      {event && <div className="community-modal-ote-carousel" role="region"
        aria-roledescription={t("communityModal.oteEvents.carousel")} aria-label={title}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            move(e.key === 'ArrowLeft' ? -1 : 1);
          }
        }}>
        <div className="community-modal-ote-item" role="group" aria-live="polite" aria-atomic="true"
          aria-label={t("communityModal.oteEvents.position", { current: index + 1, total: events.length })}>
          {/*
            Todo el evento en **una línea que fluye**: nombre, cuándo, dónde y la
            convocatoria si sigue abierta. Apilado en tres bloques ocupaba el triple para
            decir lo mismo, y el nombre —que es lo que identifica el evento— quedaba en
            medio, debajo de la fecha.

            No es una línea rígida: envuelve por sus propias juntas, así que en móvil cae
            donde toca en vez de recortarse.
          */}
          <p className="community-modal-ote-line">
            {/* `lang` sólo cuando el texto no está en el idioma de la página: un nombre en
                castellano dentro de /en/ sin marcar lo destroza un lector de pantalla. */}
            {event.url
              ? <a className="community-modal-ote-name" href={event.url} target="_blank" rel="noopener noreferrer"
                  lang={textLang(eventName, locale)}>{eventName.value ?? event.name}</a>
              : <span className="community-modal-ote-name" lang={textLang(eventName, locale)}>{eventName.value ?? event.name}</span>}
            <time className="community-modal-ote-date" dateTime={event.startDate}>
              {formatEventDate(event.startsAt, i18n.resolvedLanguage)}
            </time>
            {dateNoteKey && <span className="community-modal-ote-tentative"
              title={t(`communityModal.oteEvents.dateNote.${dateNoteKey}Hint`)}>
              {t(`communityModal.oteEvents.dateNote.${dateNoteKey}`)}
            </span>}
            {place && <span className="community-modal-ote-place">{place}</span>}
            {cfp && <span className="community-modal-ote-cfp">
              <a href={cfp.url} target="_blank" rel="noopener noreferrer">
                <i className="fas fa-bullhorn" aria-hidden="true"></i> {t("communityModal.oteEvents.cfp.link")}
              </a>
              {cfp.at && <span className="community-modal-ote-cfp-deadline">
                {t(`communityModal.oteEvents.cfp.${cfp.state}`, {
                  date: formatEventDate(cfp.at, i18n.resolvedLanguage),
                })}
              </span>}
              {cfp.covers.map(({ key, covered }) => (
                <span key={key} className={`community-modal-ote-cfp-covers ${covered ? "is-covered" : "is-not-covered"}`}>
                  {t(`communityModal.oteEvents.cfp.covers.${key}.${covered ? "yes" : "no"}`)}
                </span>
              ))}
            </span>}
          </p>
        </div>
      </div>}

      {/*
        Acciones, y sólo cuando hay un evento: en el estado vacío el pie anterior ponía
        cuatro enlaces debajo de "no hay eventos publicados", que es mucha letra para una
        no-respuesta.

        Añadir al calendario es lo que quiere quien acaba de leer una fecha, y es lo que OTE
        promete al mapear sobre iCalendar. Se genera en el navegador (`buildEventIcsHref`):
        un conversor externo haría lo mismo a cambio de saber qué evento le interesa a quien
        está mirando la ficha.
      */}
      {event && (
        <div className="community-modal-ote-actions">
          {/*
            Un botón, y dentro las dos preguntas que la gente trae: "esta quedada" y "todo
            lo que hagan". Sueltas no caben —serían cuatro enlaces en una línea— y mezcladas
            se confunden: suscribirse a la agenda entera por querer apuntar una fecha es un
            efecto que nadie espera.

            Se abre al clic, no al pasar el ratón: es el mismo control que los grupos de
            canales de la ficha, y en una pantalla táctil no hay ratón que pasar.
          */}
          {(googleUrl || icsHref || feedCalendar) && (
            <div className="community-modal-ote-add" ref={addRef}>
              <button
                type="button"
                className={`community-modal-url-group-btn${isAddOpen ? " is-open" : ""}`}
                aria-expanded={isAddOpen}
                onClick={() => setIsAddOpen((open) => !open)}
              >
                <i className="fas fa-calendar-plus" aria-hidden="true"></i>
                <span>{t("communityModal.oteEvents.addToCalendar")}</span>
                <i className="fas fa-chevron-down community-modal-url-group-chevron" aria-hidden="true"></i>
              </button>
              {isAddOpen && (
                <div className={`community-modal-url-dropdown community-modal-ote-add-dropdown${dropsUp ? " is-up" : ""}`}>
                  {(googleUrl || icsHref) && (
                    <p className="community-modal-ote-add-scope">{t("communityModal.oteEvents.scopeEvent")}</p>
                  )}
                  {googleUrl && (
                    <a href={googleUrl} target="_blank" rel="noopener noreferrer"
                      className="community-modal-url-dropdown-item" onClick={() => setIsAddOpen(false)}>
                      <i className="fas fa-calendar-day" aria-hidden="true"></i>
                      <span>{t("communityModal.oteEvents.addToGoogle")}</span>
                    </a>
                  )}
                  {icsHref && (
                    <a href={icsHref} download={buildEventIcsFilename(event, locale)}
                      className="community-modal-url-dropdown-item" onClick={() => setIsAddOpen(false)}>
                      <i className="fas fa-file-arrow-down" aria-hidden="true"></i>
                      <span>{t("communityModal.oteEvents.addToIcs")}</span>
                    </a>
                  )}
                  {feedCalendar && (
                    <>
                      <p className="community-modal-ote-add-scope">
                        {communityName
                          ? t("communityModal.oteEvents.scopeFeedNamed", { community: communityName })
                          : t("communityModal.oteEvents.scopeFeed")}
                      </p>
                      {/*
                        Aquí no vale el feed en crudo: es JSON y ningún calendario lo lee.
                        Van los enlaces que importan y mantienen sincronizada la agenda, así
                        que lo que la comunidad publique después aparece solo.
                      */}
                      <a href={feedCalendar.google} target="_blank" rel="noopener noreferrer"
                        className="community-modal-url-dropdown-item" onClick={() => setIsAddOpen(false)}>
                        <i className="fas fa-calendar-days" aria-hidden="true"></i>
                        <span>{t("communityModal.oteEvents.subscribeGoogle")}</span>
                      </a>
                      <a href={feedCalendar.webcal} className="community-modal-url-dropdown-item"
                        onClick={() => setIsAddOpen(false)}>
                        <i className="fas fa-calendar-check" aria-hidden="true"></i>
                        <span>{t("communityModal.oteEvents.subscribeWebcal")}</span>
                      </a>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
          {readerUrl && (
            <a href={readerUrl} target="_blank" rel="noopener noreferrer"
              className="community-modal-ote-explore">
              {t("communityModal.oteEvents.openReader")}
            </a>
          )}
        </div>
      )}
    </section>
  );
}

export default OteEvents;
