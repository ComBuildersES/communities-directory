/**
 * El texto de un documento OTE en el idioma de quien lo está leyendo.
 *
 * OTE separa los dos ejes igual que este directorio con `shortDescriptionI18n`: el documento
 * declara en qué idioma está escrito su texto libre (`textLanguage`) y, si la comunidad las
 * publica, trae traducciones de ese mismo texto en `translations[tag]`. El locale de la URL
 * dice en qué idioma lee la persona, que no tiene por qué ser ninguno de los dos.
 *
 * Lo que se resuelve aquí es **campo a campo** y no por documento: la spec permite traducir
 * la descripción y dejar el nombre tal cual (una marca propia no se traduce), así que un
 * idioma por evento mentiría en la mitad de los casos. Y el idioma viaja con el valor porque
 * quien lo consume tiene que marcarlo: un `SUMMARY` en castellano dentro de un calendario en
 * inglés sin `LANGUAGE` lo lee mal un lector de pantalla, igual que pasaba en la ficha.
 *
 * `translations` sin `textLanguage` es un feed que no cumple la spec; aquí se acepta la
 * traducción de todas formas: lo que se pierde es saber el idioma del canónico, no el del
 * texto traducido, que es el que se va a enseñar.
 */

function normalizeTag(tag) {
  return typeof tag === "string" ? tag.trim().toLowerCase() : "";
}

/** El idioma a secas de un tag BCP 47: `es-ES` y `es-419` son los dos `es`. */
function baseTag(tag) {
  return normalizeTag(tag).split("-")[0];
}

/**
 * La clave de `translations` que sirve para un locale, o `null`.
 *
 * Primero una coincidencia exacta (`en-US` para `en-US`) y después por idioma (`en` para
 * `en-US`, y `en-GB` para `en`): un feed que traduce a `en-GB` sirve a quien lee en inglés,
 * y rechazarlo por la región dejaría la traducción sin usar.
 */
export function resolveTranslationTag(translations, locale) {
  if (!translations || typeof translations !== "object") return null;
  const wanted = normalizeTag(locale);
  if (!wanted) return null;

  const keys = Object.keys(translations).filter((key) => translations[key] && typeof translations[key] === "object");
  return keys.find((key) => normalizeTag(key) === wanted)
    ?? keys.find((key) => baseTag(key) === baseTag(wanted))
    ?? null;
}

function trimmed(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * Un campo de texto libre de un documento OTE (evento, feed, oferta…) resuelto al locale.
 *
 * Devuelve `{ value, lang }`: `lang` es el tag tal y como lo escribió el feed (o `null` si
 * no lo declara), no el locale pedido, porque un campo sin traducción se sirve en su idioma
 * original — es lo mismo que hace el conversor oficial de OTE.
 */
export function resolveOteText(node, field, locale) {
  const canonical = { value: trimmed(node?.[field]), lang: trimmed(node?.textLanguage) };

  const tag = resolveTranslationTag(node?.translations, locale);
  // Una traducción al mismo idioma que el canónico no aporta nada; se queda el canónico.
  if (!tag || baseTag(tag) === baseTag(canonical.lang)) return canonical;

  const translated = trimmed(node.translations[tag]?.[field]);
  return translated ? { value: translated, lang: trimmed(tag) } : canonical;
}

/** Atajo para cuando sólo interesa el texto (la ficha, que ya pinta en el locale activo). */
export function resolveOteTextValue(node, field, locale) {
  return resolveOteText(node, field, locale).value;
}
