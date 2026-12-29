import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { SPAIN_REGIONS, regionFeedUrl, regionLabel } from "../../lib/spainRegions.js";

const ALL = "all";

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
  const url = regionFeedUrl(locale, region === ALL ? null : region);

  const regions = useMemo(
    () =>
      SPAIN_REGIONS.map((entry) => ({ id: entry.id, label: regionLabel(entry.id, locale) })).sort((a, b) =>
        a.label.localeCompare(b.label, locale)
      ),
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
      <label htmlFor={zoneId}>{t("directoryGuide.find.followZone")}</label>
      <select id={zoneId} value={region} onChange={(event) => { setRegion(event.target.value); setCopied(false); }}>
        <option value={ALL}>{t("directoryGuide.find.followAll")}</option>
        {regions.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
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
