/**
 * Familias de temática: las categorías de `tags.json` (Ciberseguridad, DevOps y Cloud…) como
 * dimensión propia. Una temática suelta casi nunca tiene muestra para comparar ("Rust en
 * Andalucía": 2); su familia sí. Es lo que hace posible preguntar "seguridad frente a maker
 * frente a cloud".
 *
 * Se deriva al cargar los datos, como los demás campos del panel (`prepareStatsRecord`), a
 * partir del catálogo: no existe en `data/communities/`. El `id` es estable y va en la URL
 * (`?tf=security`): **no se renombra**. La categoría se reconoce por su etiqueta en
 * cualquiera de los dos catálogos (`tags.json` y `tags.en.json`).
 *
 * Las generalistas (`matchesAllTags`) se quedan sin familia, igual que se quedan sin temática:
 * el filtro las incluye en todas (`searchFaceted`), y el panel lo dice.
 */
export const TAG_FAMILIES = [
  { id: "languages", labels: ["Lenguajes de programación", "Programming Languages"] },
  { id: "frameworks", labels: ["Frameworks, Librerías y Stacks", "Frameworks, Libraries & Stacks"] },
  { id: "web", labels: ["Web y Frontend", "Web & Frontend"] },
  { id: "architecture", labels: ["Arquitectura y Paradigmas", "Architecture & Paradigms"] },
  { id: "devops", labels: ["DevOps, Cloud e Infraestructura", "DevOps, Cloud & Infrastructure"] },
  { id: "devtools", labels: ["DevTools"] },
  { id: "databases", labels: ["Bases de Datos y Almacenamiento", "Databases & Storage"] },
  { id: "data", labels: ["Datos, IA y Analítica", "Data, AI & Analytics"] },
  { id: "security", labels: ["Ciberseguridad", "Cybersecurity"] },
  { id: "hardware", labels: ["Hardware, IoT y Maker", "Hardware, IoT & Maker"] },
  { id: "mobile", labels: ["Mobile y Sistemas Operativos", "Mobile & Operating Systems"] },
  { id: "xr", labels: ["Realidad Extendida y 3D", "Extended Reality & 3D"] },
  { id: "games", labels: ["Videojuegos", "Video Games"] },
  { id: "cms", labels: ["CMS"] },
  { id: "social", labels: ["Tech for Social Good"] },
  { id: "business", labels: ["Startups, Negocio y Producto", "Startups, Business & Product"] },
  { id: "decentralized", labels: ["Tecnologías Descentralizadas", "Decentralized Technologies"] },
];

const FAMILY_BY_LABEL = new Map(TAG_FAMILIES.flatMap((family) => family.labels.map((label) => [label.toLowerCase(), family.id])));

/** `tagId → familyId` a partir del catálogo cargado. Una categoría desconocida no da familia. */
export function buildTagFamilyIndex(tags = []) {
  const index = new Map();
  for (const tag of tags) {
    const family = FAMILY_BY_LABEL.get(String(tag?.category ?? "").toLowerCase());
    if (tag?.id && family) index.set(String(tag.id).toLowerCase(), family);
  }
  return index;
}

/** Familias de una comunidad, sin repetir, en el orden de `TAG_FAMILIES`. */
export function tagFamiliesOf(community = {}, familyIndex = new Map()) {
  if (community.matchesAllTags) return [];
  const found = new Set();
  for (const tag of community.tags ?? []) {
    const family = familyIndex.get(String(tag).toLowerCase());
    if (family) found.add(family);
  }
  return TAG_FAMILIES.map((family) => family.id).filter((id) => found.has(id));
}
