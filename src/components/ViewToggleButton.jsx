import { useTranslation } from "react-i18next";

export function ViewToggleButton ({ view, toggleView }) {
    const { t } = useTranslation();
    // Desde el mapa y desde las estadísticas, el botón lleva a la lista; desde la lista, al mapa.
    const toList = view === "map" || view === "stats";
    return (
        <button className="button is-light is-small" onClick={toggleView}>
            <span className="icon">
                <i className={`fa-solid ${toList ? "fa-list" : "fa-map"}`}></i>
            </span>
            <span>{toList ? t("viewToggle.list") : t("viewToggle.map")}</span>
        </button>
    );
}
