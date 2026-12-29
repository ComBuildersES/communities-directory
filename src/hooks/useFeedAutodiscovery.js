import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { COMMUNITY_TYPE_OPTIONS } from "../lib/communitySubmission.js";
import { resolveFeedLinks, syncFeedLinks } from "../lib/feedAutodiscovery.js";
import { provinceLabel, regionLabel } from "../lib/spainRegions.js";

/** Mantiene en `head` los feeds de lo que se está mirando (ver `src/lib/feedAutodiscovery.js`). */
export function useFeedAutodiscovery({ filters, community }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || "es";
  const communityKey = community ? `${community.id}|${community.name}|${JSON.stringify(community.locations ?? [])}` : "";
  const typesKey = (filters?.communityType ?? []).join(",");

  useEffect(() => {
    const links = resolveFeedLinks({
      locale,
      filters: { communityType: typesKey ? typesKey.split(",") : [] },
      community,
      communityTypes: COMMUNITY_TYPE_OPTIONS,
      labels: {
        all: t("feeds.title.all"),
        agenda: t("feeds.title.agenda"),
        cfp: t("feeds.title.cfp"),
        community: (name) => t("feeds.title.community", { name }),
        province: (id) => t("feeds.title.region", { region: provinceLabel(id, locale) }),
        agendaRegion: (id) => t("feeds.title.agendaRegion", { region: regionLabel(id, locale) }),
        type: (type) => t("feeds.title.type", { type: t(`communityType.${type}`) }),
      },
    });
    syncFeedLinks(document, links, locale);
    // `community` entra por su clave: el objeto cambia de identidad en cada recarga de datos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale, typesKey, communityKey, t]);
}
