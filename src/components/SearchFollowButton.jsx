import { useTranslation } from "react-i18next";
import { COMMUNITY_TYPE_OPTIONS } from "../lib/communitySubmission.js";
import { resolveSearchFeeds } from "../lib/searchFeeds.js";
import { provinceLabel, regionLabel } from "../lib/spainRegions.js";
import { FollowPanel } from "./FollowPanel.jsx";

/*
  "Seguir esta búsqueda" en la barra de resultados (#350). Sólo aparece si lo que se mira tiene
  un feed equivalente (un tipo, o una zona en el mapa): ver `src/lib/searchFeeds.js`. Cada
  opción nombra **lo que sigue** ("Novedades en Málaga"), no "esta búsqueda", porque el feed
  casi nunca es exactamente la búsqueda; y si es más amplio, el panel lo dice.
*/
export function SearchFollowButton({ filters, mapProvinceIds }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || "es";
  const { options, isBroader } = resolveSearchFeeds({
    locale, filters, communityTypes: COMMUNITY_TYPE_OPTIONS, zoneProvinceIds: mapProvinceIds,
  });
  if (options.length === 0) return null;

  const zoneName = ({ province, region }) => (province ? provinceLabel(province, locale) : regionLabel(region, locale));
  const items = options.map((option) => {
    switch (option.kind) {
      case "zone":
        return { key: option.url, url: option.url, label: t("follow.search.zone", { zone: zoneName(option.scope) }), hint: t("follow.search.zoneHint") };
      case "agenda":
        return { key: option.url, url: option.url, label: t("follow.search.agenda", { zone: zoneName(option.scope) }), hint: t("follow.search.agendaHint") };
      default:
        return { key: option.url, url: option.url, label: t("follow.search.type", { type: t(`communityType.${option.scope.type}`) }), hint: t("follow.search.typeHint") };
    }
  });

  return (
    <FollowPanel options={items}
      className="results-follow"
      buttonClassName="button is-small is-light results-follow-button"
      title={t("follow.search.title")}
      buttonLabel={t("follow.search.buttonTitle")}
      buttonTitle={t("follow.search.buttonTitle")}
      buttonText={t("follow.search.button")}>
      {isBroader && <p className="follow-panel-note">{t("follow.search.broader")}</p>}
    </FollowPanel>
  );
}
