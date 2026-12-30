/**
 * Especialización temática por provincia: cuánto pesa una familia de temática (o varias) entre
 * las comunidades de cada provincia, frente a lo que pesa en la zona entera (cociente de
 * localización). Responde «¿dónde se concentra la ciberseguridad?» sin depender de la población:
 * Madrid tiene más de todo, pero eso no la hace más especializada.
 *
 * Se descartó «la temática que predomina en cada provincia»: sólo 8 provincias tenían 10
 * comunidades con temática, y en ellas la ganadora sacaba una o dos a la segunda (Madrid: Datos
 * 17, Lenguajes 15). El color habría afirmado «aquí manda X» con más seguridad que el dato.
 *
 * - Cuentan las comunidades **con temática** (alguna familia) y **no generalistas**: una
 *   generalista está en todas las familias (el filtro la incluye) y haría que todas las
 *   provincias se parecieran; una sin temática no dice nada de qué trata.
 * - `communities`: la lista con los filtros del panel **menos** provincia y familia (si no, cada
 *   provincia sólo tendría comunidades de esa familia y todas pesarían el 100 %).
 * - Una provincia con menos de `minSample` comunidades con temática no se compara: con 4, una
 *   comunidad mueve el peso un 25 %.
 */
export const SPECIALIZATION_MIN_SAMPLE = 10;

function familiesOf(community) {
  return Array.isArray(community.tagFamilies) ? community.tagFamilies : [];
}

export function buildTopicSpecialization(communities = [], { families = [], domain = [], minSample = SPECIALIZATION_MIN_SAMPLE } = {}) {
  const wanted = new Set(families.map((family) => String(family).toLowerCase()));
  const inZone = new Set(domain);
  const byProvince = new Map(domain.map((provinceId) => [provinceId, { total: 0, matching: 0 }]));
  let total = 0;
  let matching = 0;
  for (const community of communities) {
    if (community.matchesAllTags) continue;
    const own = familiesOf(community);
    if (own.length === 0) continue;
    const provinces = (community.provinces ?? []).filter((provinceId) => inZone.has(provinceId));
    if (provinces.length === 0) continue;
    const isMatch = own.some((family) => wanted.has(String(family).toLowerCase()));
    // En la zona, cada comunidad una vez, aunque tenga sedes en varias provincias.
    total += 1;
    if (isMatch) matching += 1;
    for (const provinceId of provinces) {
      const entry = byProvince.get(provinceId);
      entry.total += 1;
      if (isMatch) entry.matching += 1;
    }
  }
  const national = { total, matching, share: total > 0 ? matching / total : null };
  for (const entry of byProvince.values()) {
    entry.share = entry.total > 0 ? entry.matching / entry.total : null;
    entry.sample = entry.total >= minSample;
    entry.ratio = entry.sample && national.share > 0 ? entry.share / national.share : null;
  }
  return { byProvince, national };
}
