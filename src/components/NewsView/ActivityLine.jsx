import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { formatRelativeTime } from "../../lib/newsView.js";

/*
  "Actualizado hace 3 h · 2 comunidades nuevas y 5 eventos esta semana" (#605). La usan la
  vista de Novedades y, en pequeño, la cabecera: dos copias de la misma frase acaban diciendo
  cosas distintas.

  Los recuentos a cero no se enuncian: "0 comunidades nuevas" hace que la web parezca parada,
  que es justo lo que esta línea viene a desmentir.

  `links`: `{ newCommunities, events }` con el `href` de la sección que detalla cada recuento.
*/
export function ActivityLine({ activity, now, className = "", compact = false, links = null }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage === "en" ? "en" : "es";
  if (!activity?.updatedAt) return null;

  const updated = t("news.activity.updated", { when: formatRelativeTime(activity.updatedAt, { now, locale }) });
  if (compact) return <span className={className}>{updated}</span>;

  const parts = [];
  if (activity.newCommunities > 0) {
    parts.push({ key: "newCommunities", text: t("news.activity.newCommunities", { count: activity.newCommunities }) });
  }
  if (activity.eventsThisWeek > 0) {
    parts.push({ key: "events", text: t("news.activity.events", { count: activity.eventsThisWeek }) });
  }

  let week = null;
  if (parts.length > 0) {
    // Se compone con `formatToParts` para que cada recuento pueda ser un enlace sin
    // reconstruir a mano la conjunción ("y" / "and") de cada idioma.
    const pieces = new Intl.ListFormat(locale, { type: "conjunction" })
      .formatToParts(parts.map((part) => part.text));
    let index = 0;
    const list = pieces.map((piece, position) => {
      if (piece.type !== "element") return <Fragment key={position}>{piece.value}</Fragment>;
      const part = parts[index++];
      const href = links?.[part.key];
      return href ? <a key={position} href={href}>{piece.value}</a> : <Fragment key={position}>{piece.value}</Fragment>;
    });
    const [before, after] = t("news.activity.week", { items: "\u0000" }).split("\u0000");
    week = <>{before}{list}{after}</>;
  }

  return (
    <p className={className}>
      <i className="fas fa-wave-square" aria-hidden="true" /> {updated}
      {week && <> · {week}</>}
    </p>
  );
}
