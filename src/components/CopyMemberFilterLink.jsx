import { useState } from "react";
import { useTranslation } from "react-i18next";
import { buildDirectoryFilterPath } from "../lib/communitySubmission.js";

export function CopyMemberFilterLink({ value, filters, className }) {
  const { t } = useTranslation();
  return (
    <CopyFilterLink filters={{ ...filters, cbMembers: [value] }} className={className}
      label={t("tagSearch.copyMemberLink")} />
  );
}

/**
 * Copia el enlace a unos filtros. Existe porque en móvil la barra de direcciones está
 * escondida, y pasarle a alguien un listado (lo de una persona, una lista de favoritas) es
 * justo para lo que sirve el filtro. Sin permiso de portapapeles abre el enlace en otra
 * pestaña en vez de fallar en silencio.
 */
export function CopyFilterLink({ filters, className, label, children }) {
  const [copied, setCopied] = useState(false);

  async function copyMember() {
    const path = buildDirectoryFilterPath({ filters });
    const url = new URL(path, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }

  return (
    <button type="button" className={className} onClick={copyMember}
      aria-label={children ? undefined : label} title={label}>
      <i className={copied ? "fas fa-check" : "fas fa-link"} aria-hidden="true" />
      {children}
    </button>
  );
}
