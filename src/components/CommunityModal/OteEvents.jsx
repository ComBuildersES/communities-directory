import { useEffect, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { useDropUp } from "../../lib/dropdownPlacement.js";
import {
  buildEventIcsFilename,
  buildEventIcsHref,
  buildFeedCalendarUrls,
  buildGoogleCalendarUrl,
} from "../../lib/eventCalendar.js";
import { resolveOteText } from "../../lib/oteText.js";
import { ModalSection } from "./ModalSection.jsx";
import {
  buildOteReaderUrl,
  fetchOteFeed,
  formatEventDate,
  getEventLocationLabel,
  getFeedAttribution,
  resolveCfpState,
  resolveEventDateNoteKey,
  selectActiveFeedIndex,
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

/**
 * Feeds de la comunidad; si no admiten CORS, quedan disponibles sus enlaces.
 *
 * `feedUrls` es una lista porque una ficha puede declarar más de un feed OTE, y el que se
 * enseña lo decide **el contenido** (`selectActiveFeedIndex`): el de DevBcn en eventos.wiki se
 * regenera a diario y viene vacío, mientras el de su edición de 2027 anuncia el evento y su
 * CFP. Se piden todos a la vez —son peticiones independientes y en paralelo cuestan lo que la
 * más lenta— y quien quiera ver otro lo cambia desde el "vía …".
 */
export function OteEvents({ feedUrls = [], communityName, summaryRef, agendaLinks, agendaLabelKey }) {
  const { t, i18n } = useTranslation();
  const [results, setResults] = useState([]);
  // `null` = lo decide el contenido. Al elegir a mano, manda la elección: quien abre el
  // desplegable de procedencia ha ido a ver justamente el otro feed.
  const [pickedFeed, setPickedFeed] = useState(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isFollowOpen, setIsFollowOpen] = useState(false);
  const addRef = useRef(null);
  const followRef = useRef(null);
  // Vuelca hacia arriba si no cabe debajo: ver `dropdownPlacement.js`.
  const dropsUp = useDropUp(isAddOpen, addRef, ".community-modal-ote-add-dropdown");
  const followDropsUp = useDropUp(isFollowOpen, followRef, ".community-modal-ote-add-dropdown");

  // Una cadena y no el array: el padre lo recalcula en cada render y un array nuevo con las
  // mismas URLs volvería a pedir los feeds en bucle.
  const feedsKey = feedUrls.join("\u0001");

  useEffect(() => {
    const urls = feedsKey ? feedsKey.split("\u0001") : [];
    if (urls.length === 0) return undefined;

    const controller = new AbortController();
    setResults(urls.map((url) => ({ url, status: "loading", feed: null })));
    setPickedFeed(null);
    setActiveIndex(0);

    // `allSettled` y no `all`: un feed caído no puede llevarse por delante a los demás, que
    // es justo el caso que esto viene a cubrir.
    Promise.allSettled(urls.map((url) => fetchOteFeed(url, { signal: controller.signal })))
      .then((settled) => {
        if (controller.signal.aborted) return;
        setResults(urls.map((url, position) => (
          settled[position].status === "fulfilled"
            ? { url, status: "ready", feed: settled[position].value }
            : { url, status: "error", feed: null }
        )));
      });

    return () => controller.abort();
  }, [feedsKey]);

  useEffect(() => {
    if (!isAddOpen) return undefined;
    const onPointer = (event) => {
      if (!event.target.closest(".community-modal-ote-add")) {
        setIsAddOpen(false);
        setIsFollowOpen(false);
      }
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

  if (feedUrls.length === 0) return null;

  /*
    Qué feed se enseña: el que haya elegido la persona y, si no, el que tenga contenido
    (`selectActiveFeedIndex`). El estado de la sección es el de **ese** feed: con dos feeds y
    uno caído, decir "no se pudo cargar" sería mentir sobre el que sí está en pantalla.
  */
  const autoIndex = selectActiveFeedIndex(results);
  const pickedIndex = pickedFeed != null ? results.findIndex(({ url }) => url === pickedFeed) : -1;
  const feedIndex = pickedIndex >= 0 ? pickedIndex : (autoIndex ?? 0);
  const active = results[feedIndex] ?? { url: feedUrls[0], status: "loading", feed: null };
  const feedUrl = active.url;
  const feed = active.feed;
  const status = results.length === 0
    ? "loading"
    : results.every(({ status: each }) => each === "loading")
      ? "loading"
      : autoIndex == null && pickedIndex < 0
        ? "error"
        : active.status;

  /*
    Los feeds de la ficha, para poder cambiar de uno a otro. Sólo los que cargaron: ofrecer
    uno que no responde es ofrecer una sección vacía.

    Se listan **todos**, incluido el que se está enseñando: un selector que sólo enumera "los
    otros" obliga a deducir cuál está activo, y aquí lo que hay que ver de un vistazo es que
    esta comunidad publica dos agendas y cuál se está leyendo.
  */
  const loadedFeeds = results
    .filter((result) => result.status === "ready")
    .map((result, position, list) => ({
      url: result.url,
      label: getFeedAttribution(result.feed, result.url).label ?? result.url,
      count: selectCarouselEvents(result.feed?.events).events.length,
      isActive: result.url === active.url,
      position,
      total: list.length,
    }));
  const hasSeveralFeeds = loadedFeeds.length > 1;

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

  /*
    La procedencia va **pegada al evento**, que es lo que atribuye.

    Al pie de la sección se leía como vocabulario interno cerrando un bloque de contenido; en la
    línea del título competía con él y, en pantalla estrecha, bajaba igualmente a su propia línea
    empujando el chevron a una tercera. Debajo del evento no hace ninguna de las dos cosas.
  */
  /*
    Con **varios feeds** la procedencia deja de ser sólo una atribución: es la respuesta a
    "¿de dónde sale esto, y qué hay en el otro sitio?". Así que ahí se dice en voz alta que
    hay más de uno y se puede cambiar — con su chevron, porque un texto que despliega sin
    nada que lo indique no lo pulsa nadie. Con uno solo se queda como estaba: un enlace.
  */
  /*
    El selector de feed, **en el flujo y a la vista**, no en un desplegable.

    Primero fue un desplegable colgando del "vía …", y tenía los dos fallos a la vez: en el
    cuerpo del modal —que recorta lo que se sale— el panel salía cortado, y hasta abrirlo nada
    decía que hubiera otra agenda. Lo que tiene que verse sin pulsar es justo eso: que hay dos
    fuentes con sus eventos y cuál se está leyendo. Aquí ya no hay nada que recortar.

    El texto habla de **fuentes**, no de lo que la comunidad publica: un feed puede mantenerlo
    un directorio por iniciativa propia (eventos.wiki recopila), así que decir "esta comunidad
    publica dos agendas" le atribuye algo que a lo mejor no ha hecho.
  */
  const feedPicker = hasSeveralFeeds ? (
    <div className="community-modal-ote-feeds">
      <span className="community-modal-ote-feeds-label">
        {t("communityModal.oteEvents.feedPickerLabel", { count: loadedFeeds.length })}
      </span>
      <div className="community-modal-ote-feeds-list" role="group"
        aria-label={t("communityModal.oteEvents.feedPickerLabel", { count: loadedFeeds.length })}>
        {loadedFeeds.map(({ url, label, count, isActive }) => (
          <button key={url} type="button" aria-pressed={isActive}
            className={`community-modal-ote-feed${isActive ? " is-active" : ""}`}
            onClick={() => { setPickedFeed(url); setActiveIndex(0); }}>
            <i className={isActive ? "fas fa-circle-check" : "fas fa-calendar-days"} aria-hidden="true"></i>
            <span className="community-modal-ote-feed-name">{label}</span>
            {/* Cuántos eventos trae: es lo que dice si merece la pena cambiar, y es el dato
                que faltaba cuando el feed que se enseñaba estaba vacío. */}
            <span className="community-modal-ote-feed-count">
              {t("communityModal.oteEvents.sourceEventCount", { count })}
            </span>
          </button>
        ))}
      </div>
    </div>
  ) : null;

  const sourceMeta = event && attribution.label ? (
    <>
      <a href={attribution.url ?? feedUrl} target="_blank" rel="noopener noreferrer">
        {t("communityModal.oteEvents.viaSource", { source: attribution.label })}
      </a>
      {", "}
      <a href={OTE_ABOUT_URL} target="_blank" rel="noopener noreferrer"
        className="community-modal-ote-spec" title={t("communityModal.oteEvents.oteTooltip")}>
        {t("communityModal.oteEvents.poweredByOte")}
      </a>
    </>
  ) : null;

  /*
    En la cabecera, **la fecha del próximo**, no cuántos hay: con la sección plegada lo que
    decide si abrirla es "¿hay algo pronto?", y un "16" no responde a eso. Sólo cuando lo que
    se lista está por venir — la fecha del último celebrado invitaría a abrir una agenda vacía.
  */
  const nextDate = upcoming && events[0]?.startsAt
    ? formatEventDate(events[0].startsAt, i18n.resolvedLanguage)
    : null;

  return (
    <ModalSection className="community-modal-ote" title={title} meta={nextDate}
      icon="fas fa-calendar-days" headRef={summaryRef}>
        {status === "loading" && <p className="community-modal-ote-note">{t("communityModal.oteEvents.loading")}</p>}
        {/*
          El selector va también aquí: al cambiar al feed vacío desaparecía con el evento, y
          entonces no había forma de volver al que sí traía algo.
        */}
        {status === "error" && (
          <p className="community-modal-ote-note">{t("communityModal.oteEvents.error")}</p>
        )}
        {status === "ready" && !event && (
          <p className="community-modal-ote-note">
            {attribution.label ? (
              <Trans i18nKey="communityModal.oteEvents.emptyFromSource"
                values={{ source: attribution.label }}
                components={{
                  feed: <a href={feedUrl} target="_blank" rel="noopener noreferrer" />,
                  provider: <a href={attribution.url ?? feedUrl} target="_blank" rel="noopener noreferrer" />,
                }}
              />
            ) : t("communityModal.oteEvents.empty")}
          </p>
        )}

        {/*
          Los controles van a la altura del evento, no sobre el título: el control tiene que
          estar donde está lo que controla. En móvil no caben a los flancos, así que bajan
          debajo con el contador en medio (lo reparte `grid-template-areas`).
        */}
        {event && <div className="community-modal-ote-nav" role="region"
          aria-roledescription={t("communityModal.oteEvents.carousel")} aria-label={title}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault();
              move(e.key === 'ArrowLeft' ? -1 : 1);
            }
          }}>
          {events.length > 1 && (
            <button type="button" className="community-modal-ote-prev" onClick={() => move(-1)} disabled={index === 0}
              aria-label={t("communityModal.oteEvents.previous")}>&lt;</button>
          )}
          {/*
            La tarjeta y la región `aria-live` eran el mismo elemento, y por eso el botón del
            evento no podía vivir dentro: un control dentro de una región que se reanuncia
            entera en cada cambio de evento se repite al pasar de uno a otro, y el contenido se
            actualizaría bajo un desplegable abierto. Separadas, el botón queda visualmente
            dentro de la tarjeta y fuera de lo que se reanuncia.
          */}
          <div className="community-modal-ote-card">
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
              {/*
                La procedencia cierra la propia línea del evento, por sus juntas como el resto:
                es lo que atribuye y no gasta una línea propia. Queda dentro del `aria-live` del
                carrusel, así que se vuelve a anunciar al cambiar de evento — se asume: el
                lector repite una coletilla corta, que es menos malo que una atribución que el
                teclado y el lector no encuentran cerca de lo que atribuye.
              */}
              {sourceMeta && <span className="community-modal-ote-source">{sourceMeta}</span>}
            </p>
          </div>
          {(googleUrl || icsHref) && (
            <div className="community-modal-ote-add community-modal-ote-add--card" ref={addRef}>
              {/*
                Sólo el icono: la tarjeta no gana altura y el texto del evento sigue mandando.
                Calendario+ es de los pocos iconos que se leen sin etiqueta, y aun así lleva
                `aria-label` y `title` — quien navega con teclado o lector no ve el dibujo.
              */}
              <button
                type="button"
                className={`community-modal-ote-add-icon${isAddOpen ? " is-open" : ""}`}
                aria-expanded={isAddOpen}
                aria-label={t("communityModal.oteEvents.addEvent")}
                title={t("communityModal.oteEvents.addEvent")}
                onClick={() => { setIsFollowOpen(false); setIsAddOpen((open) => !open); }}
              >
                <i className="fas fa-calendar-plus" aria-hidden="true"></i>
              </button>
              {isAddOpen && (
                <div className={`community-modal-url-dropdown community-modal-ote-add-dropdown${dropsUp ? " is-up" : ""}`}>
                  <p className="community-modal-ote-add-scope">{t("communityModal.oteEvents.addEvent")}</p>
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
                </div>
              )}
            </div>
          )}
          </div>
          {events.length > 1 && (
            <>
              <button type="button" className="community-modal-ote-next" onClick={() => move(1)}
                disabled={index === events.length - 1}
                aria-label={t("communityModal.oteEvents.next")}>&gt;</button>
              <span className="community-modal-ote-position">{index + 1} / {events.length}</span>
            </>
          )}
        </div>}

        {/*
          Entre el evento y la agenda: después de lo que se está leyendo, y antes de dónde
          seguirla. Se pinta en los tres estados —con evento, vacío y error— porque es justo
          cuando el feed que manda no trae nada cuando hay que poder saltar al otro.
        */}
        {feedPicker}

        {/*
          Repartido por ámbito. Lo que es del evento vive **en su tarjeta**: la procedencia
          cerrando su línea y el botón de apuntarlo en la esquina. Aquí abajo sólo queda lo de
          la agenda entera: dónde la publica la comunidad y cómo seguirla.

          El botón único mezclaba las dos cosas ("Este evento" / "Toda su agenda" dentro del
          mismo desplegable), y suscribirse a dieciséis eventos por querer apuntar una fecha es
          justo el efecto que nadie espera.
        */}
        {(agendaLinks || feedCalendar || readerUrl) && (
          <div className="community-modal-ote-actions community-modal-ote-actions--feed">
            {agendaLinks && (
              <span className="community-modal-events-channels-label">
                {t(agendaLabelKey ?? "communityModal.eventsChannels")}
              </span>
            )}
            {/*
              Los canales y el botón comparten rejilla, así que las columnas cuadran. Lo que
              los separa es el relleno, no el chevron: los chips **navegan fuera** y el botón
              **despliega**, y distinguir eso con un chevron de 8px es la afordancia mixta que
              se quitó de "Enlaces y contacto".
            */}
            <div className="community-modal-url-groups">
            {agendaLinks}
            {(feedCalendar || readerUrl) && (
              <div className="community-modal-ote-add" ref={followRef}>
                <button
                  type="button"
                  className={`community-modal-url-group-btn community-modal-ote-subscribe${isFollowOpen ? " is-open" : ""}`}
                  aria-expanded={isFollowOpen}
                  onClick={() => { setIsAddOpen(false); setIsFollowOpen((open) => !open); }}
                >
                  <i className="fas fa-bell" aria-hidden="true"></i>
                  <span>{t("communityModal.oteEvents.followAgenda")}</span>
                  <i className="fas fa-chevron-down community-modal-url-group-chevron" aria-hidden="true"></i>
                </button>
                {isFollowOpen && (
                  <div className={`community-modal-url-dropdown community-modal-ote-add-dropdown${followDropsUp ? " is-up" : ""}`}>
                    <p className="community-modal-ote-add-scope">
                      {communityName
                        ? t("communityModal.oteEvents.scopeFeedNamed", { community: communityName })
                        : t("communityModal.oteEvents.scopeFeed")}
                    </p>
                    {/*
                      Aquí no vale el feed en crudo: es JSON y ningún calendario ni lector lo
                      lee. Van los enlaces que importan y **mantienen sincronizada** la agenda,
                      así que lo que la comunidad publique después aparece solo.
                    */}
                    {feedCalendar && (
                      <>
                        <a href={feedCalendar.google} target="_blank" rel="noopener noreferrer"
                          className="community-modal-url-dropdown-item" onClick={() => setIsFollowOpen(false)}>
                          <i className="fas fa-calendar-days" aria-hidden="true"></i>
                          <span>{t("communityModal.oteEvents.subscribeGoogle")}</span>
                        </a>
                        <a href={feedCalendar.webcal} className="community-modal-url-dropdown-item"
                          onClick={() => setIsFollowOpen(false)}>
                          <i className="fas fa-calendar-check" aria-hidden="true"></i>
                          <span>{t("communityModal.oteEvents.subscribeWebcal")}</span>
                        </a>
                        <a href={feedCalendar.rss} target="_blank" rel="noopener noreferrer"
                          className="community-modal-url-dropdown-item" onClick={() => setIsFollowOpen(false)}>
                          <i className="fas fa-rss" aria-hidden="true"></i>
                          <span>{t("communityModal.oteEvents.subscribeRss")}</span>
                        </a>
                      </>
                    )}
                    {readerUrl && (
                      <a href={readerUrl} target="_blank" rel="noopener noreferrer"
                        className="community-modal-url-dropdown-item" onClick={() => setIsFollowOpen(false)}>
                        <i className="fas fa-binoculars" aria-hidden="true"></i>
                        <span>{t("communityModal.oteEvents.openReader")}</span>
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}
            </div>
          </div>
        )}
    </ModalSection>
  );
}

export default OteEvents;
