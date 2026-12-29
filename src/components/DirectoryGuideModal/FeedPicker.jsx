import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { SPAIN_REGIONS, feedUrl, provinceLabel, regionLabel } from "../../lib/spainRegions.js";
import { COMMUNITY_TYPE_OPTIONS } from "../../lib/communitySubmission.js";

const ALL = "all";

/** `"region:andalucia"` → `{ region: "andalucia" }`; lo que no encaja es todo el directorio. */
function scopeFromValue(value) {
  const [kind, id] = String(value).split(":");
  return ["region", "province", "type"].includes(kind) && id ? { [kind]: id } : {};
}

/**
 * Feeds de novedades (#350): elegir zona y copiar la URL. Un feed no se "abre": en el
 * navegador se ve como XML en crudo, así que lo que se ofrece es la URL para el lector.
 */
export function FeedPicker() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage === "en" ? "en" : "es";
  const zoneId = useId();
  const [region, setRegion] = useState(ALL);
  const [copied, setCopied] = useState(false);
  const urlRef = useRef(null);
  const url = feedUrl(locale, scopeFromValue(region));

  /*
    Una comunidad autónoma con varias provincias ofrece el feed de toda ella y uno por
    provincia; con una sola (Madrid, Asturias…) los dos serían el mismo, y se ofrece uno.
  */
  const regions = useMemo(
    () =>
      SPAIN_REGIONS.map((entry) => ({
        id: entry.id,
        label: regionLabel(entry.id, locale),
        provinces: entry.provinces.length > 1
          ? entry.provinces.map((id) => ({ id, label: provinceLabel(id, locale) })).sort((a, b) => a.label.localeCompare(b.label, locale))
          : [],
      })).sort((a, b) => a.label.localeCompare(b.label, locale)),
    [locale]
  );

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      urlRef.current?.focus();
      urlRef.current?.select();
    }
  };

  return (
    <div className="guide-data-source">
      <label htmlFor={zoneId}>{t("directoryGuide.find.followWhat")}</label>
      <select id={zoneId} value={region} onChange={(event) => { setRegion(event.target.value); setCopied(false); }}>
        <option value={ALL}>{t("directoryGuide.find.followAll")}</option>
        {regions.map((entry) =>
          entry.provinces.length === 0 ? (
            <optgroup key={entry.id} label={entry.label}>
              <option value={`region:${entry.id}`}>{entry.label}</option>
            </optgroup>
          ) : (
            <optgroup key={entry.id} label={entry.label}>
              <option value={`region:${entry.id}`}>{t("directoryGuide.find.followWholeRegion", { region: entry.label })}</option>
              {entry.provinces.map((province) => <option key={province.id} value={`province:${province.id}`}>{province.label}</option>)}
            </optgroup>
          )
        )}
        <optgroup label={t("directoryGuide.find.followByType")}>
          {COMMUNITY_TYPE_OPTIONS.map((type) => <option key={type} value={`type:${type}`}>{t(`communityType.${type}`)}</option>)}
        </optgroup>
      </select>
      <div className="guide-data-url">
        <input ref={urlRef} aria-label={t("directoryGuide.find.followUrl")} readOnly value={url} onFocus={(event) => event.currentTarget.select()} />
        <button type="button" className="opendata-copy-btn" onClick={copy}>
          <i className={`fas ${copied ? "fa-check" : "fa-copy"}`} aria-hidden="true"></i>
          <span aria-live="polite">{copied ? t("openData.copied") : t("directoryGuide.find.copyUrl")}</span>
        </button>
      </div>
    </div>
  );
}
