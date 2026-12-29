import { useTranslation } from "react-i18next";
import { useAllCommunities } from "../stores/community.store.js";
import { buildCommunitiesOpml } from "../lib/feedSubscriptions.js";
import { slugifyCommunityName } from "../lib/communitySubmission.js";

/**
 * Descarga la lista que se está viendo (`?ids=`: favoritas o una lista compartida) como OPML,
 * para seguir esas comunidades desde un lector de feeds (#350, #602). Se genera aquí: nada
 * sale del navegador.
 */
export function ExportOpmlButton({ ids = [], className, children }) {
  const { t, i18n } = useTranslation();
  const allCommunities = useAllCommunities();
  const locale = i18n.resolvedLanguage === "en" ? "en" : "es";
  const label = t("favorites.exportOpml");

  const download = () => {
    const wanted = new Set(ids.map(String));
    const selected = allCommunities.filter((community) => wanted.has(String(community.id)));
    const opml = buildCommunitiesOpml(selected, {
      locale,
      title: t("favorites.opmlTitle"),
      labels: { agenda: (name) => t("favorites.opmlAgenda", { name }) },
      slugify: slugifyCommunityName,
    });
    const url = URL.createObjectURL(new Blob([opml], { type: "text/x-opml" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = t("favorites.opmlFileName");
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <button type="button" className={className} onClick={download}
      aria-label={children ? undefined : label} title={t("favorites.exportOpmlTitle")}>
      <i className="fas fa-rss" aria-hidden="true" />
      {children}
    </button>
  );
}
