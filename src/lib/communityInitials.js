/**
 * Iniciales con las que se rellena el hueco cuando una comunidad no tiene logo. Una o dos,
 * saltándose los artículos y conectores, que no identifican nada.
 *
 * Vive aquí (y no en `CommunityCard.jsx`) porque la usan la tarjeta y `CommunityLogo`.
 */
const PALABRAS_VACIAS = new Set(["de", "del", "la", "las", "el", "los", "y", "the", "of", "for", "-"]);

export function communityInitials(name = "") {
  const palabras = String(name)
    .split(/[\s/_-]+/)
    .map((palabra) => palabra.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter((palabra) => palabra && !PALABRAS_VACIAS.has(palabra.toLowerCase()));

  if (palabras.length === 0) return "?";
  return palabras
    .slice(0, 2)
    .map((palabra) => palabra[0].toUpperCase())
    .join("");
}
