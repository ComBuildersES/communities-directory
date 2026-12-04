import { useState } from "react";
import { useTranslation } from "react-i18next";
import { buildDirectoryFilterPath } from "../lib/communitySubmission.js";

export function CopyMemberFilterLink({ value, filters, className }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const label = t("tagSearch.copyMemberLink");

  async function copyMember() {
    const path = buildDirectoryFilterPath({ filters: { ...filters, cbMembers: [value] } });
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
    <button type="button" className={className} onClick={copyMember} aria-label={label} title={label}>
      <i className={copied ? "fas fa-check" : "fas fa-link"} aria-hidden="true" />
    </button>
  );
}
