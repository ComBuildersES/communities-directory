import { useTranslation } from "react-i18next";
import { resolveFollowOptions } from "../../lib/feedSubscriptions.js";
import { FollowPanel } from "../FollowPanel.jsx";

/*
  "Seguir" en la cabecera de la ficha, junto a la estrella (#350). El panel es `FollowPanel`.

  - "Cambios en el directorio" y "sus eventos" son dos preguntas distintas, y el panel las
    explica justo cuando importa: por eso un botón con panel y no un icono por feed.
  - **El calendario no se repite aquí**: vive en la sección de eventos (con "este evento" y
    "toda la agenda"); el panel lleva un atajo a ella. Dos sitios con los mismos destinos se
    desincronizan en el primer cambio.
*/
export function FollowCommunityButton({ community, name, onJumpToEvents }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || "es";
  const options = resolveFollowOptions(community, { locale }).map((option) => ({
    key: option.url,
    url: option.url,
    label: t(`follow.${option.kind}`),
    hint: `${option.host ? `${option.host} · ` : ""}${t(`follow.${option.kind}Hint`)}`,
  }));
  const hasAgenda = resolveFollowOptions(community, { locale }).some((option) => option.kind === "agenda");

  return (
    <FollowPanel options={options}
      className="community-modal-follow"
      buttonClassName="community-modal-favorite"
      panelClassName="community-modal-follow-panel"
      title={t("follow.title", { name })}
      buttonLabel={t("follow.button", { name })}
      buttonTitle={t("follow.buttonTitle")}>
      {({ close }) => (
        <>
          {hasAgenda && onJumpToEvents && (
            <button type="button" className="follow-panel-link"
              onClick={() => { close(); onJumpToEvents(); }}>
              <i className="fas fa-calendar-days" aria-hidden="true" />
              <span>{t("follow.calendar")}</span>
            </button>
          )}
          <p className="follow-panel-note">{t("follow.many")}</p>
        </>
      )}
    </FollowPanel>
  );
}
