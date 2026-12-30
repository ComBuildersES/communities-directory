# Community Builders Directory — CLAUDE.md

## Propósito del proyecto

Directorio interactivo de comunidades tecnológicas españolas. Permite a usuarios descubrir comunidades por temática, formato y ubicación. Sirve también como punto de encuentro para organizadores de comunidades y da visibilidad a cuáles forman parte de Community Builders.

## Stack tecnológico

| Capa | Tecnología |
|------|-----------|
| Framework | React 19 |
| Build tool | Vite 5 |
| Estado | Zustand 5 |
| Mapas | ArcGIS (`@arcgis/core`, `@arcgis/map-components`) |
| Estilos | Bulma CSS (CDN) + CSS por componente |
| Iconos | Font Awesome 6 |
| i18n | `i18next` + `react-i18next` + `i18next-browser-languagedetector` |
| Linting | ESLint 9 con plugins React |
| Despliegue | GitHub Pages (estático) |

## Estructura de directorios

```
src/
  App.jsx              # Componente raíz, orquesta vista lista/mapa/novedades
  main.jsx             # Entry point, monta en #search_app
  constants.js         # Constantes de configuración
  components/
    CommunitiesList    # Grid de tarjetas en vista lista
    CommunityCard      # Tarjeta individual de comunidad
    SideBar            # Panel de filtros lateral
    Heading            # Barra superior con controles
    Footer             # Pie con licencia y links
    Switch             # Checkbox personalizado para filtros
    ViewToggleButton   # Alternancia lista/mapa
    Map/               # Vista de mapa ArcGIS con clustering
    AddCommunityCTA/   # CTA para añadir comunidad vía GitHub issue
    CommunityModal/    # Ficha de comunidad; OteEvents.jsx + oteEvents.js leen el feed OTE
    CommunityContribution/ # Formulario de alta/edición/baja
    NewsView/          # Vista de Novedades (?view=news): directorio, agenda agregada y canales
  stores/
    community.store.js # Estado central: datos, filtros, búsqueda
    sidebar.store.js   # Visibilidad del sidebar (responsive)
  data/
    API.js             # fetch wrapper para communities.json
    invertedindex.js   # Construcción del índice invertido
    searchFaceted.js   # Búsqueda facetada por intersección de sets

data/communities/          # FUENTE DE VERDAD: un fichero JSON por comunidad (<slug>.json)
data/deleted-communities/  # FUENTE DE VERDAD: un fichero JSON por baja (<slug>.json)

public/data/
  communities.json          # GENERADO — gitignorado, no editar
  communities.csv           # GENERADO — gitignorado, no editar
  schema.json               # GENERADO — gitignorado, no editar
  communities.geojson       # GENERADO — gitignorado, no editar
  deleted-communities.json  # GENERADO — gitignorado, no editar
  communities.meta.json     # nextCommunityId (lo mantiene solo el job de asignación)
  tags.json            # Taxonomía de etiquetas temáticas (148 tags)
  audience.json        # Perfiles de público objetivo (35 perfiles)

scripts/               # Utilidades de mantenimiento de datos
  check-urls.js
  find-duplicates.js
  ensure-id-autoincrement.js
  compile-communities.js           # Compila el bundle + geojson desde data/communities/
  generate-llm-artifacts.js        # Genera llms.txt, llms-full.txt, CSV, schema.json y sitemap
  migrate-locations.js             # Migración one-shot (ya aplicada): location + latLon → locations
  assign-community-ids.js          # Asigna ids pendientes (solo en master)
  lib/communities-store.js         # API de lectura/escritura de la fuente de verdad
  lib/communities-git.js           # Reconstruye el listado en un ref de git (baselines)
  process-community-issue.js
  scrape-community-data.js         # Scraping con Playwright → suggestions.json
  apply-suggestions.js             # Aplica suggestions.json a communities.json
  apply-url-mapping.js             # Aplica url-mapping.json a communities.json
  match-eventos-wiki.js            # Empareja organizadores de eventos.wiki con comunidades
  url-mapping.json                 # Mapeo manual de URLs alternativas por comunidad
  suggestions.json                 # Output del scraping (no commitear si es parcial)
```

## Modelo de datos (Community)

```js
{
  id: number,
  name: string,
  status: "active" | "inactive" | "unknown" | "merged",
  lastReviewed: "DD/MM/YYYY",
  communityType: "tech-meetup" | "conference" | "hackathon" | "umbrella-org" | "hacklab" | "collaborative-group" | "meta-community" | "mutual-aid",
  eventFormat: "in-person" | "online" | "hybrid" | "unknown",
  locations: Array<{ name: string, latLon: { lat: number | null, lon: number | null } }>, // sedes; [] = sin ubicación física
  geographicScope: "unknown" | "local" | "provincial" | "regional" | "national" | "international",
  mergedIntoId?: number | null, // solo con status "merged": comunidad en la que continúa
  organizedBy?: number[],       // comunidades del directorio que organizan esta (ver abajo)
  topics: string,               // texto libre heredado, separado por comas
  tags: string[],               // IDs referenciando public/data/tags.json
  targetAudience: string[],     // IDs referenciando public/data/audience.json
  matchesAllTags?: boolean,     // true = aplica a cualquier filtro de tags
  matchesAllAudience?: boolean, // true = aplica a cualquier filtro de público
  contactInfo: string,          // email
  communityUrl: string,         // URL principal (web propia si existe, si no la más relevante)
  urls: Array<UrlEntry>,        // canales; ver src/lib/communityUrls.js
  archivedUrls?: string[],      // canales históricos que ya nadie atiende: se conservan pero NO se muestran
  thumbnailUrl: string,
  displayOnMap: boolean,
  humanValidated: boolean   // false = datos enriquecidos por IA (scraper), true = revisados por humano
}
```

### `lastReviewed` se actualiza en cada cambio de una ficha

**Cualquier modificación de un fichero de `data/communities/` lleva `lastReviewed` a la fecha
actual**, sea un cambio de estado, una URL, una etiqueta o una corrección de una letra. También
cuando el cambio lo hace un script en bloque: el que escribe la ficha es el que pone la fecha.

El campo es la fecha de la **última revisión de la ficha**, y es lo que se enseña como señal de
cuándo se miró por última vez. Un dato tocado hoy bajo una fecha de 2024 dice que nadie ha
repasado eso en dos años, que es exactamente lo contrario de lo que acaba de pasar.

Ojo con lo que **no** significa: no mide la actividad de la comunidad (ver la nota de los
prompts), y no se usa para ordenar nada. Tampoco se deduce del log de git: una migración en
bloque tocó 500 ficheros sin que nadie revisara su contenido.

## Taxonomía de etiquetas (`tags.json` / `audience.json`)

Cada tag tiene: `{ id, label, description, category, synonyms[] }`.
Cada perfil de audiencia tiene: `{ id, label, description, synonyms[] }`.

La búsqueda sobre tags debe realizarse contra `label + description + synonyms` (no solo el ID) para capturar sinónimos y términos alternativos.

Categorías de tags: Lenguajes de programación · Frameworks, Librerías y Stacks · Arquitectura y Paradigmas · DevOps, Cloud e Infraestructura · DevTools · Bases de Datos y Almacenamiento · Datos, IA y Analítica · Ciberseguridad · Hardware, IoT y Maker · Mobile y Sistemas Operativos · Realidad Extendida y 3D · Videojuegos · CMS · Tech for Social Good · Startups, Negocio y Producto · Tecnologías Descentralizadas.

## Estado (Zustand)

### community.store.js
- `allCommunities` — dataset completo
- `communitiesFiltered` — resultado tras aplicar filtros
- `invertedIndex` — estructura para búsqueda O(1)
- `filters` — filtros activos por dimensión
- `isLoading`, `error`
- `fetchCommunities()` — carga y construye índice
- `filterComunities(key, value)` — actualiza filtros y recalcula

Hooks exportados: `useAllCommunities`, `useCommunitiesFiltered`, `useIsLoading`, `useFilters`, `useNumberOfCommunities`, `useCommunityActions`, etc.

### sidebar.store.js
- Visibilidad del sidebar
- Auto-colapso en móvil (< 768px)

## Comandos disponibles

```bash
npm run dev                           # Servidor de desarrollo
npm run dev:clean                     # Limpia caché local de Vite y arranca en 5173
npm run dev:local                     # Arranca en 4173 para evitar conflictos con tunnels/forwarding
npm run dev:local:clean               # Limpia caché local de Vite y arranca en 4173
npm run build                         # Build de producción
npm run build-preview                 # Build + preview local
npm run lint                          # ESLint
npm run check-urls                    # Valida URLs de comunidades
npm run find-duplicates               # Detecta duplicados por ID
npm run ensure-id-autoincrement       # Verifica secuencia de IDs
npm run compile-communities           # Compila communities.json + .geojson desde la fuente
npm run generate-llm-artifacts        # Genera llms.txt, llms-full.txt, CSV, schema.json y sitemap
npm run generate-feeds                # Genera los feeds Atom de novedades (public/feeds/)
npm run assign-community-ids          # Asigna ids pendientes (uso en master / CI)

# Enriquecimiento de datos (nuevos)
npm run scrape-community-data         # Scraping con Playwright (ver opciones en el script)
npm run apply-suggestions             # Aplica suggestions.json revisado a communities.json
npm run apply-url-mapping             # Aplica url-mapping.json a communities.json
npm run match-eventos-wiki            # Informe de matches con eventos.wiki (--apply para escribir)
npm run migrate-enum-keys             # Migra claves de enum españolas a claves neutrales (idempotente)
```

### Opciones del scraping

```bash
npm run scrape-community-data -- --start 0 --end 100   # rango de IDs
npm run scrape-community-data -- --id 42               # comunidad concreta
npm run scrape-community-data -- --resume              # saltar ya procesadas
npm run apply-suggestions -- --dry-run                 # previsualizar cambios
npm run apply-suggestions -- --only-approved           # solo approved: true
npm run apply-url-mapping -- --dry-run
npm run apply-url-mapping -- --force-status            # actualiza status aunque sea "active"
npm run migrate-enum-keys -- --dry-run                 # previsualizar migración de claves de enum
```

### Comportamiento del scraper

- **Plataformas bloqueadas** (`SKIP_SCRAPING_RE`): Twitter/X, LinkedIn, Instagram, Facebook, Discord, Telegram se saltan sin intentar visitar — evita timeouts. Si la comunidad tiene un canal `web`, se usa como fallback automático.
- **Fallback al canal `web`**: si `communityUrl` falla o es una red social, el scraper intenta el canal de kind `web`.
- **Enriquecimiento meetup**: si tras scrapar la URL principal se conoce una URL de meetup (en el canal `eventsUrl` de la comunidad o descubierta en los links), se visita para extraer topics estructurados (`/find/?keywords=`) y detectar estado activo/inactivo.
- **Topics estructurados**: los topics de meetup se mapean al catálogo `tags.json` por coincidencia en `label` y `synonyms` — más preciso que el matching de texto libre.
- **Inactivas omitidas**: comunidades con `status: "inactive"` se saltan por defecto; usar `--id` para forzar una concreta.

## Variables de entorno

```
VITE_BASE=/dist/                  # .env.localdev
VITE_BASE=/communities-directory/ # .env.production
```

## Rutas de assets y ficheros de datos

**Regla crítica: todas las rutas de ficheros locales deben ser absolutas.**

El app se despliega bajo un base path configurable (`/communities-directory/` en producción) y usa prefijos de locale en la URL (`/es/`, `/en/`). Las rutas relativas como `"data/foo.json"` se resuelven contra la URL actual y se rompen cuando el pathname no es `/`.

### Patrón correcto

```js
// ✅ Absoluta usando BASE_URL (ya incluye la barra final)
const URL = `${import.meta.env.BASE_URL}data/communities.json`;

// ❌ Relativa — se rompe en /es/, /en/, etc.
const URL = "data/communities.json";
```

`import.meta.env.BASE_URL` ya termina en `/` — no añadir barra extra.

### Normalización de thumbnailUrl

Los registros de `communities.json` tienen `thumbnailUrl` como ruta relativa (`"images/foo.webp"`). Se normalizan a ruta absoluta **en el store al cargar los datos**, no en los componentes:

```js
// community.store.js — al procesar rawData
const data = rawData.map((c) => {
  const { thumbnailUrl } = c;
  if (!thumbnailUrl || thumbnailUrl.startsWith("http") || thumbnailUrl.startsWith("/")) return c;
  return { ...c, thumbnailUrl: `${import.meta.env.BASE_URL}${thumbnailUrl}` };
});
```

Los componentes (`CommunityCard`, `CommunityModal`, `Map`) reciben URLs ya resueltas y no necesitan saber nada de `BASE_URL`.

## Edición de taxonomías

`matchesAllTags` y `matchesAllAudience` representan comunidades generalistas o abiertas a cualquier perfil.

- En el formulario, marcar esos checkboxes no debe borrar la selección visual actual de `tags` o `targetAudience`; así se evita perder trabajo por un clic accidental.
- En el payload final y en el JSON que viaja al issue, si uno de esos flags está activo, el array correspondiente debe compactarse a `[]`.
- Esa compactación ocurre al construir el payload y al procesar el issue, no en el estado visible del formulario.

**Las dos casillas se preguntan desde quien filtra, no desde la comunidad.** "Abierta a cualquier
perfil" se leía como una invitación ("cualquiera puede acercarse", que es verdad en casi todas),
pero lo que hace es meter la ficha en todos los filtros de público: Wikiproyecto Almería salía
al filtrar por Python. Por eso:

- Temáticas: la casilla dice "aceptamos charlas sobre cualquier tema tecnológico", con una
  prueba **fija** de temas lejanos entre sí (Kubernetes, hacking ético, videojuegos). Si esa
  charla no encaja en la agenda, la comunidad no es generalista.
- Público: se pregunta a quién se dirigen **principalmente** las actividades, no a quién se deja
  entrar.
- El aviso al marcar pide pensar en quien busca: si le va a servir o lo va a ver como ruido. Un
  resultado inútil hace que se deje de confiar en el directorio. Sustituyó a la lista de todo
  el catálogo, que no leía nadie.
- "No hace falta saber de tecnología" tiene su perfil propio (`no-tech-background`), y la ayuda
  de la casilla ofrece un atajo que lo marca y desmarca la casilla. "Quién puede proponer
  actividades y sobre qué" va en `openTo` + el canal `collaborate`, no en la taxonomía.

## Troubleshooting local

Si `http://localhost:5173` muestra código que no coincide con lo que hay en disco, sospecha primero de un conflicto de puerto o de un port forwarding local.

- En macOS con VS Code Remote puede aparecer `Code Helper` escuchando en `127.0.0.1:5173`; en ese caso el navegador puede estar entrando por el túnel, no por tu Vite local.
- Confirmación rápida:

```bash
lsof -nP -iTCP:5173 -sTCP:LISTEN
curl -s http://127.0.0.1:5173/src/lib/communitySubmission.js | rg "normalizeTaxonomySelection|buildCommunityPayload"
```

- Si la respuesta no contiene la firma esperada del código actual, usa `npm run dev:local:clean` y abre `http://127.0.0.1:4173`.

---

## Flujo de trabajo con fases i18n

**Antes de empezar una nueva fase del plan i18n, pedir permiso al usuario.** Las fases se ejecutan una a una, con checkpoint de revisión y prueba entre ellas. No avanzar a la siguiente fase sin confirmación explícita.

---

## i18n y locale routing

La app usa prefijos de locale en la URL (`/es/`, `/en/`). Ver `docs/i18n-spec.md` y `docs/archive/2026-03-i18n-plan.md` para la estrategia completa.

### Detección de locale

`src/i18n/index.js` — orden: URL path → `localStorage` (`preferred-locale`) → `navigator.languages` → fallback `es`.

```js
// lookupFromPathIndex = número de segmentos del base path
// /communities-directory/es/ → BASE_SEGMENTS=1 → lookupFromPathIndex=1
// /es/                       → BASE_SEGMENTS=0 → lookupFromPathIndex=0
const BASE_SEGMENTS = import.meta.env.BASE_URL.split('/').filter(Boolean).length;
```

### Redirect al locale en main.jsx

El redirect que añade el prefijo de locale a la URL **no puede depender de `i18n.resolvedLanguage`** (puede no estar disponible de forma síncrona). Implementar detección directa con `localStorage` + `navigator.languages`.

### Constante de locales soportados

```js
// src/i18n/index.js
export const SUPPORTED_LOCALES = ['es', 'en'];
```

Importar desde aquí en cualquier código que necesite validar o iterar los locales; no duplicar la lista.

---

## Fuente de verdad de los datos (una comunidad, un fichero)

**`data/communities/<slug>.json` y `data/deleted-communities/<slug>.json` son la fuente de
verdad. `public/data/communities.json`, `.geojson` y `deleted-communities.json` son
artefactos generados y están gitignorados: no los edites ni los commitees.**

Motivo (issue #437): con todas las comunidades en un único JSON, dos propuestas simultáneas
editaban las mismas líneas de cola y el merge conflictaba siempre. Con un fichero por
comunidad el conflicto es imposible por construcción, igual que ya ocurría con las imágenes.

### Cómo acceder a los datos desde un script

Nunca leas ni escribas el bundle directamente. Usa el store:

```js
import { readCommunities, writeCommunities } from './lib/communities-store.js';

const communities = readCommunities();   // lista equivalente al antiguo communities.json
// ...modificar...
writeCommunities(communities);           // sincroniza ficheros fuente + recompila el bundle
```

Para las bajas, el mismo patrón: `readDeletedCommunities()`, `writeDeletedCommunity(entry)`
y `writeDeletedCommunities(list)`.

Para comparar contra una baseline de git (`--baseline-ref`, commit padre, `origin/master`):

```js
import { readCommunitiesAtRef } from './lib/communities-git.js';
const baseline = readCommunitiesAtRef('origin/master');  // cae al bundle en refs antiguos
```

### Asignación de `id`

El `id` **no** se asigna al crear la propuesta: el fichero nace con `id: null` y se asigna ya
en `master`, dentro del job `build` de `deploy.yml`, **antes** del build. Asignarlo en la
rama era lo que hacía que dos propuestas simultáneas reclamasen el mismo id.

- La serialización la da `concurrency: group: pages` con `cancel-in-progress: false`: dos
  merges seguidos no pueden reclamar el mismo id.
- Asignar antes del build es lo que permite que la comunidad nueva se publique en **ese
  mismo deploy**. El commit de los ids lleva `[skip ci]` porque ese run ya publica.
- `id: null` es un estado válido en `data/communities/` y en la validación.
- `compileBundle()` no publica comunidades sin id. Con el flujo actual eso no ocurre (los
  ids se asignan antes); queda como red de seguridad.
- Mientras no tiene id, la comunidad ya es enlazable por slug
  (`resolveCommunityFromIdentifier`).

**No añadas otro workflow que asigne ids.** Dos jobs asignando en grupos de concurrencia
distintos pueden reclamar el mismo id, que es exactamente el bug que esto resuelve.

### Identidad de una comunidad entre dos refs

Al comparar el estado en dos commits hacen falta **las dos claves**: el `id` (porque una
edición puede renombrar la comunidad, y entonces el slug cambia) y el slug (porque en el
commit del alta el id todavía es `null`). Ver `getChangedCommunities` en
`scripts/generate-changelog.js` y su test.

### Comparar dos registros

Usa `stableStringify` del store, nunca `JSON.stringify` directo: el store normaliza el orden
de claves al escribir, y un comparador sensible al orden marcaría las 600+ comunidades como
modificadas en cada PR.

### Canales archivados (`archivedUrls`)

Canales que una comunidad tuvo abiertos pero que su equipo dinamizador actual no atiende
(issue #353). Reglas:

- **No se renderizan nunca** en la ficha ni en las tarjetas: un canal zombie que parece
  activo manda a la gente a un sitio donde nadie responde.
- La clave se **omite** cuando no hay nada archivado, para no añadir un `[]` a las 600+
  fichas. En una edición, el payload sí incluye `archivedUrls: []` si la comunidad tenía
  canales archivados y se han quitado todos: es lo que distingue "no se tocó" de
  "se desarchivó todo" (`dropEmptyArchivedUrls` limpia el `[]` antes de escribir el fichero).
- Una URL no puede estar a la vez archivada y activa: `buildCommunityPayload` y
  `normalizePayload` la desarchivan si vuelve a aparecer como canal activo, y
  `validate-community-data` lo rechaza como error.
- El formulario avisa (`ArchivedUrlWarning`) cuando alguien intenta dar de alta una URL que
  el directorio ya tiene archivada, incluida la de la propia comunidad que se está editando.
- `apply-suggestions` no reintroduce un canal archivado por scraping.

### La descripción se lee en dos idiomas (`shortDescriptionI18n`)

`shortDescription` es el texto **canónico**: lo que escribió la comunidad, en el idioma en
que lo escribió. `shortDescriptionI18n` son traducciones de ese mismo texto,
`{ idioma: texto }`, y la clave **se omite** cuando no hay ninguna. Toda la lógica en
`src/lib/localizedText.js`.

- El problema no era de las comunidades multilingües: `langs` (en qué idioma opera la
  comunidad) y el locale de la URL (en qué idioma lee la persona) son **dos ejes distintos**,
  y esto resuelve el segundo. `/en/` servía las 663 descripciones en castellano, no solo las
  32 de comunidades que trabajan en varios idiomas.
- **No** se convirtió el campo a objeto: eso rompía `schema.json`, el CSV, `llms-full.txt`,
  el formulario y los issues abiertos, para ganar lo mismo que un campo hermano.
- `resolveShortDescription` devuelve **texto y `lang`**, y la ficha escribe ese `lang` en el
  elemento cuando no coincide con el locale: un párrafo en castellano dentro de `/en/` sin
  marcar lo destroza un lector de pantalla y el traductor del navegador no sabe qué leer. El
  modal lo dice además en voz alta (`communityModal.descriptionFallback`), porque quien lo
  está viendo es justo quien puede traducirlo.
- El idioma del canónico **se deduce de `langs`** (`es` si está, si no el primero); no se
  guarda. Marcarlo exigiría rellenar 663 fichas para acertar en las pocas que no están en
  castellano. Quien necesite exactitud guarda ese idioma en `shortDescriptionI18n`, que manda
  sobre la deducción (GeeksCAT, con la descripción en catalán y `langs: ["ca","es"]`).
- En el formulario va **plegado** bajo la descripción, y se abre solo si la ficha ya tiene
  traducciones: esconder un texto guardado es perderlo sin avisar. Los idiomas que ofrece son
  los locales de la interfaz más los `langs` de la ficha (`resolveDescriptionTranslationLangs`).
- El objeto vacío viaja en el payload cuando la ficha tenía traducciones y se han quitado
  todas, igual que `archivedUrls`; `dropEmptyArchivedUrls` lo limpia antes de escribir.
- El relleno inicial (125 fichas) está en `data/description-translations/` y lo aplica
  `scripts/apply-description-translations.js`, que **no pisa** lo que ya esté escrito.
- `llms-full.txt` emite el canónico y, si la hay, la traducción inglesa marcada con `(en)`;
  `llms.txt` publica cuántas activas la tienen (`withEnglishDescription` en
  `src/lib/dataCoverage.js`). Sin ese recuento, `/en/` parece completo porque cada ficha tiene
  *una* descripción, aunque esté en castellano.

### Sedes (`locations`)

Una comunidad puede tener actividad presencial fija en varias ciudades compartiendo nombre,
web, canales y equipo (issue #45; el caso que lo motivó es Step4ward, #470). `locations` es
la lista de esas sedes, `[{ name, latLon }]`, **la primera es la principal**. Sustituyó a
`location` + `latLon` en la fuente **y** en el bundle publicado: no hay campos derivados, y
`schema.json`, el CSV (`locations` unido por `|`, sin lat/lon), `llms-full.txt` y el GeoJSON
(una feature por sede) leen la lista. Toda la lógica pura en `src/lib/communityLocations.js`.

- **Sede o ficha propia.** Sede si las ciudades comparten nombre, web, canales, temáticas y
  equipo. Ficha propia (con `parentId` si hay paraguas) en cuanto cada ciudad tiene equipo,
  canales y agenda propios: GDG, grupos de Drupal. Las sedes son ubicaciones **fijas**: una
  conferencia que cambia de ciudad cada año sigue siendo `Itinerante`.
- **`[]` es "sin ubicación física registrada"**: paraguas, online o dato que falta. Lo que los
  distingue es `communityType` y `eventFormat`, no un campo más; la ficha lo dice en voz alta
  (`resolveMissingLocationReason`). El formulario emite `[]` para paraguas y online (antes
  forzaba `"n/a"` y `""`), **salvo** en una edición de una ficha que ya era online o de
  formato desconocido y lo sigue siendo: ahí el campo está oculto y se reenvían sus sedes tal
  cual (23 fichas con pin perdían sedes y coordenadas al corregirles una URL).
- **Responsables**: lo que infiere el navegador (`provinceIds`, Nominatim) manda; sobre los
  nombres solo suma una coincidencia **exacta** con un alias, salvo que no haya nada
  declarado ("San Sebastián de los Reyes" no es Gipuzkoa).
- **Marcadores.** Una lista **cerrada** (`LOCATION_PLACEHOLDERS`: `n/a`, `Sin completar`…)
  autoriza a descartar una sede al procesar una propuesta; una lista amplia borraría `NA`
  (Navarra). Lo que solo *parece* un marcador (`?`, `-`, `desconocido`) se oculta al pintar y
  el validador avisa, pero nunca se borra. Los marcadores que quedan en el dataset se limpian
  en bloque, aparte.
- **`Itinerante` se enseña, pero no es un sitio**: no se geocodifica (Nominatim lo resolvía a
  un pueblo de Perú) ni pone a la comunidad en el mapa (`isMappableLocationName`).
- **Anti-deriva.** La validación **global** —no la estricta, que solo mira lo que cambia—
  exige `locations` y rechaza `location`/`latLon` en cualquier fichero. No hubo código de
  transición: lo que **escriba** la forma vieja (un script, un fichero a mano) falla en
  `validate-data`, y `tests/noLegacyLocation.test.js` hace lo mismo con el código. Ojo: una
  **edición** de antes de la migración (issue, borrador en `localStorage`) no escribe los
  campos viejos —`normalizePayload` los ignora y la ficha conserva sus sedes—, así que no
  falla: su cambio de ubicación se pierde en silencio. Lo que estuviese en vuelo el día del
  deploy lo repasa un agente a mano (decisión de @hhkaos).
- **Edición parcial**: en `normalizePayload`, sin clave `locations` (o `displayOnMap`) la ficha
  conserva lo suyo; `[]` vacía. Misma convención que `openTo` y `archivedUrls`.
- **Responsables**: se asigna a las provincias de **todas** las sedes, inferidas sede a sede
  (sobre el texto unido, `inferProvinceIdFromText` devuelve el primer alias de su tabla, no la
  primera ciudad). Si alguna no tiene responsable, además los de defecto y `needs-area-owner`.
  El payload manda `provinceIds`; `provinceId` en la salida del resolver es la principal.
- **El validador avisa** de una sede que nombra varias provincias ("Madrid, Barcelona"): suele
  ser alguien que metió varias ciudades en una fila. "Vigo, Galicia" da una sola y no avisa.

#### El mapa promete una cosa

El mapa responde **"¿dónde hay actividad presencial?"**. Un pin es una afirmación sobre un
sitio concreto: si no ocurre nada allí, no hay pin. Lo que da servicio sin sede (una
comunidad nacional sin encuentros en Soria) se descubre por el listado, **nunca replicando
pins**. "¿Qué podría montar o reactivar aquí?" es otro caso de uso (#522).

- Un pin por sede con coordenadas. Todo lo que va del mapa a la lista (comunidades visibles,
  leyenda, recuentos, `key` de las tarjetas) pasa por `uniqueCommunitiesById`: una comunidad
  con dos sedes en pantalla es **una** tarjeta, y entra en la lista si **cualquiera** de sus
  sedes cae en el extent.
- El número de un cluster cuenta **pins**, no comunidades: dos sedes cercanas de la misma
  comunidad suman 2 en el cluster y 1 en la lista. Aceptado: tocar la etiqueta del cluster
  se descartó en el plan.
- La tarjeta no cambia (ni etiqueta de ubicación ni `+N`): ruido en la cuadrícula. La ficha
  pinta un badge por sede, cada uno con su foco de mapa, y no resalta la sede del extent
  porque no sabe qué hay en pantalla.

#### Coordenadas en una edición

El formulario **no** geocodifica: siembra cada fila con el `latLon` de su sede y solo usa
Nominatim para inferir la provincia de cada fila, de una en una. Tampoco hay input de
lat/lon. Por eso renombrar una sede llega con las coordenadas viejas (PR #457: la ubicación
pasó a Mallorca y el pin se quedó en Barcelona).

Quien lo arregla es `resolveCoordinates` en `scripts/process-community-issue.js`, **sede a
sede**: si el nombre ya estaba en la ficha, conserva sus coordenadas; si una sede renombrada
trae exactamente las de otra sede anterior, regeocodifica; si las trae distintas, alguien las
puso a mano y manda su valor; las nuevas se geocodifican, a 1 req/s. Si Nominatim falla,
conserva lo que traía la fila: sacar la comunidad del mapa es peor que un pin desactualizado.
Fuera del mapa no se geocodifica, pero **tampoco se borran** las coordenadas que hubiera.

`displayOnMap` lo deriva el formulario (alguna sede que sea un sitio), salvo en una edición
que no toca las sedes: ahí se conserva el de la ficha. Hay fichas fuera del mapa a propósito
(AI4MED, con cuatro ciudades en una sola sede) y enviarlas sin cambios las metía en el mapa
con un pin geocodificado a ciegas. `tests/locationsEditRoundTrip.test.js` comprueba sobre
todo el dataset que editar sin tocar nada no cambia sedes ni `displayOnMap`.

### Fusiones (`status: "merged"` + `mergedIntoId`)

Varias comunidades que pasan a ser una sola (Makers of Murcia, GameDev Murcia y murcia dev →
MurciaTech). No es `inactive` —una comunidad parada sigue siendo ella misma— ni `parentId`,
donde la hija y el paraguas siguen existiendo las dos. Toda la lógica en
`src/lib/mergedCommunities.js`.

- La relación se guarda **solo en la comunidad fusionada**. La inversa ("MurciaTech integra a
  estas tres") la deriva `buildMergedFromMap` en el store: duplicarla en el fichero del
  destino garantiza que las dos caras acaben desincronizadas.
- Al no ser `active`, queda fuera del listado, la búsqueda y el mapa con el filtro por defecto,
  **pero la ficha sigue siendo enlazable**: quien llega desde un enlace viejo tiene que poder
  seguir hasta la comunidad viva. El modal pinta las dos caras y navega entre fichas con
  `openRelatedCommunity` (App.jsx), que **no** vuelve a fijar `modalScrollLockY`: con el modal
  abierto `window.scrollY` es 0 y al cerrar devolvería a la persona al principio del listado.
- **No se admiten cadenas** (A fusionada en B, y B en C): quien llega a A tendría que dar dos
  saltos y nada garantiza que la cadena termine. Lo rechaza `validateMergedReferences`, que
  corre en `validate-data` sobre el listado completo, no solo sobre lo que cambia.
- Las fusionadas salen del `sitemap.xml`: la que se indexa es la viva. Se quedan en
  `communities.json` y en `llms.txt` explica qué significa el estado.
- En el formulario el campo "Comunidad en la que continúa" solo aparece con el estado
  Fusionada, y sus candidatas excluyen la propia ficha y las ya fusionadas.

### Filtrar por persona de Community Builders (`@handle`)

Quién del programa mantiene una ficha vive **fuera** del registro, en
`public/data/community-builders-members.json`. La barra de búsqueda lo expone escribiendo `@`:
desplegable con avatar y recuento, y al elegir se filtra el directorio. Toda la lógica pura en
`src/lib/cbMembers.js`.

- El campo se **deriva al cargar los datos** (`community.cbMembers`, handles en minúscula), no
  se escribe en `data/communities/`: así el índice invertido lo indexa como cualquier otro
  array y `searchFaceted` no necesita un caso especial. En los ficheros fuente no existe.
- La clave de URL es `cb` (`?cb=hhkaos`), registrada en `DIRECTORY_FILTER_KEYS`: eso es lo que
  hace el enlace compartible, porque `App.jsx` ya sincroniza los filtros con la URL.
- **Los chips de persona salen de los filtros del store, no del estado local de `TagSearch`**
  (que es lo que hacen los demás). Quien abre el enlace que le han pasado tiene que ver por qué
  la lista está recortada; con estado local vería 7 comunidades sin explicación.
- El botón de copiar enlace del chip existe porque en móvil la barra de direcciones está
  escondida, y mandar a alguien lo suyo es justo para lo que sirve el filtro. Sin permiso de
  portapapeles abre el enlace en otra pestaña en vez de fallar en silencio.
- El filtro **no toca `status`**, así que con el default `active` las comunidades paradas de esa
  persona no salen. Para pasarle todo lo suyo, el enlace lleva `?s=active,inactive&cb=...`.
- El avatar lo sirve GitHub (`avatars.githubusercontent.com`) y cae a la inicial si falla: un
  handle renombrado no puede dejar un icono roto en el desplegable.
- La coincidencia es por **subcadena, no fuzzy**: un handle no tiene sinónimos ni acentos, y
  tolerar erratas devuelve a otra persona.

### Estadísticas: cada barra es un filtro (`src/lib/directoryStats.js`)

El panel de estadísticas (`?view=stats`, en construcción por fases) **no tiene motor propio**:
una cifra es el recuento de lo que devolvería el filtro equivalente del directorio, y pulsarla
lleva a ese listado. Si el listado no cuadra con el número, el número sobra.
`tests/directoryStats.test.js` lo comprueba barra a barra sobre el dataset entero.

- Lo que el registro no trae se **deriva al cargar los datos** (`deriveStatsFields`), igual que
  `cbMembers`: `provinces` (`pr`), `regions` (`rg`), `channels` (`ch`), `eventPlatforms` (`ev`),
  `oteHosting` (`oh`) y `directContact` (`dc`). No existen en `data/communities/` ni viajan en
  una propuesta (`buildCommunityPayload` enumera sus campos). No confundir `provinces` con el
  `provinceIds` del payload, que decide a quién se asigna el issue.
- **Familias de temática** (`tagFamilies`, `tf`, `src/lib/tagFamilies.js`): las categorías de
  `tags.json` como dimensión, derivadas con el catálogo que llega con los datos (sin catálogo no
  hay familias; el build pasa `tags` a `buildStatsJson`). Una temática suelta casi nunca da
  muestra para comparar; su familia sí. Los ids van en la URL y **no se renombran**. Las
  generalistas no tienen familia, pero el filtro las incluye en todas, como en `tags`
  (`searchFaceted`). Un test exige que cada categoría de los dos catálogos tenga familia.
- **`eventPlatforms` parte el cajón genérico `eventsUrl`** en `network` («Plataforma de su red»:
  la que monta una red de capítulos para todos sus grupos, `EVENT_NETWORK_HOSTS`: GDG, CNCF,
  WordCamp…) y `eventsUrl` («Otra página de eventos»: la agenda de su web, un calendario).
  «Eventos» a secas no decía nada. Un dominio de red que falte en la lista cae en «otra página»,
  que sigue siendo verdad. En la ficha y el formulario la etiqueta no cambia (allí se pinta el
  dominio). Un `kind: "eventsUrl"` explícito **manda sobre el dominio**: 5 fichas tenían un
  Luma así y no contaban como Luma; el validador avisa ahora en cualquier ficha nueva o editada
  con un `eventsUrl` cuyo dominio tiene tipo propio.
- **Inscribirse no es seguir la agenda.** «Dónde publican sus eventos» mezclaba dónde se apunta
  uno (Meetup, Luma, la plataforma de su red…) con dónde se sigue la agenda (feed OTE,
  eventos.wiki), y en el panel son dos gráficas: «Dónde se apuntan» (`signupPlatforms`, `sp`:
  `eventPlatforms` sin `ote` ni `eventosWiki`) y «Agenda que se puede seguir» (`oteHosting`).
  `eventPlatforms` se conserva para la cifra clave del feed, la cobertura y la agenda.
  **Alojado no es mantenido**: 76 de los ~115 feeds activos viven en `confs.rauljimenez.info`,
  que los mantiene un tercero, y en eventos.wiki hay de las dos cosas. Quién mantiene la agenda
  y cuál es la plataforma oficial no se guarda todavía (#561); la gráfica lo dice.
- **`channels` no incluye las plataformas de eventos ni el feed** (`EVENT_PLATFORM_KINDS`): ésas
  son `eventPlatforms`. Con todos los enlaces, Meetup salía en las dos gráficas, y «Meetup» como
  canal no dice que avisen por Meetup, sólo que hay un enlace. Cada gráfica responde una pregunta:
  dónde publican eventos / dónde se les sigue y se les escribe. `directContact` sí mira todos.
- **"Sin dato" es el valor `none`**, no una ausencia: sin él, "sin provincia" o "sin
  plataforma de eventos" no se podrían filtrar, y son justo las barras que más dicen. En los
  campos no derivados (`openTo`, `tags`…) lo que falta se devuelve como `missing`: un campo
  vacío no significa "no".
- Las **generalistas** (`matchesAllTags`/`matchesAllAudience`) suman en cada barra de su
  dimensión, porque el filtro las incluye; se informan aparte en `generalists`.
- **OTE propio = mismo dominio** (o subdominio) que `communityUrl` o el canal `web`; si no, el
  dominio que lo aloja. Se mira el dominio, no quién lo mantiene. Un `*.github.io` ajeno no es
  propio por compartir `github.io`.
- El panel se elige con `?panel=`, no con `?p=`, que ya es `parentId`.

#### La vista (`src/lib/statsView.js`, `src/components/StatsView/`)

- **Cabecera en una línea**: «← Directorio / Estadísticas ⓘ» a la izquierda y las pestañas a la
  derecha, **al mismo tamaño y sobre la misma línea base** (`align-items: baseline`) y el mismo
  borde. «Estadísticas» es la miga actual (seminegrita), no un título de 1,6 rem: la página ya la
  nombra la cabecera de la web, y lo más grande deben ser los títulos de sección, que son el
  contenido. Sigue siendo el `h2` de la vista; debajo, una frase por pestaña. Eran cuatro franjas (migas,
  título, párrafo, pestañas) antes de la primera gráfica: el panel empezaba en 290 px y ahora en
  168. El ⓘ abre **«Cómo leer estas cifras»** (popover nativo, `METHOD_ITEMS`): cinco frases
  con la idea en negrita (pulsar filtra, cada gráfica sin su filtro, la barra gris es la base,
  los % pueden pasar de 100, «sin dato» no es «no»). Antes eran siete párrafos al pie, que casi
  nadie alcanzaba y que salían también sin resultados. Lo que sólo afecta a una gráfica va en la
  pista de esa gráfica (la sede con varias ciudades, en Provincias; el feed propio, en «Agenda
  que se puede seguir»), y la tasa por habitante, en la nota de su lectura del mapa. Los «Para quien organiza…» repetían el nombre de la
  pestaña. Por debajo de ~900 px las pestañas bajan a su fila.
- **Nombres de sección = lo que responden**, cortos para el raíl y repetidos entre pestañas
  cuando la sección es la misma: «Dónde están» (antes Dónde / Masa crítica), «Qué son y de qué
  tratan» (De qué), «Cómo encontrarlas» (Cómo se organizan), «Qué aceptan» (Abiertas a /
  Apertura y CFP), «Actividad y alcance» (Estado y ámbito), «Altas y bajas» (Cómo cambia: no
  «Evolución», que haría esperar el total), «Próximos eventos» (Lo anunciado: no «Eventos» a
  secas, que se confunde con dónde se apuntan), «Qué temas faltan» (Huecos de temática),
  «Cuándo hacer tu evento» (¿Cuándo?), «Comunidades como la tuya» (Qué usan tus pares),
  «Fortalezas por zona» (En qué es fuerte cada zona), «Cómo apoyar» (Por dónde entrar), y en
  Mantengo la tarea: «Qué datos faltan», «Dónde faltan», «Qué falta revisar». Este documento
  usa a veces los nombres viejos para hablar del concepto.
- **Una línea por frase de sección y pistas cortas**: lo que está bajo un título se lee, así que
  cabe en una línea (≤ ~100 caracteres) y sin jerga (ni OTE, ni CFP, ni feed: «agenda en
  abierto», «agenda que se puede seguir»). El método va en «Cómo leer estas cifras» y en las
  notas grises al pie de cada gráfica, no repetido bajo el título. «N sin este dato» va corto en
  el panel (el popover ya dice que vacío no es «no»); en la imagen, que circula sola, va entero
  (`stats.chart.missingLong`).
- Los selectores de lectura con muchas opciones («Medir en») son **una fila que se desliza** en
  móvil, no botones estrujados que parten las palabras.
- **Los filtros son los del directorio**: pulsar una barra hace `filterComunities`, el chip sale
  en el raíl y "Ver N comunidades" sólo cambia la vista. La vista no pinta ni el buscador ni la
  `ResultsBar` (`barHidden`): con el raíl repetían lo mismo en tres sitios y empujaban la primera
  gráfica media pantalla. El `FilterPanel` sí se monta (`standalone`): se abre **encima, como
  diálogo modal**, también en escritorio, con su «Cerrar», Escape y clic fuera. En línea, arriba
  de la página, obligaba a subir hasta él y empujaba el contenido (lo dijo quien lo probó).
  La vista no tiene más estado que el panel.
- **Cada gráfica se cuenta con todos los filtros menos el suyo** (`buildChartStats`): si no, al
  pulsar "Conferencia" la gráfica de tipos se quedaría con una barra. Mismo criterio que el
  recuento del switch de revisión.
- **Paneles por persona = configuración** (`STATS_PANELS`: secciones → gráficas). Añadir uno es
  una entrada, no un componente.
- **Gráficas secundarias** (`secondary: true` en `STATS_PANELS`, `visibleSectionCharts`): detrás de
  «Ver N gráficas más: Temáticas, Público… e Idiomas», que nombra lo que esconde. Sólo en «Qué
  son y de qué tratan», que medía el doble que las demás (1.496 px; ahora 889): las temáticas
  sueltas detallan las familias, y público e idioma tienen poca muestra. Una secundaria con su
  filtro puesto sale siempre: si no, el chip se quedaría sin la barra que lo explica. Al comparar
  grupos se pintan todas. Se descartó juntar «Actividad y alcance» con «Altas y bajas»: no
  acortaba nada y responden preguntas distintas.
- Territorio enseña **los ceros** (`STATS_DOMAINS`): una provincia sin comunidades es un dato. Con
  una comunidad autónoma filtrada, sólo sus provincias (`domainFor`), y "de N provincias" también.
- Un valor seleccionado sale siempre, aunque cuente cero, y plegada la gráfica también se ven lo
  seleccionado y el "sin dato" (`visibleRows`).
- Las barras son botones con etiqueta y número en texto: la gráfica es también su tabla. Sin
  librería de gráficas.
- La etiqueta de un valor la da `resolveFilterValueLabel`, compartida con los chips: si dijeran
  cosas distintas, el chip que sale al pulsar no se reconocería como esa barra.
- En la cabecera, el botón queda en sólo icono entre 1024 y 1279 px, como Favoritas.
- **Número o porcentaje** (`?metric=share`, `formatStatValue`). El porcentaje es sobre la
  **base de la gráfica** (lo que cumple los demás filtros), no sobre el directorio entero: es
  lo que esa gráfica reparte. Por debajo del 1 % dice "<1 %", porque un "0 %" junto a una
  barra visible se lee como un error. El `title` de la barra lleva siempre las dos lecturas.

#### Ver qué ha cambiado sin volver arriba (raíl, fantasma, orden estable)

El problema de partida: pulsar una barra recalculaba todo, pero el efecto quedaba cinco
pantallas más arriba o más abajo, y nada en la gráfica decía "esto antes era más largo".

- **Raíl fijo** (`StatsRail.jsx`), en este orden: **el índice de secciones** con scrollspy
  (`useActiveSection.js`); los filtros, encabezados por **el resultado en una línea** («36 de 402
  comunidades · 9 %», con «Ver la lista →» como enlace y la nota de muestra pequeña debajo),
  luego chips con ✕, el buscador del directorio en `variant="rail"` y dos botones secundarios
  del **mismo estilo** (blanco, borde gris, texto azul, icono a la izquierda): «Temas y
  públicos» (el explorador de `TagSearch`) y «Más filtros: tipo, formato, idioma…» (lo que de
  verdad hay en el `FilterPanel`: no hay provincia; esa sale del mapa o del buscador). Eran tres
  estilos distintos sin motivo. Las **herramientas** (número/porcentaje, comparar grupos, crear
  infografía) **no van en el raíl**: van en una barra encima de las gráficas (`StatsToolbar`, en
  `StatsView.jsx`), porque actúan sobre ellas; plegadas en el raíl, al abrirlas salía un scroll
  dentro del raíl. «Comparar grupos» abre el selector en un **diálogo modal** (`inDialog`, valores
  en columnas, «Listo», Escape o clic fuera); mientras se compara, bajo la barra queda **una
  línea** (`StatsCompareSummary`): grupos con su número y ✕, el total, un ⓘ con la nota de
  lectura (solapes, generalistas, muestra) y «Dejar de comparar». Desplegado en la página, el
  selector empujaba el mapa media pantalla. El total iba arriba, a 2,6 rem con un botón azul a todo el ancho:
  empujaba el índice, y es el resultado de los filtros, así que va con ellos. **Las cifras clave
  se quitaron**: repetían barras que están en el panel.
  - El desplegable del buscador **flota** por encima del panel: mientras está abierto el raíl
    deja de recortar (`:has`, con `z-index`), y su alto se limita al hueco que queda bajo el
    campo, medido al enfocar (`--stats-rail-dropdown-max`): el raíl es fijo, y lo que quedase
    por debajo de la ventana no se alcanzaría con el scroll de la página. Dentro del flujo del
    raíl cabía en 200 px y con dos barras de scroll.
  - En ≤ 900 px el raíl va arriba sin fijar; lo fijo es el índice en franja de chips (arriba) y
    una barra al pie (`stats-dock`: total, «Filtros · N», «Ver»; último del grid: un `sticky
    bottom` sólo funciona si su sitio natural está debajo). La barra deja hueco al
    `SupportFab`, y por debajo de 430 px enseña sólo el número. En el panel de filtros de
    móvil el botón dice «Aplicar · N comunidades»: sólo cierra, no lleva a la lista.
- **La base es `status` + `id`** (`STATS_REFERENCE_KEYS`): lo que el directorio filtra por
  defecto, y una lista de favoritas. Lo demás es "lo que se mira". `hasReferenceGap` decide,
  por gráfica, si hay algo que comparar (sin contar su propio filtro).
- **Barra fantasma** (`barGeometry`): en número, la barra sin los filtros que no son la base,
  en gris detrás y en la misma escala (la barra siempre cabe dentro: es un subconjunto). En
  porcentaje se comparan repartos, así que es una **marca** con la cuota de la base. En tasa
  por habitante, el fantasma es la tasa de la base. Sin filtros extra no hay fantasma.
- **Orden estable** (`sortStatRows`): con referencia, las filas se ordenan por la base y una
  barra que se queda a cero **no desaparece**. El desempate es por nombre, nunca por lo
  filtrado: dos empatadas se cruzaban al filtrar. Ancho con transición, salvo con
  `prefers-reduced-motion`.
- **Barras al 100 %** (`kind: "segments"`, `buildSegments`, `StatsSegmentedBar.jsx`) para
  dimensiones de un valor por comunidad y pocas categorías: formato, contacto directo, estado,
  ámbito, revisión. Orden **fijo** (`SEGMENT_ORDERS`) y color por valor, no por puesto;
  "desconocido"/`none` en gris. Paleta categórica de **tres** tonos validada (un cuarto pone
  naranja y amarillo juntos); el ámbito es ordinal y usa la rampa azul. Los controles son las
  entradas de la leyenda; los segmentos se pueden pulsar pero no están en el orden de
  tabulación. Con filtros salen dos barras: lo que se mira y la base. `langs` es multivalor y
  se queda en barras normales.

#### Cada gráfica dice su conclusión (`src/lib/statsInsights.js`)

Todo eran barras azules con un título que nombraba el campo: nada destacaba y nada decía qué
mirar. La respuesta **no** fue variar de tipo de gráfica por variar, sino una frase por gráfica
(«Madrid, Barcelona y Málaga reúnen el 36 %») bajo el título en el panel y **como titular** en la
imagen (el campo va encima, pequeño y en mayúsculas). Mucha gente sólo lee eso de una imagen
que circula sola.

- **Reglas, de más a menos concreta** (`describeChartInsight`): un valor seleccionado (cuánto es);
  con filtros, la barra que más se aparta de la base (≥ 5 puntos y ≥ 25 % relativo, con al menos
  3: «Más Meetup que en el total: 49 % frente a 35 %»); concentración; lo más frecuente o el
  empate.
- **Concentración sólo donde significa algo** (`CONCENTRATION_FIELDS`: territorio y campos de un
  valor). Se cuenta en **comunidades distintas** (`leadingUnion`, en `buildChartStats`), no
  sumando barras: quien tiene sedes en Madrid y Barcelona sumaría dos. Un test sobre el dataset
  real comprueba que cada «reúnen el N %» es lo que lista ese filtro. En temáticas o público, con
  las generalistas en todas las barras, «estas tres reúnen el 40 %» sería verdad y no diría nada.
- **Sin frase** si la muestra no es «ok» (manda el aviso de muestra; un titular lo taparía), si
  sólo hay una barra («Andalucía: 100 %» con Málaga filtrada), en tasa por habitante (en
  provincias pequeñas una comunidad mueve la tasa) ni con «desconocido» en
  cabeza. «Lo más frecuente» nunca nombra `none` («sin plataforma de inscripción» no es una
  plataforma): se salta a la primera barra con valor.
- **Frase y color dicen lo mismo**: las barras que nombra van en el azul de siempre; las demás,
  en azul claro (`#a9c4f0`). Por eso «sin dato» pasó a un gris más oscuro (`#7d8899`): con el de
  antes, azul claro y gris se confundían (ΔE 4,5, validado con el script de paleta). En las
  barras al 100 % la frase no cambia colores: ahí el color es el del valor.
- **El tiempo va en columnas** (`StatsColumns.jsx`): meses de conferencias, cierres de CFP, lo
  anunciado por mes y el historial (divergente: entra arriba, sale abajo, mismo eje). En barras
  horizontales, enero arriba y diciembre abajo se leía como un ranking. Su frase es el pico
  (`describePeak`), con el mismo umbral de muestra.
- Ojo al escribir opciones con nombre de método de `Object.prototype`: `{ valueOf = … } = {}` no
  aplica el valor por defecto, porque `{}` ya hereda `valueOf`. Por eso es `countOf`.

#### «Ver como» (`?as=`, `src/lib/statsChartViews.js`, `ChartViewToggle.jsx`)

Cada gráfica ofrece **sólo las formas válidas para su tipo de dato** (`chartViewsFor`), no un
catálogo libre: cambiar de forma por variar empeora la lectura. Lo que se ofrece añade algo:

- **Cuadrícula de 100** en las barras al 100 % (formato, estado, revisión, contacto): «17 de
  cada 100» se cuenta sin leer porcentajes. **No en el ámbito**: es ordinal y la barra ya lo
  ordena. Reparto por mayor resto (suma 100) y una celda mínima para lo que no llega al 1 %:
  si no, la leyenda diría «<1 %» de algo que no se ve (`buildWaffleCells`).
- **Piruleta** en las barras: misma lectura, menos tinta en listas largas. El fantasma va en
  hueco.
- **Sin teselas.** Se probó una rejilla de una celda por provincia y se retiró: se veía
  pobre, y lo que intentaba resolver (que la superficie no pese) lo hace mejor ArcGIS sobre la
  geografía real (círculos proporcionales sobre la tasa).
- **Nunca** tarta, treemap ni cuadrícula en multivalor (temáticas, público, canales…): las
  partes suman más del 100 % y esas formas afirman que son partes de un todo (hay test).
  Tampoco donut: junto a la barra al 100 % no añade nada; queda para la infografía.
- Se guarda **por campo** (la misma gráfica en otra pestaña se ve igual), con las claves cortas
  de los filtros, y sólo lo que no es la forma de siempre. Lo desconocido se descarta.
- Al comparar grupos no se ofrece (la gráfica es la de comparación).
- **La imagen pinta las mismas formas** (piruleta y cuadrícula de 100, en `layoutInfographic`).
  Cada bloque abre con la forma del panel y se cambia en el diálogo («Forma de…»), con las
  mismas opciones válidas (`chartViewsFor`): una forma que no vale para esa gráfica se ignora.
  La cuadrícula lleva la leyenda a la derecha y sin barra de base: en la imagen no hay fantasma.

#### Comparar grupos («partir por», `?split=`, `src/lib/statsCompare.js`, `StatsCompare.jsx`)

Málaga frente a Sevilla, meetups frente a conferencias, ciberseguridad frente a maker frente a
cloud: **una dimensión y de 2 a 4 valores**, y cada grupo son los filtros actuales con ese valor.
Es la pieza base del futuro «observatorio». El selector se abre en un diálogo desde la barra de herramientas, encima de las gráficas; la URL usa las claves
cortas de los filtros (`?split=tf:security,hardware`).

- **Partir por una dimensión, no grupos libres** (Málaga-meetups frente a Sevilla-conferencias):
  complica el selector y casi nadie lo necesita.
- **Siempre en porcentaje** sobre cada grupo (el conmutador de número se bloquea): 70 frente a 2
  no se compara. Una raya gris marca el porcentaje en **todo el directorio** (la base: estado y
  favoritas, sin los demás filtros), y tiene su entrada en la leyenda con ese total
  (`referenceTotal` de `buildGroups`): «la raya es el total» a secas no se entendía.
- **El eje se escribe** (`compareAxis`): números arriba y líneas guía, con un paso redondo y la
  escala acabando en una marca. Sin ellos, la posición de un punto sólo se comparaba a ojo, y el
  borde derecho (el mayor porcentaje de esa gráfica) cambiaba de una gráfica a otra sin decirlo.
  Cada gráfica conserva su escala: de 0 a 100 % en todas, las provincias se apiñarían a la izquierda.
  En la imagen, con la pista estrecha (cuatro grupos), se usa el primer eje de 5 a 2 tramos cuyas
  etiquetas caben (0 / 25 / 50… en vez de 0 / 20 / 40…), no se ocultan etiquetas sueltas.
- **Las cifras van en columnas fijas**, en el orden de los grupos y la del total al final (en
  gris), panel e imagen. Se probó ordenarlas como los puntos y se descartó: cada fila las ponía
  en otro sitio, no se podía bajar por la columna de un grupo, y el orden ya lo dice la posición
  del punto. Las cifras son para consultar el valor; los puntos, para comparar. En la imagen la
  marca de cada columna va una vez, como cabecera a la altura del eje; en el panel, junto a cada
  número (la cabecera chocaría con el eje). El color va en la marca, no en el número: naranja o
  turquesa como texto sobre blanco no llega al contraste. En móvil (≤ 600 px) la etiqueta va en
  su línea: con ella al lado, cuatro grupos y el total no caben.
- **Puntos sobre la misma escala** por fila, con una línea del menor al mayor (con dos grupos son
  pesas) y la lectura en texto debajo. Cada grupo tiene **color y forma** (`GROUP_STYLES`: azul,
  naranja, turquesa, violeta; validados todos contra todos): el cuarto color sólo es legal con
  codificación secundaria. Marca hueca = grupo con menos de 10.
- **Las generalistas no entran** al partir por temática, familia o público: el filtro las mete en
  todos los valores y harían parecerse a los grupos. Se dice cuántas, y «ver las N» de un grupo
  abre la lista por ids (sin ellas no es un filtro del directorio). Los grupos **pueden
  solaparse** (multivalor) y se dice cuántas están en más de uno.
- **Un mapa pequeño por grupo** en el territorio (`StatsCompareMaps.jsx`, `compareMapCounts`):
  círculos del **porcentaje del grupo** en cada provincia (en tantos por mil, porque el campo del
  mapa es entero), con la **misma escala en todos** (`sizeMax` común) y el color del grupo, que es
  el de sus puntos en las gráficas. Sin números dentro (a ese tamaño se pisan): los da el tooltip
  y la gráfica de provincias comparada. Leyenda HTML común debajo, desde el 1 %. No sale si se
  parte por provincia o comunidad autónoma. Cuatro grupos son ocho vistas WebGL; el mapa del
  territorio no se monta al comparar.
  - El mapa avisa de su escala (`onScale`) y el padre sólo la guarda si cambia: funciones o
    `Set` nuevos en cada render como props del mapa dan un bucle de renders.
- La gráfica de la dimensión partida, y la ligada (provincia ↔ comunidad autónoma, temática ↔
  familia), no se pinta. Las secciones que aún no se parten (calendario, historial, agenda,
  cobertura, huecos) lo dicen y enseñan lo filtrado.
- **La imagen también compara** (`buildInfographicCompareCharts`): los bloques son las gráficas
  comparadas (puntos por grupo, rango, raya del total y «54 % · 30 %» a la derecha), la leyenda
  de grupos va **una vez en la cabecera** con su tamaño (marca hueca si la muestra no llega),
  con la nota de cómo se lee, solapes y generalistas, y el subtítulo dice por qué se parte. La
  URL del pie y del QR lleva el `split`: una imagen comparada abre la comparación. Sin mapa ni
  «Ver como» (aquí la forma es la de comparación); un mapa por grupo en la imagen queda pendiente.
- Frase: la fila donde más se separan (≥ 10 puntos, ≥ 3 en el mayor), entre grupos con muestra,
  nunca sobre «desconocido» (`describeCompareInsight`).
- **Funciones puras con entrada y salida en JSON** (`buildGroups`, `buildCompareChart`…): es lo
  que se registraría como herramientas para agentes si se hace WebMCP (#462). Un test sobre el
  dataset real comprueba que cada punto es lo que lista el filtro de su grupo.

#### Muestras pequeñas: la gráfica que promete lo que el dato no da (`assessSample`, `SampleGuard.jsx`)

Algunas gráficas (público, «aceptan», ámbito) enseñan el potencial del dato con un 7-14 %
declarado: útiles para ver lo que se podrá hacer, y a la vez una expectativa falsa. Por eso:

- **Insuficiente** (< 10 comunidades con dato): la gráfica se **pliega** con el aviso y "Mostrar
  igualmente" (con 10, una sola mueve el reparto un 10 %). No se pliega si tiene algo
  seleccionado: el filtro activo se quedaría sin barra desde la que quitarlo.
- **Poco declarado** (< 50 % con dato): aviso de que es el reparto de quien lo rellenó, no del
  directorio, con "Ayuda a completarlo" → pestaña Mantengo con los mismos filtros. Primero va
  la cobertura y luego el tamaño: con 40 de 400, el problema no es el número.
- **Baja** (< 30): aviso de orientación, sin plegar.
- "Con dato" descuenta `missing` y los valores "no sabemos" (`SAMPLE_UNKNOWN_VALUES`:
  `unknown` de ámbito, formato y estado). El `none` de los derivados **no**: "sin plataforma de
  eventos" es una respuesta.
- Si **toda la selección** está por debajo de 10, lo dice **una línea gris bajo el resultado,
  en el bloque de filtros del raíl** («Muy pocas para hablar de reparto…») y las gráficas no repiten el suyo ni se pliegan
  (serían catorce avisos iguales, y con dos comunidades lo que se ve es qué hay, no un reparto).
  Antes era un aviso ámbar arriba del panel: empujaba el contenido y se leía como un error de
  quien filtra, cuando es un dato sobre la cifra.
- **Con cero**, el sitio de las gráficas lo ocupa un estado vacío neutro (`StatsEmpty`) con un
  botón por filtro para quitarlo y «Limpiar filtros». No «quitar el último»: no se sabe en qué
  orden se pusieron. El índice de secciones desaparece (no llevaría a ninguna parte).
- **Los avisos de muestra son grises**, también el de «insuficiente»: hablan de cuánto se ha
  rellenado el dato, no de un error. El ámbar queda para lo que pide atención.

**Los filtros, desde el raíl.** En la barra superior no se veían desde dentro del panel (lo
dijo quien lo probó), así que el raíl lleva el buscador y "Más filtros: tipo, temática,
provincia…", que abre el panel de filtros encima, sin mover la página. En móvil, el «Filtros»
de la barra del pie.

#### Pestañas por persona (`?panel=explore|organize|support|maintain`)

Mismo motor, otras preguntas: cada pestaña es una entrada de `STATS_PANELS`. Las secciones
con `kind` se pintan con su propio componente (`territory`, `gaps`, `coverage`,
`coverageByZone`); sin `kind`, rejilla de gráficas. **Los filtros se conservan al cambiar de
pestaña**: quien mira su provincia como organizadora sigue en ella en "Mantengo datos".

- **Huecos de temática** (`buildTopicGaps`, Organizo): temáticas por debajo de lo esperable en
  la zona filtrada. Esperadas = las de esa temática en España × (zona / España), con los
  demás filtros; sólo entran las que esperarían **al menos una** (si no, en una zona de tres
  comunidades todo sería hueco). Se cuentan las **dedicadas**: una generalista acepta
  cualquier tema, pero no es "la comunidad de Kubernetes de Soria". El listado al pulsar sí
  las incluye (es lo que hace el filtro), y la gráfica lo dice. Sin zona filtrada no se
  calcula nada. Pulsar una temática la filtra y el mapa —que no se cuenta con su propio
  filtro— enseña dónde sí la hay.
- **Masa crítica** (Patrocino) es el mapa + las gráficas de temática y público, cruzadas.
- **En qué es fuerte cada zona** (Patrocino, `kind: "matrix"`, `src/lib/topicMatrix.js`): familia
  de temática × comunidad autónoma. El número es cuántas hay; el color, el cociente frente a lo
  que pesa la familia en España, con los cinco tramos y colores de «frente a la media». Responde
  lo que el mapa de especialización sólo da familia a familia. Por **familias**, no temáticas
  (150 filas sin muestra), y por **comunidad autónoma**, no provincia.
  - Mismos criterios que la especialización: sólo **dedicadas** (con familia y no generalistas),
    sin los filtros de territorio ni temática, y **rayada** la celda que no se compara: zona con
    menos de 10 dedicadas, o donde lo esperable no llega a una comunidad («0 donde tocaría 0,6»
    no es un hueco). Un 0 comparable sí se escribe: es un dato.
  - Las zonas sin ninguna dedicada no son columna (serían una columna vacía): se nombran debajo.
  - Pulsar una celda filtra familia + zona; el listado incluye las generalistas y la nota lo
    dice. Test sobre el dataset real: cada celda es lo que lista ese filtro sin las generalistas.
  - **En la imagen** (`buildInfographicMatrixChart`, sólo en Patrocino y sin comparar): las 8
    familias y 8 zonas con más comunidades (lo filtrado entra siempre), zonas en cabecera girada
    (`rotate` en el elemento de texto), la celda sale del ancho **y del alto** que queda (en el
    apaisado, 8 filas fijas no cabían bajo el titular). El titular es la celda que más se aparta
    por encima con al menos 3 (`describeMatrixInsight`), **entre las que se ven**: con la matriz
    entera nombraba familias que no estaban en la imagen. No se propone de entrada.
  - Es un `<table>` con cabeceras giradas; en móvil se desliza en horizontal y lo dice. Se había
    descartado por el móvil; lo que lo hace viable es que no es la única vía (el mapa y las
    gráficas siguen respondiendo lo mismo en pantalla estrecha).
- **Cobertura** (`buildCoverageRows`, `STATS_COVERAGE_FIELDS`, Mantengo): las comprobaciones
  de descripción, temáticas, público, ámbito y feed son las de `dataCoverage.js`
  (`COVERAGE_CHECKS`); un test sobre el dataset real exige que den lo mismo que
  `coverage.json`/`llms.txt`. Cada campo con filtro de "falta" lista exactamente esas
  comunidades (otro test). Con una zona filtrada, la fila de provincia **no se cruza**: quitar
  el filtro de provincia para contarla daría la cifra de toda España.
- **Por comunidad autónoma** (`buildCoverageByZone`): ordenado por lo que **falta**, no por el
  porcentaje, porque a quien reparte el trabajo le importa dónde hay más por hacer.
- **Mapa de lo que falta** (`buildCoverageByProvince`, `buildCoverageMapClasses`), encima de esa
  lista y con el mismo desplegable de dato (por defecto, la revisión). Por **provincia**, que es
  lo que le toca a cada responsable. El círculo (área) son las que **faltan**, porque es el
  trabajo; el color, qué parte está hecha, en cinco tramos **fijos** de 20 % (calculados sobre los
  datos, el mapa del mes que viene no se compararía con el de hoy). Sin comunidades, gris: no es
  un 0 %. Sin el filtro de provincia, como el resto del territorio; una comunidad con sedes en dos
  provincias cuenta en las dos, y las que no tienen provincia se dicen debajo. Una provincia con
  1 de 1 sale en el tramo más oscuro: es verdad (está hecha), y el círculo casi no se ve.
  No se ofrece en la imagen: esa pestaña no tiene la gráfica de provincias.

#### ¿Cuándo organizo mi conferencia? (Organizo, `kind: "calendar"`)

Responde **cuándo hay más o menos competencia** (público, ponentes, patrocinio), **no "el
mejor mes"**: no hay datos de asistencia, y un agosto vacío lo está por buenas razones. Lo dice
la propia gráfica.

- **Datos del build diario**: `scripts/lib/conference-calendar.js` (puro, con test) lee los
  mismos feeds OTE que la agenda y publica `feeds/conference-calendar.json` (generado,
  gitignorado; no se escribe con `FEEDS_SKIP_AGENDA=1`, y la sección dice que no está). Pedir
  76 feeds desde cada visita sería lento, dependería del CORS de cada dominio y contaría a
  terceros quién mira.
- **Edición** = evento de una comunidad `conference`/`hackathon` (`BIG_EVENT_TYPES`, como
  "Grandes eventos"), desde hace 12 meses. Mismo evento en dos feeds se fusiona como en la
  agenda, y además **mismo día + misma comunidad** (una comunidad publica a veces su
  conferencia en dos feeds con nombres distintos: "TRG26" y "TRGCON 2026").
- **Por mes cuenta conferencias, no ediciones**: la que celebró octubre de 2026 y anuncia
  octubre de 2027 es una en octubre. Cuenta con los filtros del directorio **menos el tipo**
  (la sección ya es de conferencias), con fantasma de la base. Los meses **no son un filtro**
  (el directorio no filtra por fecha): pulsar uno lleva a "comprobar una fecha".
- **Comprobar una fecha** (`findClashes`): lo anunciado a ±7/14 días, y lo celebrado **hace un
  año** por esas fechas que aún no ha anunciado edición (lo probable es que se repita). "Con
  tus filtros" sólo se marca si hay filtros además de la base; si no, lo cumplirían todas.
- **Festivos** de Nager.Date (API pública sin clave, nacionales + autonómicos), leídos **en el
  build**, nunca en el navegador. Se refrescan solos con el build diario: no hay fichero que
  actualizar a mano. Tres estados por año (`holidays.years`): `published`, `forecast` (el año
  siguiente antes de noviembre: el BOE y las comunidades los publican en otoño; heurística por
  fecha, la fuente no lo distingue) y `missing` (no se pudo leer: se avisa en el panel y en el
  log del deploy, porque un año sin datos no es un año sin festivos). **Nunca incluye los
  locales**, y el panel lo dice. Con zona filtrada, nacionales + los de su comunidad autónoma.
- **Dónde caen** (`clashesByProvince`, `buildClashMapClasses`): debajo de la comprobación, un
  mapa con lo anunciado (naranja) y lo de hace un año sin edición anunciada (naranja claro) por
  provincia; el círculo, cuántas. Una conferencia al lado compite más que una en la otra punta, y
  la lista no lo enseña. Los dos naranjas son los de la divergente (pareja validada). Escala de
  círculos contra 8 como mínimo (`CLASH_SIZE_REFERENCE`): en una ventana casi nunca hay más de
  dos por provincia, y con la normal un «1» tapaba la provincia. Sin coincidencias no se pinta;
  las ediciones sin provincia en su feed se dicen debajo.

#### Crear infografía (`src/lib/statsInfographic.js`, `StatsShareImage.jsx`)

El botón dice «Crear infografía», no «Compartir como imagen»: el diálogo es un compositor
(gráficas, orden, tamaño, destino), y «Compartir» hace esperar la hoja de compartir del móvil.
Lleva texto, no sólo icono: en la barra de herramientas, junto a «Comparar grupos», un icono
suelto obliga a adivinar.

Botón en la barra de herramientas. Un diálogo para elegir gráficas (orden y tamaño de cada una), barras por
gráfica (3/5/8), título, mapa, QR y tamaño, con vista previa en vivo, PNG, compartir (Web Share
con fichero, sólo si el navegador lo admite) y copiar enlace.

- **El modal, casi a pantalla completa**, en dos columnas con scroll propio: a la izquierda
  pestañas **Gráficas · Formato · Texto** (bloques y lectura del mapa / destino, tamaño, barras,
  QR y numeración / título y cabecera); a la derecha la vista previa, que cabe entera en el hueco
  (ancho = mín. del hueco y de su alto × proporción, con unidades de contenedor) y las acciones
  debajo. A 1100 px y con un solo scroll, la vista previa se quedaba en 440 px y no se leía.
- **Ver en grande** (`ShareLightbox`): clic en la vista previa → la imagen ajustada a la pantalla
  o a tamaño real, con ← → entre imágenes; Escape cierra sólo esa vista. Al 40 %, los números del
  mapa y los donuts de las sedes no se distinguían, y parecía que la imagen perdía los clusters.
- **Titular automático = cifra + alcance** («33 comunidades tech activas en Málaga, el 8 % de
  España»): el titular dice la conclusión, el subtítulo el alcance, el pie la fuente. El
  porcentaje va en el titular sólo si lo único que recorta es la zona; con más filtros va al
  subtítulo («el 2 % de las 402 de España»): «el 2 % de España» de 10 conferencias se leería como
  el peso de toda la zona. «Activas» sólo si el estado es exactamente activa; si no, el estado va
  al subtítulo. Se reescribe a mano y «↺ Volver al automático» lo recupera.
- **«Cifra destacada»** (apagada de entrada): el número en grande en su fila y el titular nombra
  sólo el tema («Comunidades tech activas en Málaga»). Con el titular automático, la fila repetía
  la cifra. La cabecera **no se puede ocultar**: sin filtros ni total, la imagen se leería como
  «todas las de España».
- **Titular por bloque** (`customHeadline`): un campo en cada tarjeta con el automático como
  placeholder; vacío, vuelve a la conclusión. El nombre de la gráfica sigue encima, pequeño: un
  titular libre sin él no dice qué se mide. Se borra al reabrir el diálogo, como el título.
- **Se recuerdan destino, tamaño (y el «a medida»), barras, QR, numeración y cifra destacada**
  (`src/lib/infographicPrefs.js`, `localStorage`): son de quien publica. Gráficas, orden,
  titulares y lectura del mapa dependen de lo que se mira y se proponen en cada apertura. Lo que
  ya no es una opción (un destino retirado) cae al valor de siempre.
- **Alineación por bloque** (`align`, en los ajustes de cada tarjeta): el mapa abre centrado y
  las gráficas a la izquierda (sus barras ya llenan el ancho; centrado mueve el titular). El mapa,
  la leyenda, el título y las notas de fuente se centran **juntos**: se pinta el grupo al margen,
  se mide su ancho real (`elementRight`) y se desplaza todo (`shiftElements`, los trazados con
  `dx`); las notas van con `anchor: "middle"`. Una atribución a la izquierda bajo un mapa
  centrado se leía como un error. La leyenda mide lo que pide su texto más largo. Donuts y números de las sedes salen de las proporciones del panel escaladas al ancho
  del hueco (`VENUE_PANEL_WIDTH`), y el radio de agrupación sale del donut mínimo: la imagen agrupa
  como la pantalla.

- **Se elige dónde se comparte, no la proporción** (`INFOGRAPHIC_DESTINATIONS`): quien publica
  sabe a qué red va, no qué tamaño usa cada una. Cada destino propone sus tamaños, el primero
  marcado como recomendado, y "A medida" (600–4096 px por lado) cubre lo demás. Las redes cambian
  sus recomendaciones a menudo y el diálogo lo dice: la tabla es un punto de partida.
- **La letra y los márgenes salen de las medidas** (`infographicScale`: raíz del área frente al
  1080×1350, y en los apaisados un poco menos: el alto es lo que escasea), no de una tabla por
  formato, para que uno a medida funcione igual que uno de la lista. Dos columnas a partir de
  1,2:1. **Título y cifra van contenidos** y el pie va en una línea si cabe: son el contexto de
  las gráficas, no el cartel; a 52 y 72 px, un 1200×628 se quedaba con media imagen de cabecera
  y sitio para dos gráficas. Hay test de que en todos los formatos, y en dos a medida
  extremos, cabe una gráfica sin salirse.
- **Orden y tamaño por bloque, no un editor libre.** Pestaña Gráficas en dos grupos
  (`StatsShareBlocks.jsx`): «En la imagen», tarjetas en el orden en que salen, y «Añadir», el
  resto como píldoras de un clic. Antes era una lista de casillas con ↑ ↓ en cada fila, y el orden
  de la lista no era el de la imagen. Se ordena **arrastrando por el asa** con eventos de puntero
  (el drag and drop de HTML no funciona en táctil); el asa es un botón y con el foco ↑ ↓ mueven el
  bloque (y se anuncia la posición), así que el teclado no pierde nada. `reorderAmong` coloca lo
  marcado en sus huecos sin tocar lo demás; añadir pone el bloque al final. Cada bloque es pequeño, normal o
  grande, y en dos columnas puede ir "a todo el ancho" (el mapa no: ya se dimensiona con el alto
  libre, y a lo ancho se queda pequeño y echa todo lo demás). Mover y redimensionar a mano
  rompería lo que sí se garantiza: nada se recorta ni se solapa.
- **Si no cabe en una imagen, se reparte en varias** del mismo formato (`paginateInfographic`),
  con vista previa en carrusel: en Instagram y LinkedIn se publican como carrusel. Se reparte **en
  el orden elegido**: en cuanto un bloque no cabe, ese y los siguientes pasan a la siguiente;
  rellenar huecos con uno posterior rompería el orden. Cada imagen lleva la cabecera entera,
  porque circulan sueltas, y opcionalmente "n/N" en el pie. Al repartir se reserva ya el sitio
  del número: medido sin él, ponerlo podía pasar el pie a dos líneas y dejar fuera la última
  gráfica (hay test). Un bloque que no cabe ni solo en una imagen vacía se quita y se dice en su
  fila. "Descargar" baja todas, una a una con un respiro (hay navegadores que bloquean varias a
  la vez), y "Compartir" las manda juntas.
- **El alto que sobra se reparte entre las gráficas** (`distributeVertically`): huecos iguales
  arriba, entre bloques y abajo, por columna (o como una sola secuencia si hay un bloque a todo
  el ancho). Con **tope por hueco**: en la última imagen de un carrusel, con una gráfica sola,
  estirarla por media imagen la despega de la cabecera; el resto queda abajo. Los trazados del
  mapa se mueven con `dy` (un `translate`), no reescribiendo el `d`. Una gráfica sola en una
  imagen de dos columnas va a todo el ancho: en media imagen dejaba la otra mitad vacía.

- **Se dibuja aparte, no es una captura**: `layoutInfographic` (pura, con test) devuelve rects y
  textos que el componente pinta en un `<svg>`, y el navegador lo pasa a PNG con un canvas. Nada
  sale del navegador. El SVG no lleva imágenes externas: un canvas "manchado" no exporta (por eso
  no hay logos).
- **La imagen circula sin la página al lado**, así que lleva siempre: los filtros en palabras
  (`describeInfographicFilters`: la zona al título, el resto al subtítulo, la base si no es «activas»),
  "N de M en la base", fecha, fuente y licencia, la URL con esos filtros (`buildStatsShareUrl`,
  dominio de producción) y las notas de cada gráfica: sin dato, generalistas y muestra.
- **Las N primeras son las del valor filtrado**, no el orden estable del panel: allí el orden de
  la base sirve para comparar con el fantasma, y en la imagen no hay fantasma.
- **De entrada no se propone** (`defaultInfographicSelection`): una gráfica con muestra
  insuficiente, la del propio filtro (con Málaga filtrada, "Provincias" se cuenta sin ese filtro
  y enseña toda España: en una imagen titulada "en Málaga" desorienta) ni una de una sola barra.
  Si alguien la marca a mano, la del propio filtro lleva una nota que lo dice.
- **Lo que no cabe se quita entero** y el diálogo nombra qué ha quedado fuera. Una gráfica
  recortada en una imagen que circula sola se lee como la gráfica completa.
- El texto se parte midiendo con un canvas en la misma fuente (`INFOGRAPHIC_FONT`); en los tests,
  con una aproximación.
- **El mapa lo pinta ArcGIS para la imagen, no se captura del panel** (`statsMapImage.js`):
  mismas capas y estilos que el panel (`statsMapArcgis.js`, compartido: con dos copias la imagen
  acabaría diciendo otra cosa), con los contornos simplificados a 0,02° (~58 KB) pedidos **sólo
  al marcar "Incluir mapa"**. ArcGIS se descarga también sólo entonces.
  - **Sin pixelado**: un `<arcgis-map>` fuera de pantalla con el tamaño exacto del hueco **en
    píxeles de la imagen** (no de la vista previa), y `takeScreenshot` a ese mismo tamaño. Con
    densidad 2 el navegador pinta el doble y la captura reduce: más fina, nunca ampliada. Una
    captura del mapa del panel saldría a su tamaño en pantalla y habría que ampliarla.
  - Entra como dos `<image>` (península y Canarias) en `data:`, que no "mancha" el canvas al
    exportar. Nada va a un servicio de impresión: todo ocurre en el navegador.
  - **El texto va en vectorial encima** (`layoutInfographicMap`, puro): números de los círculos
    y nombres de Ceuta y Melilla, colocados con la misma proyección (el hueco tiene la proporción
    de la extensión, así que el encuadre es exacto). Un número sólo va dentro si cabe
    (`fitsInCircle`); con una provincia filtrada, sólo el suyo, y encima del círculo si no cabe.
  - La leyenda también es vectorial: clases de la tasa y tres círculos de tamaño, con las
    **mismas paradas** que recibe ArcGIS (viajan en el propio elemento `image`).
  - Una vista WebGL a la vez (cola en `loadStatsMapImage`) y caché por contenido: escribir el
    título no vuelve a pintar el mapa. Al descargar se espera la captura en una copia del SVG.
  - **Abre con la lectura del mapa que se está mirando** en el panel (el estado vive en
    `StatsView`, no en la sección), y se puede cambiar en el diálogo.
  - Las notas del mapa van en **una** línea de fuentes: en el apaisado cada línea es alto que el
    mapa pierde. Sólo se ofrece en los paneles con la gráfica de provincias.
- **El QR va arriba a la derecha**, en el hueco que deja el título, no en el pie: ahí le quitaba
  al apaisado el alto que necesita el mapa. Lleva la misma URL que el pie. `qrcode-generator`
  se carga sólo al marcar la casilla (chunk propio, ~8 KB), y el módulo es un número entero de
  píxeles: con decimales, el antialias raya el código. Comprobado leyendo el PNG exportado con un
  decodificador: un QR que "parece bien" y no se lee es peor que no ponerlo.

#### Cómo cambia y lo anunciado (`src/lib/directoryHistory.js`, `StatsActivity.jsx`)

Dos secciones al final de Explorar ("Cómo cambia" también en Mantengo). **Sin cálculo nuevo en
el build**: leen `feeds/events.json` y `feeds/agenda.json` con el store de Novedades.

- **El historial empieza en el corte** (`DIRECTORY_HISTORY_START`, la migración #437), y la
  gráfica lo dice: antes todo vivía en un único JSON y no se distingue un alta de una
  corrección. `events.json` publica `historySince` (`resolveHistorySince`: el corte, o el inicio
  de la ventana de 18 meses del build cuando lo pase, al día 1 para no cambiar el fichero a
  diario). Quien lea el fichero, si no, toma el primer hecho por el principio.
- **Barras divergentes**: entran (altas, vueltas a activa) a la derecha en azul, salen
  (inactiva, fusión, baja) a la izquierda en naranja, con las semanas vacías. Por semana; con
  más de 26, por mes. La fecha es cuando llegó al directorio: el −26 de una semana es un lote
  de revisión, no 26 comunidades que cerraron esa semana, y la nota lo dice.
- **Filtros sin el de estado**, por `id`: un alta que luego pasó a inactiva sigue siendo un alta.
  Con filtros, **las bajas no cuentan** (ya no están en el directorio para cruzarlas) y se dice
  cuántas. "Ver las N dadas de alta" abre la lista por `id` y sin estado, como las favoritas.
- **Agenda por mes** (`buildAgendaByMonth`): eventos anunciados en los 12 meses siguientes por
  comunidades que cumplen los filtros (alguna de las de su fuente), con fantasma de la base. No
  es un filtro: el directorio no filtra por fecha. Es **lo anunciado**, no lo que habrá, y lo
  cercano siempre sale más lleno: la nota lo dice.

#### `stats.json` (`buildStatsJson`)

`public/data/stats.json`, generado por `generate-llm-artifacts.js` y gitignorado: el panel sin
filtros, sobre las activas. Mismo motor (`buildDirectoryStats`) y **la misma preparación del
registro** que el store (`prepareStatsRecord`: idiomas normalizados, ámbito `unknown`,
derivados); con dos preparaciones, fichero y panel acabarían dando cifras distintas. Un test
comprueba cubo a cubo sobre el dataset real que cada cifra es lo que lista su filtro. Sin fecha,
para que sólo cambie si cambian los datos. Enlazado en `llms.txt`, `docs/DATA.md` y los chips de
ficheros del modal de datos abiertos.

#### Territorio: mapa y por habitante (`StatsTerritory.jsx`, `StatsMap.jsx`, `src/lib/population.js`)

- **Población**: `public/data/population.json`, versionado (52 números al año). Sale del
  **anexo provincial del Real Decreto** de cifras oficiales del Padrón (BOE), y es también la
  tabla código INE ↔ id de provincia. Para actualizarlo: el anexo del decreto nuevo, mismas
  claves; `tests/population.test.js` comprueba las 52, los códigos y que el total cuadre.
  **Caduca** el 31 de diciembre del año siguiente a su `referenceDate` (cuando entra en vigor
  el decreto nuevo): el validador avisa (`validatePopulationFreshness`), nunca bloquea, y el
  panel lo dice junto a la fuente.
- **Por 100.000 habitantes**, no por habitante a secas (todo saldría "0,0…"). Se elige en la
  sección "Dónde", en el desplegable «Medir en» **encima del mapa y en su columna** (a la altura
  del «Ver por» de la gráfica; en botones sobresalía por encima de las dos columnas), y no arriba, porque sólo el territorio tiene con qué dividir. En provincias
  pequeñas una comunidad mueve mucho la tasa, y el panel lo dice.
- **ArcGIS Maps SDK 5.2 y componentes** (`<arcgis-map>`, `<arcgis-legend>`, importados de
  `@arcgis/map-components/components/*`). La 6.0 retira los widgets y la UI programática de
  `MapView`: nada nuevo se escribe así. Los componentes cargan su CSS solos; el `main.css` del
  CDN de la 4.32 se quitó del visor.
- **Capas del cliente, no la publicada.** Los contornos son los mismos simplificados de la
  infografía (`loadProvinceGeometry`, una petición por sesión, IGN vía Esri España): ningún
  tercero nuevo. `src/lib/statsMapLayers.js` (puro, con test) los proyecta a Web Mercator y
  calcula anclas y atributos (`count`, `rate`, `cls`, `selected`): renderizador, etiquetas,
  leyenda y efecto leen campos, sin reescribir Arcade en cada cambio. **Sin mapa base.**
- **Por número, círculos; por habitante, coropleta + círculos en hueco.** Un recuento en
  coropleta hace pesar la superficie (Badajoz parecería más que Madrid). Los círculos son de
  **área** proporcional: la variable de tamaño interpola el diámetro, así que lleva varias
  paradas en raíz cuadrada (`buildSizeStops`), y el mayor mide un 7 % del ancho (en un móvil,
  38 px eran media Castilla). Números dentro sólo en las 8 mayores (`labelThreshold`). Las clases
  de la tasa son las de siempre (`buildChoroplethBreaks`, `formatBreakLabel`).
- **Ceuta y Melilla** son un punto a esta escala: marcador cuadrado con su clase y su nombre.
- **Frente a la media** (tercera lectura, también en la imagen): proporción tasa / media, en
  cinco clases simétricas en escala logarítmica (×0,5, ×0,8, ×1,25, ×2: «la mitad» y «el doble»
  pesan lo mismo), divergente naranja–gris–azul con el **centro en gris** (lo que no se aparta no
  llama la atención; validada con el script de paleta, ΔE ≥ 15). Todo en
  `buildTerritoryMapClasses` (`statsMapColors.js`, puro, compartido panel/imagen, con test).
  - **La media es la de la zona que reparte la gráfica**: España, o las comunidades autónomas
    filtradas, y la leyenda la nombra. Cuenta **comunidades distintas** (total − sin provincia),
    no la suma de barras, y la población **del dominio** (`domainFor`): con filtros además de la
    base, la gráfica trae a cero las provincias del fantasma, y sumarlas hundía la media (salía
    0,2 en Andalucía en vez de 1,0).
  - Las provincias de fuera de la zona no entran en cortes ni media: blancas con borde gris y su
    entrada en la leyenda («Fuera de Andalucía»). Antes se pintaban como cero.
  - El tooltip añade «×1,5 la media de España».
- **Especialización** (cuarta lectura, `src/lib/topicSpecialization.js`, con test): con una
  familia de temática filtrada (`tf`), qué parte de las comunidades con temática de cada
  provincia es de esa familia, frente a esa parte en la zona (cociente de localización). Mismas
  cinco clases y colores que «frente a la media».
  - **La familia se elige junto al mapa** (`FamilyPicker`: un botón «Familias: Datos e IA +2»
    de alto fijo que abre una lista con casillas y recuentos; alterna `tf` como la barra de
    «Familias de temática», y varias cuentan juntas). Eran 18 botones que empujaban el mapa dos
    filas, y luego chips al lado del desplegable: cada familia sumada descuadraba mapa y gráfica. Antes sólo se podía desde esa barra,
    en otra sección, y quien lo probó no llegó: marcar todas las temáticas de una categoría filtra
    `tags`, no `tf`, y comparar grupos tampoco lo pone.
  - **Se descartó «la familia que predomina en cada provincia»**: sólo 8 provincias tienen 10
    o más comunidades con temática, y los márgenes son mínimos (Madrid: datos 17, lenguajes 15).
    Un mapa de colores por ganadora afirmaría diferencias que el dato no sostiene.
  - Cuentan sólo las **dedicadas** (con temática y no generalistas), cada una una vez, con los
    filtros **menos provincia y familia**: con las generalistas, que entran en todas las
    familias, todo saldría «en la media».
  - Por debajo de 10 con temática (`SPECIALIZATION_MIN_SAMPLE`), **rayada** con contorno gris:
    una comunidad movería el peso demasiado. Es la mayoría del mapa, y es lo honesto. El rayado
    de la leyenda de la imagen va en la misma dirección que el `backward-diagonal` de ArcGIS.
- **Encuadre**: el contenedor toma la proporción de la extensión (`mercatorAspect`). Con otra,
  la vista la centraba con franjas vacías y la península salía arriba a la derecha. Canarias va
  abajo a la izquierda, donde no hay nada pintado (Portugal no está en la capa), y acaba antes de
  Huelva (test). La franja de atribución se reserva con `padding`, no con la extensión.
- **Lo filtrado**: contorno oscuro (otra capa con `selected = 1`) y el resto atenuado con
  `featureEffect`.
- **No es un visor**: navegación bloqueada en `view.navigation`. Moverse, ver pins con clusters y
  filtrar por extensión es cosa de la vista de mapa, que se abre desde el raíl («Ver: la lista ·
  el mapa», junto al resultado: son las dos salidas del panel con los mismos filtros). El filtro por extensión
  **no** se trae aquí: un extent es un rectángulo que se come las provincias vecinas.
- **La provincia bajo el puntero se calcula sin `hitTest`** (`findProvinceAt`: primero los
  círculos, luego punto en polígono sobre `toMap`). Con WebGL por software, y en móviles
  modestos, el `hitTest` tardaba segundos. El clic se arma con `pointer-down` + `pointer-up`:
  con la navegación bloqueada la vista no emite `click`.
- **Leyenda propia en HTML** (`StatsMapLegend`, en `StatsMap.jsx`), con las mismas clases y
  paradas que recibe ArcGIS: tres círculos de tamaño, como en la imagen. Va **dentro del mapa,
  abajo a la derecha** (en el mar) mientras es corta (número, sedes); con clases de color, o con
  el mapa por debajo de 500 px, va debajo, en bloques lado a lado. Se dejó la de ArcGIS: debajo,
  en tarjetas, alargaba la figura; dentro, pinta los círculos a tamaño real y tapaba media costa
  mediterránea, sin forma de reducirla.
- **Una gráfica al lado del mapa, con «Ver por: Comunidad autónoma | Provincia»**: apiladas, la
  de provincias quedaba debajo de las 19 comunidades autónomas, lejos del mapa. Abre en
  provincia si hay una filtrada. En escritorio el mapa es `sticky` en su columna: la gráfica es
  más larga y el mapa la acompaña.
- **Las fuentes, en un popover** (botón «Fuentes» sobre el mapa, API Popover nativa): debajo
  eran un párrafo fijo que nadie lee. La población sólo se cita en las lecturas que la usan (por
  habitante y frente a la media); que haya cifras más nuevas sí se dice a la vista. La
  atribución de ArcGIS («IGN · Esri España» y «Powered by Esri») **se queda siempre**: los
  contornos son del IGN (CC BY 4.0) y se pintan en todas las lecturas, y Esri exige la suya.
- El `arcgis-map { height: 40vh }` del visor es global: el panel fija el alto por clase.
- **Sedes por tipo** (quinta lectura; sustituye a la casilla «Mostrar sedes»): las sedes
  (`buildVenuePoints`: las de `buildMapLocations`, sin paraguas) agrupadas por ArcGIS en
  **donuts por tipo**. Los círculos del recuento se ocultan: dos símbolos proporcionales a la vez
  no se leen. Las gráficas siguen en número.
  - **Cuatro grupos en orden fijo** (`VENUE_GROUPS`): Meetup, conferencias y hackathones (juntos,
    como «Grandes eventos»), hacklab y «otros» en gris. Son los tres colores categóricos de las
    barras al 100 %: un cuarto color no es legal en porciones contiguas. «Otros» son 25 sedes de
    tres tipos; con color propio cada uno, serían siete porciones ilegibles.
  - Área proporcional al número de sedes, con las paradas de los círculos un 35 % mayores
    (`venueSizeStops`): con las mismas, sólo cabía el número de Madrid. El número va en el hueco
    y sólo donde cabe (`donutLabelFrom`).
  - En la **imagen**, donuts y números los pinta ArcGIS en la captura (sólo él sabe dónde agrupa;
    a 1:1 no pixelan). La leyenda sí es vectorial, sin leyenda de tamaño.
  - Una sede es un sitio fijo: una comunidad con dos sedes suma dos, y la nota lo dice.
- Al desmontar, ArcGIS rechaza promesas con `AbortError`: se capturan. Lo que queda en la
  consola en desarrollo (doble montaje de StrictMode) también lo da el visor de siempre.

### Comunidades favoritas (`?ids=`)

Quien explora guarda comunidades para contactarlas o seguirlas (issue #602). Lógica pura en
`src/lib/favoriteCommunities.js`, estado en `src/stores/favorites.store.js`.

- **Solo en el navegador** (`localStorage`, clave `directory-favorite-communities`). Sin
  cuentas, y mandarlas fuera sería contarle a un tercero qué le interesa a alguien.
- Por **`id`**, no por slug: el slug cambia al renombrar y el favorito se perdería en silencio.
- La lista se ve con el filtro `id` (clave corta `ids`), que el índice invertido ya cubre. Esa
  URL **es** la copia de seguridad y el enlace para compartir; abrirla filtra pero no toca los
  favoritos de quien la abre. Es una foto: quitar una estrella con la lista abierta no la saca.
- Una lista se abre **sin `status`**: una favorita que pasa a inactiva es justo lo que se
  querría ver. Por eso, con `ids`, `status=active` no se omite de la URL.
- Se guarda desde la **ficha** (estrella junto al cierre). La tarjeta solo **marca** las
  guardadas: una estrella pulsable en cada tarjeta es ruido en la cuadrícula.
- El botón de la cabecera solo aparece con alguna guardada.
- Pendiente en #602: varias listas con nombre y "la ficha cambió desde que la guardaste".

### Autoría de encuentros recurrentes (`organizedBy`)

Una asociación que hace quedadas pequeñas **y además** una conferencia anual con marca propia
(GDG Málaga y el Biznaga Fest; GeeksCAT y la GeeksCAT Conf) son **dos fichas vivas**, no una.
Antes había que elegir, y la que no entraba desaparecía del directorio. Issue #475; toda la
lógica en `src/lib/organizedCommunities.js`.

- No es `parentId` (pertenencia a un paraguas) ni `mergedIntoId` (sucesión: una de las dos
  caras está muerta). Aquí las dos están vivas y la relación es de **autoría**. `parentId`
  sigue significando "capítulo de" en ~105 fichas: estirarlo cambiaría lo que dice
  `ParentFilterBanner` en todas ellas.
- **Es plural y opcional.** Plural porque hay encuentros co-organizados. Opcional porque es
  lo que resuelve el "¿qué va antes, el huevo o la gallina?": CommitConf existe sin un grupo
  que mantenga un canal activo, así que se queda sin `organizedBy`.
- **Solo enumera comunidades del directorio**, y la ficha lo dice en voz alta
  (`communityModal.organizedByNote`). Un encuentro tiene empresas, patrocinadores y apoyo
  institucional que aquí no se listan; sin esa nota, una lista con una sola comunidad se lee
  como "lo organiza solo esta gente". Va en un **tooltip sobre el icono del título**, no como
  párrafo: eran tres líneas de letra pequeña bajo una lista que casi siempre tiene uno o dos
  elementos. El ancla es enfocable y el tooltip responde a `:focus-within`, porque si sólo
  abre con el ratón no existe para quien navega con teclado. Lo mismo vale para `llms.txt` y
  los prompts.
- **La relación se guarda solo en la ficha organizada.** La inversa ("GDG Málaga organiza el
  Biznaga Fest") la deriva `buildOrganizedByMap` en el store, igual que con las fusiones.
- Se admiten **cadenas** (paraguas → comunidad → encuentro): son relaciones distintas y cada
  salto lleva a una ficha viva. Lo que `validateOrganizedByReferences` rechaza es la autoría
  **recíproca**: si A organiza B y B organiza A, ninguna es la autora.
- Los dos lados tienen **ciclo de vida propio** (una asociación dormida que sigue sacando su
  conferencia, o al revés), así que el vínculo se pinta siempre, con el estado del otro lado.
  Mismo criterio que en las fusiones: quien llega por un enlace tiene que poder seguir.
- **Ficha propia solo con marca propia + canales propios.** La edición ("Biznaga Fest 2026")
  nunca: eso es un evento y vive en OTE / eventos.wiki. Un evento anual sin nombre propio se
  queda como canal `eventsUrl` de la comunidad. Es la línea que evita que el directorio se
  convierta en un catálogo de eventos.
- Si el encuentro **no tiene canales propios**, no se copian los de quien lo organiza: una URL
  en dos fichas se valida dos veces y al archivarla hay que acordarse de los dos sitios. La
  ficha muestra el CTA para añadir el canal que falte y el enlace a los canales de la
  organizadora.
- La IA del formulario **no rellena este campo** (ni `parentId`, ni `mergedIntoId`): un id solo
  significa algo dentro de este dataset, así que un modelo que lo rellena está adivinando.
- **El aviso de duplicados ofrece el atajo para enlazarlo**, en los dos (nombre y URL). Un
  parecido muchas veces no es un duplicado sino autoría: "Gen AI Summit EU" salta contra
  "Gen AI Community" porque la organizadora comparte dominio con el encuentro. Sin el atajo, lo
  único que ofrece el aviso es irse a editar la otra ficha —que no es lo que hay que hacer— y
  el vínculo se queda sin poner. Sólo aparece en los tipos donde la autoría se espera
  (`resolveOrganizedByFieldState`): en un meetup, "la organiza" se rellena con el paraguas, que
  es `parentId`.
- El relleno de las conferencias ya publicadas es **manual**, caso a caso. Un vínculo de
  autoría equivocado es peor que ninguno, así que no hay script de matching por nombre.

El campo **no es "de conferencias"**, aunque hoy las cinco fichas que lo usan lo sean: el
formulario decide cómo presentarlo con `resolveOrganizedByFieldState`
(`ORGANIZED_BY_EXPECTED_TYPES`). En una conferencia la pregunta va a la vista con su ejemplo
al lado; en un meetup, un hacklab o una meta-comunidad queda **plegado tras un enlace**, y se
abre solo si la ficha ya declara organizadoras. Un campo abierto pidiendo "comunidades
organizadoras" en una ficha de meetup se rellena con el paraguas (que es `parentId`) o con los
patrocinadores (que no están en el directorio), y un vínculo de autoría equivocado es peor que
ninguno. El ejemplo vive en el propio formulario y no solo en la ayuda emergente: una ayuda
que hay que abrir no la lee quien está rellenando deprisa.

Queda abierto en #477 el tipo para hackathones, jams y datatones: hoy están repartidos entre
`conference` y `tech-meetup`, y ninguno de los dos es verdad. La convención de tipos en
general se revisa en #63.

### A una comunidad inactiva no se le pide logo ni URL

`requiresBranding` en `scripts/validate-community-data.js`: con `status: "inactive"` no se
avisa de que falten `thumbnailUrl` ni `communityUrl`, ni se exigen en una propuesta nueva.

No hay nadie a quien pedírselos, y su ficha existe para que quien busque el grupo sepa que ya
no organiza nada. Eran **95 de las 119 advertencias** de cada validación: un aviso que nadie va
a atender esconde los que sí. `unknown` sigue avisando —ahí la comunidad puede estar viva— y
`merged` también, porque su ficha es el camino hacia la comunidad viva.

### Comunidades sin logo

La tarjeta pinta las iniciales de la comunidad. Antes el hueco se rellenaba con una imagen
traída de `bulma.io`: la cuadrícula dependía de un tercero para pintarse —y de paso le
contaba quién la estaba mirando— a cambio de un rectángulo gris.

El sustituto cubre además el caso que faltaba: una imagen **renombrada o borrada** salía como
icono roto, porque sólo se caía al relleno si el campo venía vacío.

El sustituto vive en `src/components/CommunityLogo.jsx` (iniciales en `src/lib/communityInitials.js`), compartido con la vista de Novedades.

`src/components/Card.jsx` no lo importa nadie y conserva dos hotlinks más a `bulma.io`; si se
borra, se van con él.

### Ámbito geográfico (`geographicScope`)

Territorio al que la comunidad da servicio (issue #402). **No** es lo mismo que `locations`:
una comunidad puede celebrar sus eventos en Madrid y dar apoyo a nivel nacional (Women4TT).

- El campo es **opcional** en los ficheros fuente: las 600+ fichas anteriores no lo traen y
  la validación solo lo rechaza si viene con un valor no canónico.
- El store rellena `geographicScope: "unknown"` al cargar los datos; sin ese default el
  filtro del sidebar no podría ofrecer "Desconocido".
- Filtro en URL: clave corta `gs` (`?gs=national,regional`).

### Un desplegable que asoma por abajo saca una barra de scroll

Los desplegables del modal van en `position: absolute` dentro del cuerpo, que tiene
`overflow-y: auto`. Uno que asoma por debajo **alarga el contenido del contenedor**, así que
pulsar el botón hace aparecer una barra de scroll que no estaba. Lo que asoma por arriba no la
crea. Toda la decisión en `src/lib/dropdownPlacement.js` (`shouldDropUp`, pura y con test; el
hook `useDropUp` sólo mide).

- **No basta con "¿se sale?"**: se vuelca sólo si **arriba hay más sitio**. Si no, se cambia un
  panel recortado por otro, y encima se tapa el botón.
- Lo usan el desplegable del calendario y los de canales; `shouldDropUp` se escribió como
  función pura precisamente porque el fallo que importa no da error, da una barra de scroll que
  aparece al pulsar.
- El de **compartir** no lo necesita: vive al pie de la ficha y ya abre hacia arriba por CSS.
- `findScrollParent` busca el contenedor real en vez de fijar `.community-modal-body`: el mismo
  desplegable puede acabar en otro sitio, y un selector fijo fallaría en silencio (devolvería
  `null` y nunca volcaría).
- **Esto no lo detecta ningún test de unidad ni se ve en una captura del elemento**: hay que
  medir `scrollHeight` del contenedor antes y después de abrir.

### El orden de la ficha responde a preguntas, no al modelo de datos

Esto es un directorio **de comunidades**: quien abre una ficha viene a entender qué es esa
comunidad, de qué trata y si puede acercarse. La agenda de eventos es un extra que tienen 108
de 670 fichas, así que **no va arriba**. El orden es: qué es → de qué va → dónde encontrarlos
→ eventos → relaciones → colaborar.

**Lo que decidió la forma fue la ficha vacía, no la llena.** La puntuación mediana de una
ficha activa (tags + público + canales + apertura) es **4**; el p90 es 14; y **165 de las 413
activas no tienen ni descripción ni temáticas**. La ficha que parece cargada está en el
percentil 99. Un rediseño que sólo mejore esa arregla el caso raro.

- De ahí las **filas etiqueta/valor** (`.community-modal-about`) en vez de una sección por
  campo: una fila que falta no deja encabezado huérfano. Con secciones, el 40% del directorio
  enseñaba títulos sin contenido. Temáticas, público y `openTo` van juntos porque responden la
  misma pregunta.
- De ahí también que **el hueco se nombre** (`resolveFichaGaps`, `shouldAnnounceFichaGaps`):
  antes, una ficha sin descripción era una cabecera y dos botones. Va **en el sitio del texto
  que falta**, sustituyendo al "sin descripción breve todavía" en vez de sumarse a él —
  apilados decían lo mismo dos veces, y bajo el aviso de ficha pendiente de revisar eran tres
  párrafos seguidos pidiendo ayuda antes de enseñar nada. Y sin recuadro ámbar: un segundo
  bloque de alerta ahí convierte el arranque en una pila de avisos.
- El aviso **no salta por `openTo` a secas** (lo tienen 13 fichas de 670): sólo si falta la
  descripción o toda la clasificación. Un aviso que sale casi siempre deja de leerse.
- **La identidad va en prosa** (`resolveIdentityParts`): "Conferencia · presencial · ámbito
  nacional (España) · en Tenerife · en español". Los badges siguen ahí —son el control de
  filtrado y quitarlos cambiaría lo que se puede hacer desde la ficha—, lo que se añade es la
  lectura. La minúscula se aplica **sólo a la inicial** (`lowerFirst`): bajar la cadena entera
  deja "nacional (españa)".
- Como la frase ya dice el ámbito, la línea de presencia se queda **sólo con la invitación**
  ("si estás en otra zona, puedes escribir a la organización"), que es lo único que no está en
  ningún badge.
- **La cabecera no repite sus propios badges** (`resolveHeaderPresenceLine`, función pura con
  test). Con una sola sede, "Encuentros presenciales en Oviedo/Gijón" decía lo que ya dicen los
  badges; con **varias** la frase sí trabaja, porque los badges las pintan sueltas y la frase
  las enumera de corrido.
- **Quién representa a la comunidad en Community Builders no es autoría de la ficha.** La
  sección se queda (ver de un vistazo si hay representante es justo para lo que está el dato, y
  su CTA recluta en las que no lo tienen), pero no se escribe "mantenida por": el dato dice que
  hay alguien del programa, activo o pasado, no quién escribió la ficha.
- **No se usaron pestañas.** La ficha mediana cabe en 0,6 pantallas: no sobra información,
  sobraban encabezados del mismo peso (eran 8, uno cada 76 px; ahora 4-6 según la ficha).
  Repartir cuatro chips en tres pestañas obliga a adivinar dónde está lo que buscas, y rompe
  Ctrl+F, el traductor del navegador y el enlace compartido. Las pestañas de `OpenDataModal`
  funcionan porque separan **por persona**; aquí hay una persona mirando una comunidad.

#### Todo lo de eventos, en la sección de eventos

El grupo "Eventos" de la lista de canales quedaba como un eco de la sección que tiene justo
encima. Con feed, ese grupo se pinta **dentro** de la sección ("Publican su agenda en"); sin
feed se queda en "Enlaces", que es donde tiene que estar para las 186 fichas activas que
publican eventos sin feed.

- **El canal `ote` no se pinta ahí**: la sección ya nombra y enlaza el feed en su cabecera. En
  **56 de las 95** fichas con feed ese grupo era *sólo* el propio feed, o sea un botón que
  repetía la línea de encima. Si al quitarlo el grupo queda vacío, no se pinta nada.
- `renderUrlGroup` es una función con nombre, no el cuerpo de un `.map()`, porque el mismo
  grupo se pinta en dos sitios según la ficha. Duplicar ese bloque era garantizar que los dos
  acabaran distintos.

#### La sección de eventos: procedencia en el título, acciones sólo si hay evento

- La atribución y el formato van **en la línea del título** ("Próximos eventos vía
  eventos.wiki, con OTE"), no en un pie. Qué es OTE lo cuenta un **tooltip sobre un enlace**
  —no un `abbr`, que no recibe foco— con subrayado punteado, así que el acrónimo explica y
  lleva a la especificación sin gastar una línea.
- **El enlace al feed desaparece**: ya está en el desplegable de canales de la propia ficha.
  Repetirlo era un enlace más de vocabulario interno en la zona de más tráfico.
- **Cada destino recibe el dato en el campo que tiene.** El `.ics` emite propiedades de
  verdad (`LOCATION`, `GEO`, `STATUS`, `URL`, `CATEGORIES`, `LAST-MODIFIED`, y
  `X-OTE-ORGANIZER` / `X-OTE-CFP-URL` fuera del vocabulario de RFC 5545, como el conversor:
  `ORGANIZER` exige un correo que el feed no da). La plantilla de Google tiene **cuatro
  parámetros** —`text`, `dates`, `location`, `details`— y nada más, así que la URL del evento
  y el CFP van **dentro de los detalles** (`buildEventDetailsText`, pura y con test): era un
  bug, porque con descripción el enlace al evento no llegaba a Google por ninguna vía. En el
  `.ics` esos enlaces **no** se repiten en el texto: ya son propiedades pinchables.
  - `STATUS` sólo si el feed lo declara: iCalendar tiene tres estados y OTE seis, y un
    `CONFIRMED` de oficio afirmaría en el calendario de alguien algo que nadie ha dicho.
    `tentative`/`postponed` → `TENTATIVE`; `rescheduled` → `CONFIRMED`, porque su fecha ya es
    la nueva.
  - `LOCATION` cae a la dirección (`locality, region, country`) cuando no hay sede, y sólo
    después a la URL en línea: antes, un evento presencial con ciudad pero sin sede llegaba
    al calendario sin sitio ninguno.
  - Las etiquetas del feed van a `CATEGORIES` **tal cual**: mapearlas a `tags.json` es lo que
    el directorio hace con sus comunidades, no con los eventos de nadie.
  - Las etiquetas de los detalles (`oteEvents.details.*`) las pasa la ficha: `eventCalendar.js`
    es lógica pura y no conoce i18next.
- **Lo que se añade al calendario va en el idioma en que se está leyendo el directorio.**
  OTE separa los dos ejes igual que `shortDescriptionI18n`: el documento declara su
  `textLanguage` y publica traducciones en `translations[tag]`. `src/lib/oteText.js`
  (`resolveOteText`, pura y con test) resuelve **campo a campo**, no por evento: la spec
  permite traducir la descripción y dejar el nombre tal cual —una marca propia no se
  traduce—, así que un idioma por evento mentiría en la mitad de los casos. El tag se
  empareja exacto y luego por idioma (`en-GB` sirve a quien lee en `en`): rechazarlo por la
  región dejaría sin usar una traducción publicada.
  - El idioma **viaja con el valor**, y el ICS lo emite como `LANGUAGE` de RFC 5545. Es el
    caso que justifica todo: un campo sin traducir entra en una cita que el resto del
    calendario lee en otro idioma, y sin marca el lector de pantalla lo pronuncia mal. Sin
    `textLanguage` no se emite nada: adivinarlo es peor.
  - El **UID lleva el nombre canónico**. Con el traducido, el mismo evento añadido desde
    `/es/` y desde `/en/` serían dos citas distintas en el calendario de la misma persona.
  - La agenda entera la traduce el conversor con `&lang=<locale>`
    (`convert.opentechevents.org`), que hace lo mismo: usa lo que el feed traduzca y deja el
    resto en su idioma. Ese `lang` viaja **dentro** de la URL `webcal:`, así que también
    llega al `cid` de Google.
- **Añadir al calendario** (`src/lib/eventCalendar.js`) es lo que quiere quien acaba de leer
  una fecha, y es lo que OTE promete al mapear sobre iCalendar: la conversión traduce, no
  inventa. Se genera **en el navegador**; un conversor externo haría lo mismo a cambio de
  saber qué evento le interesa a quien está mirando la ficha.
- **El panel vuelca hacia arriba cuando no cabe debajo** (`src/lib/dropdownPlacement.js`,
  compartido con los desplegables de canales). Ver abajo.
- Es **un botón con las dos preguntas dentro**: "este evento" y "toda la agenda de X".
  Sueltas serían cuatro enlaces en una línea, y mezcladas se confunden: suscribirse a la
  agenda entera por querer apuntar una fecha es un efecto que nadie espera. Se abre **al
  clic**, no al pasar el ratón —es el mismo control que los grupos de canales, y en una
  pantalla táctil no hay ratón que pasar.
- Dos destinos por ámbito, porque ninguno vale para todos: el `.ics` es un callejón en el
  móvil (hay navegadores que lo abren como texto y ahí se acaba) y el enlace de Google no
  sirve a quien no usa Google.
- **Toda la agenda no se ofrece en crudo.** Un feed OTE es JSON y ningún calendario lo lee,
  así que lo que se da son enlaces que importan y **mantienen sincronizada** la agenda. El
  feed tampoco declara una alternativa en `.ics` —la spec 0.x no tiene dónde—, de modo que
  **no se puede deducir** de la URL del JSON: inventar `feed.json` → `feed.ics` da un 404 en
  cuanto la comunidad no sigue esa convención. Lo convierte `convert.opentechevents.org`,
  que es de quien define el formato. El esquema `webcal:` es lo que dispara el alta de
  suscripción en Apple y Outlook; con `https` se descargaría un fichero suelto y la agenda
  quedaría congelada en el día que se bajó.
- **El `cid` de Google también lleva la URL `webcal:`**, no la `https:`. La conversión viaja
  en un parámetro (`?feed=…`), y con `https` el router de Google corta el `cid` en ese
  segundo `?` aunque vaya escapado: la suscripción falla. Con `webcal:` lo reconoce como
  suscripción y lo respeta entero.
- Esa conversión es un tercero, pero **sólo cuando alguien pulsa**: es navegación, no una
  carga pasiva en cada ficha con feed.
- En Google, el fin de un evento **de todo el día es exclusivo**: del 16 al 17 se escribe
  `20261016/20261018`, o la segunda jornada desaparece del calendario de quien lo añada. Y
  exige las dos fechas, así que sin fin se repite el inicio (duración cero, lo mismo que dice
  el ICS al omitir `DTEND`). Nunca se manda `ctz`: sobre una hora flotante la reinterpretaría
  en una zona que el feed nunca declaró.
- **El widget `<ote-subscribe>` se descartó**: hace lo que hace el grupo "toda la agenda"
  del desplegable, pero como Web Component cargado con un `<script>` de otro dominio en cada
  ficha con feed. Eso es lo mismo que ya se quitó con el hotlink a `bulma.io`: depender de un
  tercero para pintar, y de paso contarle quién está mirando. Sus destinos se construyen aquí
  y se visitan al pulsar.
- **El evento va en una sola línea que envuelve** por sus juntas: nombre, cuándo, dónde y la
  convocatoria si sigue abierta. Apilado en tres bloques ocupaba el triple para decir lo
  mismo, y dejaba el nombre —lo que identifica el evento— debajo de la fecha.
- Las horas OTE son **hora local del evento**, así que se resuelven a UTC con la zona del
  feed vía `Intl`, en **dos pasadas** (en el cambio de hora la primera estimación cae al otro
  lado del salto). Emitir `TZID` sin `VTIMEZONE` lo toleran Google y Apple, pero cuando no, la
  cita aparece a otra hora, y una hora mal en el calendario de alguien es peor que no ofrecer
  el botón. Sin zona declarada la hora se queda **flotante**, que es lo que el feed dice al
  no declararla; un día suelto es `VALUE=DATE`.
- **Sin `DTEND` cuando el feed no lo trae.** Inventar dos horas de duración es inventar un
  dato: el calendario diría que la quedada acaba a una hora que nadie ha anunciado.
- La `DESCRIPTION` viaja **entera y tal cual**, aunque los feeds la escriban en Markdown y el
  calendario lo enseñe en crudo: es el texto de la comunidad, y recortarlo pierde en silencio
  lo que escribió. Convertir Markdown a texto plano sería una dependencia para un caso que no
  la justifica.

### Eventos vía OTE y eventos.wiki

El directorio no almacena eventos (issues #57, #349): si la comunidad tiene un canal de kind `ote`,
`CommunityModal` pide ese feed [Open Tech Events](https://opentechevents.org/) al abrir la
ficha y muestra los próximos eventos (o el último celebrado).

- La atribución se deriva del **dominio que sirve el feed** (`feed.url` y, si falta, la URL
  del propio feed): un feed OTE puede estar alojado en eventos.wiki, en GitHub Pages o en la
  web de la comunidad.
- **Una ficha puede declarar varios feeds `ote`, y el que se enseña lo decide el contenido**
  (`selectActiveFeedIndex`, función pura con test). DevBcn tiene la agenda de su organización
  en eventos.wiki —que se regenera a diario y **viene vacía**— y, aparte, el feed de su
  edición de 2027 con el CFP abierto; quedarse con el primero dejaba la sección diciendo "no
  hay eventos" con el otro al lado. El criterio **no es `updatedAt`**: ahí ganaría el vacío,
  que es el que se regenera cada día. Gana el primero con algo **por venir**; si ninguno, el
  primero con algo celebrado; si ninguno, el primero que cargó, para que la atribución y los
  enlaces sigan existiendo.
  - Se piden **todos a la vez** con `allSettled`: un feed caído no puede llevarse por delante
    al que sí responde, que es justo el caso que esto cubre.
  - El selector va **en el flujo y a la vista**, no colgando del "vía …". Como desplegable
    tenía los dos fallos a la vez: el cuerpo del modal recorta lo que se sale, así que el
    panel aparecía cortado en pantalla estrecha, y hasta abrirlo nada decía que hubiera otra
    agenda. Ahora hay una línea ("Eventos de esta comunidad en 2 fuentes") con **todos** los
    feeds que cargaron, cada uno con su dominio y cuántos eventos trae — eso es lo que
    responde si merece la pena cambiar — y el activo marcado con relleno **y** icono, no sólo
    con color.
  - Habla de **fuentes**, no de lo que la comunidad publica: un feed puede mantenerlo un
    directorio por iniciativa propia (eventos.wiki recopila), y "esta comunidad publica dos
    agendas" le atribuiría algo que a lo mejor no ha hecho.
  - Se enumera también el que se está enseñando: un selector que sólo lista "los otros"
    obliga a deducir cuál está activo.
  - Se pinta en los tres estados (con evento, vacío y error), porque es justo cuando el feed
    que manda no trae nada cuando hace falta saltar al otro. La elección a mano manda sobre
    la automática.
  - La **suscripción es la del feed que se está mostrando**, no la de todos: es la agenda que
    la persona tiene delante.
  - El formulario edita **un campo por feed** (`resolveOteFieldsState`), con "añadir otro"
    sólo cuando ya hay uno. El validador no avisa de dos entradas `ote` sin etiqueta —a
    diferencia del resto de kinds repetidos— porque ese canal **no se pinta** como enlace en
    ninguna parte: no hay dos chips que se lean igual.
- La sección enlaza al [lector de OTE](https://reader.opentechevents.org/) (`?subscribe=<feed>`):
  muestra todo lo que publique el evento (C4P, precios, ponentes), no solo lo que cabe en la ficha.
- No todos los dominios sirven CORS, y **un redirect sin cabeceras CORS también rompe el
  fetch** aunque el destino sí las traiga: guarda siempre la URL canónica del feed
  (`communitybuilders.dev/events/feed.json`, no el `github.io` que redirige). Si aun así
  falla, la sección se queda en el enlace al feed; nunca rompe la ficha.
- **Que el feed traiga eventos o no es cosa de la comunidad, no del directorio.** Aquí solo se
  lee. Por eso `llms.txt`, los prompts y `docs/DATA.md` dicen que el feed es el sitio **donde
  se puede comprobar** la actividad, y no que tenerlo la demuestre: con la redacción anterior
  ("lo único que evidencia actividad real"), un modelo deducía "tiene feed, luego está viva".
  Lo que hay que leer son las fechas de dentro.
- El feed se declara en el formulario desde **su propia tarjeta** (`OteSection.jsx`), con el
  campo de la URL dentro. Antes fue un bloque fijo en medio de la edición de los canales
  —argumentario, cuatro vías técnicas y cinco enlaces, un muro para quien venía a corregir
  una URL— y después un gancho de una línea debajo de "Añadir canal". Las dos versiones
  fallaban igual: prosa colgando de una zona de controles, sin nada a lo que anclarse, y con
  la acción a tres clics (volver arriba, añadir canal, encontrar "OTE" en el desplegable).
  **El campo tiene que vivir donde se explica qué es**, porque el acrónimo no le dice nada a
  nadie: por eso el título habla de "vuestra agenda de eventos" y OTE va entre paréntesis.
- La tarjeta se pinta **siempre, con dos caras** (`resolveOteFieldState`, función pura con
  test): sin feed invita y enseña cómo crearlo; con feed enseña el que hay y enlaza al lector
  de OTE, sin argumentario, que ahí no es más que ruido. "Con feed" es que la URL no esté
  vacía: mientras se teclea, la cara de "ya publicáis" prometería un feed que aún no existe.
- El feed se sigue guardando como **un canal más de `urls`** con `kind: "ote"`; la tarjeta
  edita esa fila. Por eso esa fila **no se pinta además en la lista de canales** y
  `URL_KIND_PICKER_OPTIONS` la quita del desplegable de plataformas: un campo con dos sitios
  donde editarlo acaba con dos valores distintos. El `kind` sigue vivo en el catálogo, en el
  alta asistida y en lo que llega de un issue — lo que se quitó es la entrada del desplegable.
  Vaciar el campo **quita la fila**: dejarla sin URL la devolvería a la lista como una fila
  vacía sin plataforma.
- Dentro del modal, la vía fácil (eventos.wiki) va suelta y las demás plegadas, porque es lo
  único que la mayoría necesita leer; para el resto está el botón que abre el FAB en
  "¿Necesito ayuda?" (`openSupportFab("help")`).
- Lo primero del modal es **la analogía** ("el hijo de RSS, iCalendar y schema.org/Event, pero
  para comunidades técnicas"), destacada y sola: es lo que hace entender OTE sin leer la
  especificación, y todo lo que viene detrás (6 campos obligatorios de más de 100, quién lo lee,
  la exportación a ICS y RSS) solo se entiende sabiendo ya de qué hablamos.
- `scripts/match-eventos-wiki.js` empareja los organizadores de
  `https://eventos.wiki/events.json` con las comunidades por nombre y rellena
  los canales `eventosWiki` + `ote`. Por defecto solo aplica matches exactos; los parciales
  ("Codemotion" vs "Codemotion Madrid") se listan para revisión humana y requieren
  `--include-fuzzy`. Nunca reintroduce un canal archivado.

### Superficie para LLMs y agentes

`scripts/generate-llm-artifacts.js` genera en cada build cinco artefactos gitignorados:
`public/llms.txt`, `public/llms-full.txt`, `public/data/communities.csv`,
`public/data/schema.json` y `public/sitemap.xml`. `public/robots.txt` sí está versionado
(es estático) y permite el rastreo a todos los crawlers, los de IA incluidos, pidiendo
atribución y remitiendo a los ficheros canónicos en vez de a la SPA.

Están en inglés a propósito: es la convención de `llms.txt` y lo que mejor interpretan los
modelos. Los datos de cada comunidad se emiten en su idioma.

**Al añadir un campo al modelo de datos, documentarlo en `buildSchema()`.** Un campo que no
está en `schema.json` es un campo que un agente va a interpretar adivinando. Si el campo
cambia cómo se lee un registro (como `matchesAllTags`, que significa "encaja con todo" pese a
traer un array vacío), explicarlo además en la sección "How to read a community record" de
`buildLlmsIndex()`.

El JSON-LD (`Dataset` + `WebSite`) vive **estático en `index.html`**, no inyectado por React:
la app renderiza en cliente y un crawler que no ejecuta JS no vería un bloque inyectado.

La pestaña "Organizo una comunidad" presenta sus cuatro pasos en un **stepper**, de uno en
uno: son cuatro párrafos densos y apilados se leían como un muro, así que nadie llegaba al
cuarto (el feed de eventos), que es justo el que más cuesta explicar.

El equivalente para personas es `src/components/OpenDataModal/`, abierto desde el botón
"Datos abiertos + IA" de la cabecera. Si cambian las reglas de interpretación del dataset,
cambian en cuatro sitios: `buildLlmsIndex()`, el bloque de instrucciones de
`AgentInstructions` (pestaña "Construyo con los datos"), `openData.prompts.rules` en los dos
locales y `docs/DATA.md`.

**`llms.txt` es ASCII puro a propósito.** GitHub Pages sirve los `.txt` sin `charset`, y el
navegador los decodifica con la codificación local: un `—` se lee "â€”". Como el índice es
prosa en inglés, el arreglo es no usar tipografía fuera de ASCII (hay test). En
`llms-full.txt` los acentos de los nombres son inevitables, así que abre con BOM.

El índice **declara la cobertura de cada campo flojo** (`tags`, `targetAudience`,
`geographicScope`, el canal `ote`, `humanValidated`), calculada en cada build. Sin ese dato, un
modelo lee un campo vacío como "esta comunidad no trata de eso" y la descarta en silencio,
cuando lo que pasa es que nadie lo ha rellenado.

### Feeds de novedades (`scripts/generate-feeds.js`)

Atom en `public/feeds/<locale>/all.xml` y por `region/`, `province/`, `type/` y
`community/<id>.xml`, más los mismos hechos en `public/feeds/events.json` (issue #350).
Generados en `npm run build`, gitignorados. La clasificación es pura, en
`scripts/lib/community-events.js`, con test. **Las rutas salen sólo de `feedPath`**
(`src/lib/spainRegions.js`), que usan el generador, la guía y el OPML.

- **Hechos, no commits**: alta, paso a inactiva, fusión, vuelta a activa y baja. Una edición
  sin cambio de estado no es novedad: los lotes de etiquetado tocan 100+ fichas. El paso a
  `unknown` tampoco se anuncia (dice "no sabemos"), ni el alta de una ficha que ya nace
  inactiva o fusionada (memoria histórica, no algo a lo que acercarse).
- **Sale del git**, porque el directorio no guarda cuándo pasó nada. Se recorre la
  **primera línea de padres** de `HEAD` con `--diff-merges=first-parent`: la fecha es cuando
  llegó a master. Por eso depende del `fetch-depth: 0` de `deploy.yml`; en un clon
  superficial el feed sale corto, no roto.
- Un alta **no** es un fichero nuevo a secas: la migración #437 creó 600+ con un id que ya
  existía en el bundle del padre (`parentHasId`). Un renombrado (mismo id sale y entra) no es
  ni alta ni baja. Una baja solo lo es si queda en `data/deleted-communities/`, como en el
  changelog. Las altas nacen con `id: null`; el id se recoge del commit de asignación.
- El **id de entrada** lleva el slug de cuando ocurrió y el commit: no cambia si la comunidad
  se renombra después. Un lector que ve otro id la enseña repetida.
- La entrada se pinta con la ficha **actual** si sigue (más completa, y su slug resuelve).
- La zona sale de **todas** las sedes (`src/lib/spainRegions.js`). Lo que no tiene sede (online,
  paraguas) solo va al feed general: por provincia saldría vacío casi siempre, y replicar
  una comunidad nacional en 19 feeds es lo mismo que replicar pins en el mapa.
- `<updated>` es la fecha del último hecho, nunca la del build: el fichero solo cambia si
  hay algo nuevo. Los ids de zona van en la URL de alguien suscrito: **no se renombran**.
- Textos en `feeds.*` de los locales; el pie enlaza el del locale (`footer.feedPath`) e
  `index.html` declara los dos con `<link rel="alternate">` estático, porque un lector que
  autodescubre no ejecuta JS.
- Para personas, el sitio es "Qué puedes hacer aquí" → Descubrir comunidades → "Entérate de
  las novedades" (`FeedPicker`): zona + URL + copiar, **sin enlace para abrir**, porque un
  feed en el navegador es XML en crudo. La URL es la de producción (`regionFeedUrl`): se pega
  en un lector que no entra en tu `localhost`. El pie está oculto en móvil, así que no basta.
  Para quien construye, el chip "Novedades" de `DataFiles`.
- **Se publican también los feeds vacíos** (las 52 provincias, las ~690 comunidades): quien
  está en Soria se suscribe hoy y le llega la primera novedad cuando la haya. Un 404 lo
  borraría del lector. Las comunidades dadas de baja conservan el suyo con la entrada de baja.
- `events.json` no lleva idioma ni texto redactado: es lo que leen los bots y las
  integraciones (#603 Telegram, #604 digest a WhatsApp vía Matrix), con los campos para
  filtrar (provincias, zonas, tipo, temáticas), no la ficha entera.
- **Agenda y CFP** (`scripts/lib/ote-agenda.js`, puro): el build lee los feeds OTE de las
  comunidades (`allSettled`, 10 s por feed, de 8 en 8) y publica `agenda/` (general, zona y
  provincia) y `cfp/` (general y zona). Qué está por venir y qué CFP sigue abierto lo deciden
  las funciones de la ficha (`oteEvents.js`), para que agenda y ficha no se contradigan.
  `deploy.yml` reconstruye **a diario** (`schedule`, en el mismo workflow por el grupo
  `pages`). `FEEDS_SKIP_AGENDA=1` la omite en local; sin ella no se escribe ningún feed de
  agenda, en vez de uno vacío.
  - El mismo evento llega por dos feeds que no se enlazan (eventos.wiki y el de la
    conferencia, con ids, URLs y nombres distintos): se fusiona por `id`/`sameAs`/URL y, si
    no, por **mismo día y todas las palabras de un nombre en el otro** (`isSameEventByName`).
    Gana la versión que trae CFP.
  - **`published` sale de la agenda ya desplegada** (`readPreviousAgendaDates`): eventos.wiki
    no fecha sus eventos y regenera el `updatedAt` del documento a diario, y con esa fecha el
    lector vería toda la agenda "nueva" cada mañana. Lo que no estaba se fecha con el build.
  - La zona de un evento es la de su dirección; sin dirección (online), la de las sedes de la
    comunidad; presencial fuera de España, ninguna.
- **Autodescubrimiento contextual** (`src/lib/feedAutodiscovery.js`, `useFeedAutodiscovery`):
  `index.html` declara estáticos los generales es/en (para lo que lee el HTML sin JS), y en el
  navegador se sustituyen por los del idioma que se lee + la ficha abierta (su feed, su
  provincia principal, la agenda de su zona) + el tipo si hay uno solo filtrado. Con sólo los
  dos estáticos, una extensión ofrecía "Novedades" y "What's new" y ningún otro feed.
  - La extensión **RSS Subscription de Google** dice "El feed no es válido" en cuanto la SPA
    cambia la URL (`?view=map`, filtros, `/` → `/es/`): guarda la URL al cargar y el popup la
    compara con la actual. No es el feed; no tiene arreglo desde la página. Feedly y similares
    leen el `head` en vivo.
- **Botón "Seguir" de la ficha** (`FollowCommunityButton.jsx`, `resolveFollowOptions`): RSS
  junto a la estrella; abre un panel con su feed del directorio y cada agenda OTE como RSS,
  con copiar. Un panel aunque haya una opción (copiar sin avisar parece no hacer nada), icono
  RSS y no campana (no hay notificaciones). El **calendario no se repite**: el panel lleva un
  atajo a la sección de eventos, que es donde viven esos destinos. Escape cierra el panel y
  no la ficha (`preventDefault` del `cancel` del `<dialog>`). El panel es `FollowPanel.jsx`,
  compartido con el de la barra de resultados.
- **"Seguir esta búsqueda"** (`SearchFollowButton.jsx`, `src/lib/searchFeeds.js`): en la barra
  de resultados, **sólo** si lo que se mira tiene feed: un tipo filtrado, o en el mapa la zona
  de los **pins visibles** (una provincia si caen todos en ella, su comunidad autónoma si caen
  en varias de la misma, nada si cruzan comunidades). Del extent no: es un rectángulo y se
  come las provincias vecinas. Cada opción nombra lo que sigue ("Novedades en Málaga"), y con
  más filtros (temáticas, público…) o zona + tipo a la vez el panel avisa de que el feed es
  más amplio que la búsqueda (`isBroader`): no hay feeds cruzados.
- **Favoritas → OPML** (`src/lib/feedSubscriptions.js`, botón en el chip de `?ids=` de la
  barra de resultados): por comunidad, su feed en el directorio y, si publica feed OTE, su
  agenda como RSS del conversor de OTE. Se genera en el navegador; nada sale de él.

### Vista de Novedades (`?view=news`, issue #605)

Lo que cambia, en un sitio: el directorio (`feeds/events.json`), las agendas de las
comunidades (`feeds/agenda.json`) y los canales para enterarse. Lógica pura en
`src/lib/newsView.js`, datos en `src/stores/news.store.js`, vista en `src/components/NewsView/`.

- **"Novedades", no "Eventos"**: una pestaña de eventos se lee como un calendario, y el
  directorio no da de alta eventos. La agenda es una agregación y lo dice en su primera línea.
- **La fuente pesa lo mismo que el nombre** del evento ("Vía la agenda de X · dominio"), y su
  acción es "Seguir fuente" (RSS y calendario vía el conversor de OTE, sólo al pulsar). La
  agenda agregada va al final, en segundo plano: llega con hasta un día de retraso.
- `agenda.json` es una foto del build diario: la vista **vuelve a filtrar** lo terminado y los
  CFP vencidos con `isUpcomingEvent`, que vive en `oteEvents.js` y es la misma que usa el
  build (test). `formatEventWhen/Where` también viven allí; por eso `agenda.json` conserva la
  forma OTE de `location`.
- "Quién tiene su agenda en abierto" no dice "quién la publica": un feed puede mantenerlo
  eventos.wiki por su cuenta (mismo criterio que el selector de fuentes de la ficha).
- La línea de actividad (`ActivityLine`, compartida con el botón de la cabecera) **no enuncia
  ceros**: "0 comunidades nuevas" hace que la web parezca parada. "Esta semana" son altas de
  los últimos 7 días y eventos que **empiezan** en los próximos 7: la fecha de aparición en la
  agenda depende de cuándo se leyó el feed, no de la comunidad.
- La cabecera pide los dos JSON en `requestIdleCallback`, para no competir con el listado.
- **La cabecera fija no puede crecer.** El "hace X" junto a "Novedades" sólo se ve desde
  1440 px (y en el menú móvil); entre 1024 y 1440, con los botones en línea, pasaba el título
  a dos líneas. Por debajo hay un punto si hay novedades esta semana. Título y subtítulo van
  en una línea con elipsis, con un ancho mínimo para que la elipsis no se coma la marca, y
  entre 1024 y 1279 px "Mis favoritas" y "Mejorar el directorio" quedan en sólo icono.
- **Salida a la vista**: migas "← Directorio / Novedades" sobre el título, y el botón
  "Novedades" activo (`aria-pressed`) también vuelve. En esta vista **no hay buscador**: no
  filtraba nada y ocupaba la segunda franja fija.
- **Cabecera en dos lados**: título + "actualizado hace X" (metadato en gris, no píldora) +
  una frase a la izquierda; a la derecha, atajos a las secciones con recuento (fechas clave,
  próximos eventos, fuentes, canales). Eran cuatro filas apiladas con media pantalla vacía. La
  hora sale una vez: con la vista activa, el botón de la barra no la repite. El atajo a
  "Fuentes" abre el `<details>`, que en móvil va plegado.
- La barra superior usa **un estilo de botón** más el activo; la guía solo conserva el icono
  en azul. Con el fondo tintado de antes eran tres pesos y ninguno parecía el importante.
- Telegram (#603) y WhatsApp (#604) salen como "Próximamente" hasta que existan.
- **Diseño**: arriba la tira horizontal de "Lo último" (con logos: es lo que hace notar
  movimiento); debajo, la agenda en la columna ancha y una lateral con fuentes, agendas en
  abierto y canales. Son **dos bloques flex independientes**, no filas de un grid: con
  `grid-row: span`, la altura de una columna dejaba huecos en la otra.
- **Calendario antes que RSS.** Lo que hace casi todo el mundo es apuntar un evento o meter la
  agenda en su calendario, no abrir un lector. Por eso los menús son **los de la ficha**
  (`src/components/EventCalendar/EventCalendarMenus.jsx`: `AddEventToCalendar` y
  `FollowAgendaMenu`), compartidos con `OteEvents.jsx`: cada evento lleva "Añadir este evento"
  (Google, `.ics`) y cada fuente "Suscribirse" (Google, webcal, y RSS y lector al final). Dos
  copias de esos menús acaban ofreciendo cosas distintas para el mismo feed.
  - `agenda.json` lleva lo que el calendario necesita (descripción y su traducción, zona
    horaria, organizadores, etiquetas) y el CFP **tal cual lo publica el feed** en
    `cfpDetails`: `cfp` es el estado ya resuelto. `toOteEvent` devuelve la forma OTE que lee
    `eventCalendar.js`.
- **Fuentes por comunidad, no por feed** (`groupSourcesByCommunity`). BilboStack salía dos veces
  (su web y eventos.wiki) y quien se suscribía a las dos veía cada evento repetido. Se
  recomienda el feed que más eventos trae y los otros se nombran en el menú, avisando de que
  suscribirse a varios duplica. Los feeds de la ficha que no aportan eventos (el build fusionó
  el mismo evento de dos feeds) también se nombran. Sólo entran comunidades del directorio: los
  agregadores externos (TechConf, Sarao…) no son una fuente de aquí. "Fuentes" va plegado en
  móvil.
- **Fechas clave** (`collectKeyDates`, `id="fechas-clave"`): cierre y apertura de CFP, fin de
  tarifas (`offers[].closesAt`) y CFP abiertos sin fecha, **ordenados por la fecha del hito**,
  no por la del evento: un CFP que cierra mañana para un evento de marzo quedaba enterrado.
  Orden de grupos: Cierra CFP, CFP abierto, Fin de entradas, Abre CFP — primero lo que se
  puede hacer ya, y en dos columnas quedan emparejados los largos y los cortos. Grupos y colores son los de las infografías que se publican en redes (Cierra CFP ámbar, Abre
  CFP turquesa, fin de entradas coral, CFP abierto violeta), porque esta vista es su destino:
  `?view=news&tipo=grandes#fechas-clave`. El ancla se resuelve cuando hay datos.
- **El nombre de un evento abre la ficha**, no la web (`EventName`): quien lee "Fechas clave"
  casi nunca conoce el evento, y la ficha responde de qué va con el mismo formato para todos;
  además se abre encima y al cerrarla se sigue en la vista. La web va aparte, "Web del evento"
  con icono de salida, junto al resto de enlaces externos. No se pregunta a dónde ir: un menú
  así es un clic más en la acción más común. Sin comunidad en el directorio, el nombre lleva a
  la web con su icono. El logo también abre la ficha. En la agenda, la comunidad de la línea de
  fuente pasa a texto (era un segundo enlace al mismo sitio), salvo las co-organizadoras; en
  fechas clave **no se pinta**: la dicen el logo y casi siempre el propio nombre ("DevBcn 2027"
  / DevBcn), y repetida en cada tarjeta era ruido. Ahí la fecha del evento va en su línea,
  antes del lugar: al final de un texto que envuelve se perdía.
  - La ficha se abre **en ese evento**: `openCommunityModal(id, { focusEvent })` en `App.jsx`,
    atado a la ficha pedida, y `locateFocusedEvent` (`oteEvents.js`, pura y con test) elige el
    feed que lo trae —buscando también en los otros de la ficha, porque el build se quedó con
    una de las copias— y la posición del carrusel. Mismo evento por `id`/`sameAs` o mismo día
    y misma URL o nombre, **nunca por parecido**: resaltar otro evento es peor que no resaltar.
    Se aplica una vez, con todos los feeds cargados; si no aparece, se lleva igual a la sección.
- **"Grandes eventos"** (`?tipo=grandes`, `isBigEvent`): eventos de comunidades de tipo
  `conference` o `hackathon`. Se mira el tipo de la comunidad del directorio porque OTE no
  clasifica así los eventos. Filtra fechas clave, agenda, fuentes y recuentos de zona. `App.jsx`
  conserva `tipo` y el hash al reescribir la URL.
- **Recurrentes en una fila** (`collapseRecurringEvents`): mismo nombre **exacto** y misma
  fuente ("También 29 ene, 23 feb y 3 más"). Exacto a propósito: "BilboStack 2027" y
  "Bilbostack 2027 — La Previa" son dos eventos.
- El bloque de fecha tiene **ancho fijo**: con "27–29" crecía y cada fila empezaba en otro sitio.
  Un rango que cruza de mes se dice en la línea ("hasta el 2 mar").
- Los logos se buscan en el store por `id` (los JSON no los llevan) y los pinta
  `CommunityLogo`, el mismo componente que usa la tarjeta: iniciales si no hay imagen o no carga.
  `.news-view` lleva `min-width: 0`: es hijo de un flex y la tira lo estiraba a 1.200 px en móvil.

### Transparencia: cuánto de esto lo ha mirado una persona

Solo 77 de las 446 comunidades activas están revisadas (17%). Ese número, presentado
como nota de fiabilidad, hunde la confianza de quien acaba de llegar; presentado como trabajo en
curso, recluta.

**La métrica que se publica es la de activas, no la del dataset entero** (que sería 89 de 657,
un 13%): repasar una comunidad que ya no organiza nada no mejora lo que alguien consulta hoy, y
medir sobre el total castiga el esfuerzo sin que sirva de nada. `coverage.json` trae los dos
recuentos; la web usa el de `active`. Por eso el CTA fija `status=active` junto al filtro de
revisión: si el listado al que llevas no coincide con el número que la persona acaba de leer,
el número sobra.

**El origen se cuenta en este orden, y no es decorativo**: las comunidades las añadió gente una
a una, y lo que puso el proceso semiautomático fue el **etiquetado mínimo** encima (temáticas,
enlaces, estado). Contado al revés —"las fichas las recopiló un proceso automático"— un dataset
humano con etiquetado asistido se lee como un dataset generado por IA, que es exactamente la
duda que esta superficie viene a resolver. Lo mismo vale para el aviso de la ficha: lo que está
sin revisar es el etiquetado, no la existencia de la comunidad.

De ahí cómo está montado:

- El cálculo vive **una sola vez** en `src/lib/dataCoverage.js`, y lo consumen las dos
  superficies: el store (`useDataCoverage`) para la web y `generate-llm-artifacts.js` para los
  recuentos de `llms.txt` y para `public/data/coverage.json` (generado, gitignorado). Con dos
  cálculos, lo que lee un modelo y lo que ve una persona se contradicen, y entonces la cifra
  de transparencia es justo lo que nadie se cree.
- La explicación del método vive en el popover "Sobre el proyecto"
  (`src/components/DataTransparency/`), con la versión larga en `docs/DATA.md`. El popover
  **no** es enlazable ni indexable: si algún día hace falta que un crawler o una cita apunten
  ahí, el bloque se mueve a una vista propia.
- El bloque **colapsa, pero el número no**: la barra y "89 de 657" se ven siempre; lo que se
  guarda detrás del desplegable es el proceso y los botones. Si el 13% se esconde, nadie abre
  el desplegable y la transparencia deja de existir.
- La llamada principal es **repasar una comunidad** (`?s=active&hv=false`), no "ver solo las
  revisadas": 369 pendientes son una deuda, y "con que cada persona repase una" las vuelve un
  reparto. Lleva el coste real (cinco minutos) porque sin él la petición es indefinida.
- En la interfaz se habla de **comunidades**, no de "fichas": quien llega busca comunidades, y
  "ficha" es vocabulario de quien mantiene el dataset.
- El estado vacío de la lista (`src/components/EmptyResults.jsx`) tiene tres variantes, y la que
  decide es una función pura con test (`src/lib/emptyResults.js`). La que justifica el módulo es
  **"pedí pendientes y no hay ninguna"**: eso es haber terminado la zona, y con el mensaje
  genérico se leería como una búsqueda fallida. Antes de esto la lista no tenía estado vacío
  ninguno: cuadrícula vacía y debajo el CTA de añadir comunidad, que ahí se lee como "está roto".
- Lo que falta está en el **issue #463**, y el progreso por zona de ahí **no necesita faceta de
  provincia**: el mapa ya filtra por extent y el foco ya viaja en la URL (`?view=map&m=...`), así
  que el deep link por zona se construye hoy. El mapa enfoca; los recuentos salen de
  `inferProvinceIdFromText` en build time, porque un extent es un rectángulo y se come las
  provincias vecinas.
- Lo de que el código se programó con ayuda de IA va en **una línea, al final**. Arriba, hace
  que se lea el directorio entero como salida de un modelo.
- El aviso por ficha va **arriba del cuerpo del modal**, no colgando del título "Colaborar"
  (donde se leía como una advertencia sobre colaborar), y **no** se marca en la tarjeta ni en
  el mapa: lo llevarían 570 de 657 y la cuadrícula pasaría a ser un campo de alertas.
- Se dice "pendiente de revisar", nunca "sin verificar" ni "generado por IA" a secas: lo que
  hay detrás es scraping más mapeo de catálogo, y una ficha sin revisar no es una ficha falsa.
- El filtro es `humanValidated` en el sidebar, clave corta `hv` (`?hv=false` = lo que queda por
  revisar, que es la lista de trabajo de un responsable provincial). Funciona sin tocar el
  índice invertido porque el campo ya es un booleano del registro. Los switches **llevan el
  recuento en la etiqueta**: con un 17%, activarlo vacía el directorio y sin el número parece
  que la web se ha roto. Ese recuento se calcula **sobre los filtros activos menos el de
  revisión**, no sobre el dataset entero: con el default `status=active`, un "(568)" medido
  sobre el total no cuadra con los 369 resultados que salen al pulsarlo.

### Las pestañas del modal van por persona

`attend` · `organizers` · `found` · `build`. Antes mezclaban dos ejes —tres pestañas por
herramienta (chatbot, código, agentes) y una por persona— y obligaban a quien llega a
decidir si es una herramienta o una persona. "Construyo con los datos" fusiona código y
agentes porque ahí persona y herramienta son la misma cosa.

- Los chips de ficheros viven **dentro** de esa pestaña, no sobre las pestañas: para quien
  busca una comunidad eran nueve enlaces técnicos ocupando el primer pantallazo.
- En móvil caen los **iconos**, no las etiquetas: "una semilla" no se lee como "quiero
  montar una comunidad". Con el eje de herramienta el icono bastaba; con el de persona, no.
- Los prompts se declaran por pestaña (`ATTEND_PROMPTS`, `ORGANIZER_PROMPTS`,
  `FOUND_PROMPTS`, `BUILD_PROMPTS`) y viven todos en `openData.prompts.*`, plano: mover uno
  de pestaña es mover una cadena de una constante a otra.

### Alta asistida por IA (`src/lib/aiAssist.js`)

El formulario ofrece abrir Claude o ChatGPT con un prompt preparado (`claude.ai/new?q=` /
`chatgpt.com/?q=`) y aceptar de vuelta el JSON que devuelvan. No hay clave de API ni llamada
desde el servidor: el directorio es estático y la IA la pone quien la usa.

- El prompt **enlaza** `schema.json`, `tags.json` y `audience.json` en vez de incrustarlos:
  166 tags no caben en una query string, y así el modelo trabaja contra la versión vigente.
- **El JSON que devuelve la IA trae `urls` como lista**, porque es lo que dice `schema.json`
  desde #478 y es lo que el prompt le manda leer. El parser sólo aceptaba el objeto por clave
  del formato antiguo, así que la respuesta correcta se caía **entera y en silencio**: la ficha
  llegaba al formulario sin ni un canal. `parseAssistUrls` acepta las dos formas, conserva el
  `label` (es lo único que distingue dos canales del mismo `kind`) y avisa de los `kind` que no
  existen en vez de tirar la URL.
- **El prompt arranca con todos los canales de la ficha, no con uno.** El panel los sembraba con
  `Object.values(draft.urls)`, que sobre la lista de filas devuelve los objetos enteros, y
  `normalizeAssistUrls` los descarta por no ser cadenas: editar una ficha con ocho canales abría
  el chat con la URL principal y nada más. Van por `toUrlEntries`, como todo lo que lee `urls`.
  Y se vuelven a sembrar cuando el borrador llega (en una edición no está listo al montar), pero
  sólo lo que no se haya sembrado nunca: una fila que alguien quita no puede reaparecer sola.
- `parseAssistedCommunityJson` no se fía de lo que llega del portapapeles: extrae el objeto
  aunque venga en una valla ```json o con texto alrededor, filtra a las claves conocidas,
  descarta valores fuera de los enums y tags o claves de `urls` que no existan, y devuelve
  avisos en vez de romper. Nunca acepta `id` ni `humanValidated` de la IA.
- Acepta **varias URLs**: la web dice de qué va la comunidad, la plataforma de eventos si
  sigue viva, el repositorio qué publican. El prompt las lista todas y pide cruzarlas.
- Al aplicar, solo se pisan las claves que trae la propuesta: lo que la persona ya escribió a
  mano no se pierde.
- Si añades un campo al modelo, añádelo a `STRING_FIELDS`, `ARRAY_FIELDS` o `ENUM_VALUES` o
  la IA no podrá rellenarlo.

### Invitación a contribuir (`src/components/AddCommunityCTA/`)

Hay un único panel (`AddCommunityCTAPanel`). Se retiró la tira superior porque repetía
la búsqueda que ya ofrece el buscador y el propio panel.

- **«Añadir una comunidad» es la acción principal**, con botón azul. «Buscar mi comunidad»
  es un botón secundario de borde azul, del mismo ancho. Se conserva ese nombre porque
  el control primero localiza una ficha; no inicia directamente su revisión. En escritorio
  se apilan y alinean a la derecha, cerca de «Ahora no».
- El panel usa **24 fichas como referencia**, completando la fila real antes de intercalarse
  (`resolveCtaPanelPlacement`). Se leen las columnas calculadas del grid y un
  `ResizeObserver` recalcula ante cambios del ancho disponible, además del resize de
  ventana. Con 13 columnas se inserta después de 26 fichas; con 14, después de 28. Si no
  quedan más fichas después de esa fila, va al final. Siempre hay un solo panel.
- El texto explica el uso de los datos por buscadores, asistentes y personas. «Estos datos
  son abiertos» va en negrita. Los datos incompletos o desactualizados **pueden** impedir
  aparecer en búsquedas; no se afirma que lo hagan siempre.
- `resolveAddCommunityCTAVariant` conserva tres variantes. En el recorrido filtrado se
  explica que una ficha puede existir sin las etiquetas necesarias para aparecer en ese
  recorte, sin añadir otra acción de búsqueda dentro del párrafo. A quien ya está viendo
  pendientes no se le ofrece volver a filtrarlas.
- «Ahora no» silencia el panel **30 días** (`isCtaDismissed`), usando
  `directory-add-community-cta-dismissed`. La cabecera permite reabrirlo. La antigua
  clave de cierre de la tira deja de usarse; su valor guardado no afecta al panel.
  `createDismissStore(key)` mantiene el fallback si localStorage está bloqueado. El `true`
  sin fecha de la versión antigua caduca, porque aquel cierre no fue sobre esta pieza.

### Botón flotante (`src/components/SupportFab/`)

Lo primero que hace el panel es **preguntar**: "¿Necesito ayuda?" o "¿Quiero ayudar?". Son
dos conversaciones distintas, y mezclarlas obligaba a que una fuera el titular y la otra se
leyera como letra pequeña. Las claves van en `support.help.*` y `support.give.*`; Escape
vuelve a la pregunta antes de cerrar el panel.

- **Necesito ayuda**: el soporte de siempre (Telegram, alta/edición de ficha, GitHub, lista
  de correo, Linktree).
- **Quiero ayudar**: apoyo a la iniciativa, y ahí la vía preferente es **hablar** — cada
  persona puede ayudar en algo distinto y eso no se resuelve con una lista de enlaces. Por
  eso la llamada principal es escribir por Telegram, y difundir / revisar tu ficha /
  GitHub van debajo como "si prefieres ir directo".

Todo el "cómo colaborar" vive en la vista **Quiero ayudar**, incluido el llamamiento a
responsables provinciales y la guía CONTRIBUTING: antes estaba repartido entre el popover
"Sobre el proyecto" de la cabecera y el FAB. El popover solo conserva el botón que abre el
FAB en esa vista, vía `openSupportFab("give")` (`src/lib/supportFab.js`). Es un evento de
`window` a propósito: cabecera y FAB son hermanos colgando de `App`, y la alternativa era
bajar el estado por props a través de todo `Heading` para algo que solo necesitan los dos
extremos.

"¿Te parece útil?" abre con dos acciones concretas: **dar una estrella al repo** en GitHub
(que no estaba en ninguna parte) y guardar el directorio en favoritos (que era media frase
dentro de un párrafo). Lo segundo **no se puede disparar desde JS** —ningún navegador deja
añadir un favorito por código—, así que lo único que cabe es enseñar el atajo.

`TELEGRAM_GROUP_URL` en `SupportFab.jsx` es el **único** sitio donde va la URL del grupo.
Con valor, hablar por Telegram es la llamada principal de las dos vistas; vacío, el panel
cae a los canales que quedan sin enlazar a ninguna parte. La pestaña "Organizo una
comunidad" del modal de datos repite la misma URL: si cambia el grupo, son **dos**
constantes.

Los enlaces de compartir salen de `src/lib/shareLinks.js`, compartidos con el popover "Sobre
el proyecto" de la cabecera: dos copias del mismo intent se desincronizan en el primer cambio
de texto.

`useSupportNudge.js` llama la atención sobre el botón: rebote corto, tooltip y un clic
sintetizado con WebAudio (sin fichero). Una sola vez por persona (`localStorage`), nunca con
un modal abierto, y sin rebote si el sistema pide movimiento reducido. El sonido se abandona
en silencio si el navegador tiene el audio bloqueado por falta de gesto previo: es un extra,
no el mensaje: `unlockNudgeAudio` abre el `AudioContext` en el primer gesto (clic, tecla o
toque), que es la única ventana en la que el navegador lo permite. Si el aviso llega antes de
cualquier gesto, no suena.

**El aviso espera a que el directorio haya servido para algo** (`resolveNudgeTrigger`, función
pura con test): abrir una ficha o cualquier diálogo, usar la búsqueda o los filtros, o leer más
de una pantalla. Pedir apoyo a alguien que acaba de llegar es pedir antes de haber dado nada.
Hay un suelo de 7 s y un techo de 60 s: quien lleva un minuto leyendo sin tocar nada también
está usando el directorio, así que se le avisa igual.

**El scroll no descarta el aviso**, y si la persona está desplazándose cuando toca mostrarlo,
espera a que la página se quede quieta (`resolveNudgeDelay`). Aparecer y desaparecer en mitad
de un scroll es el peor momento: nadie mira esa esquina mientras se desplaza, y el aviso se
gasta sin que lo vea.

El botón es un círculo con el icono de conversación, sin etiqueta: el mensaje lo lleva el
tooltip del aviso. Eso hace que el anillo blanco y el fondo azul marino sean lo **único**
que lo separa de la cuadrícula de logos de la vista de lista; si cambia el color, hay que
comprobarlo sobre la lista, no sobre fondo blanco.

Los prompts del modal viven en los locales, no en el componente, y `tests/openDataPrompts.test.js`
los vigila: deben **preguntar** a la persona (perfil, zona, disponibilidad) en vez de dejar un
`[rellena aquí]`. Un hueco que alguien tiene que rellenar a mano es un prompt que no se usa.

Las trampas del dataset (`archivedUrls`, `matchesAllTags`, `geographicScope`, `lastReviewed`,
`humanValidated`) están **una sola vez**, en `openData.prompts.rules`, y cada prompt la
interpola con `{{rules}}`. Repetida en cada prompt se desincronizaba al primer cambio.

**Un prompt no puede prometer lo que el dataset no guarda.** No hay campo que diga quién
busca voluntariado, quién está abierto a colaborar ni quién acoge grupos nuevos: los prompts
que van de eso lo dicen en voz alta y piden el canal para preguntarlo (hay test). Y
`lastReviewed` **no mide actividad**: es la fecha de la última revisión de la ficha, y la
mayoría no se ha vuelto a mirar desde que se añadió.

### «Lo acepto» y «por dónde se solicita» son dos campos

`openTo` dice **qué** acepta una comunidad; los canales `cfp` y `collaborate` de `urls` dicen
**por dónde se solicita**. Marcar "aceptamos voluntariado" sin lo segundo es una promesa sin
puerta, y le pasa a la mitad del directorio: **219 de las 414 activas** no publican ni correo
ni grupo de chat, así que lo único que queda es un DM de Instagram. Toda la lógica pura en
`src/lib/communityOpenTo.js` (`OPEN_TO_CHANNEL_KIND`, `resolveOpenToChannelGaps`,
`hasOpenToContactGap`), con test.

- **Son dos canales, no siete.** Lo que separa `speakers` del resto no es tener plataformas
  (Sessionize, saraos): es que es un **trámite** —propuesta asíncrona, con plazo y
  selección—, mientras que sumarse como voluntaria o a coorganizar es una conversación, y una
  conversación no tiene URL de solicitud: tiene un canal. Los otros cinco comparten
  `collaborate` porque comparten destino: quien publica cómo participar no hace cinco
  páginas, hace una. Siete kinds serían siete campos opcionales que no rellena nadie.
- **`cfp` es la puerta permanente, no la convocatoria de una edición.** El CFP de una edición
  concreta ya lo publica el feed OTE con su plazo, y `resolveCfpState` **oculta el cerrado**
  justamente para no mandar a nadie a un plazo vencido. Una URL de edición en `urls` se
  queda caducada sin que nadie se entere. Es la misma línea que separa "Biznaga Fest"
  (ficha) de "Biznaga Fest 2026" (evento), y está escrita en el `hintKey`, en el prompt del
  alta asistida y en `schema.json`, porque es justo lo que alguien va a rellenar mal.
- **Ninguno de los dos se infiere por dominio ni por path.** Un `forms.gle` puede ser
  cualquier cosa y un `/participa` en el dominio propio no es un contrato. Lo que los
  identifica es que alguien lo haya dicho. `collaborate` es además el kind que más fácilmente
  se come al canal `web`: su hint dice "no vuestra web".
- **En el formulario es sugerencia, nunca validación.** Hay comunidades que aceptan ponentes
  sin formulario: se habla por Telegram. Bloquear el envío las empuja a **desmarcar la
  casilla**, y eso es peor que el enlace que falta, porque `openTo` vacío significa "sin
  información", no rechazo. El aviso va dentro del `fieldset` de `openTo` —la prosa vive donde
  se toma la decisión, la lección de `OteSection`— y es **uno**, agrupado por canal: un aviso
  por casilla, en un fieldset de siete, se lee como un formulario que regaña.
- **El aviso no lleva input propio**, al contrario que la tarjeta del feed: su botón crea la
  fila en la lista de canales y le lleva el foco. `cfp` y `collaborate` **se quedan** en el
  desplegable de plataformas (a diferencia de `ote`, que salió) porque alguien los rellenará
  desde la lista sin haber tocado `openTo`; dos inputs sobre la misma fila acaban con dos
  valores. La fila recién creada con la URL vacía **ya calla el aviso**: seguir dando la lata
  mientras se teclea es dar la lata por haber hecho caso.
- **El aviso de ponentes cambia de texto según a quién se le hace** (`resolveCfpPromptKey`).
  Con feed OTE se nombran las dos posibilidades en vez de adivinar: no se puede decidir
  leyéndolo —el formulario no debe depender de la red, y un feed puede no traer ningún `cfp`—.
  Y en una **conferencia sin feed** se nombran igual, porque ahí la convocatoria casi siempre
  se abre por edición: con la pregunta genérica ("¿tenéis un sitio donde se proponen
  charlas?") la respuesta honesta es que sí, y lo que se acaba pegando en `cfp` es el CFP de
  la edición en curso, que caduca sin que nadie se entere. Ese aviso lleva **las dos salidas**:
  añadir el enlace permanente, o ir a la tarjeta del feed (no crea fila: ahí hay que leer qué
  es OTE antes de pegar nada).
- **Los badges de «Abierta a» siguen filtrando**, como los otros siete del modal; el canal
  sale **aparte**, debajo (`resolveOpenToChannelLinks`). No se cambió la acción del badge por
  tres motivos: el canal falta en casi todas las fichas y un badge que a veces navega y a
  veces filtra **sin diferencia visual** es impredecible; los cinco "quiero sumarme"
  comparten `collaborate`, así que un enlace por badge llevaría tres veces a la misma URL; y
  los siete badges del modal filtran. El desplegable que pregunta "¿filtrar o informarte?"
  también se descartó: es el mismo "dos clics para llegar al mismo sitio" que ya quitó
  `resolveUrlGroupDisplay`, y encima obliga a desambiguar algo que nadie sabía que era
  ambiguo. Lo que sí era un fallo: el badge de `openTo` era **el único** cuyo `title` no
  decía que el clic filtra (y cierra la ficha) — ahora dice las dos cosas, porque "Sedes" a
  secas tampoco se entiende sin su descripción.
- **Una comunidad puede publicar una puerta por cosa, y entonces salen las dos.** `collaborate`
  es un kind para los cinco "quiero sumarme" porque quien publica cómo participar hace una
  página, no cinco; pero Gen AI Summit EU tiene una para colaboradores y otra para patrocinio,
  y dos entradas del mismo kind sin nada que las nombre se pintan las dos "Cómo participar"
  llevando a sitios distintos. Lo que se añadió es **`purpose`**: un id del vocabulario de
  `openTo` (`COLLABORATE_PURPOSES`, los seis menos `speakers`, que ya tiene `cfp`) que dice de
  qué puerta es esa página. `COLLABORATE_VARIANTS` son las opciones del desplegable que lo
  ponen.
- **`purpose` es un id y no un `label` porque el texto libre no se traduce.** Guardar
  "Patrocinio" dejaba esa palabra en castellano dentro de `/en/` para siempre, que es el mismo
  problema que resolvió `shortDescriptionI18n` en la descripción. `label` sigue siendo el
  nombre propio ("DevFest Zaragoza") y **manda sobre `purpose`** si alguien escribe uno; por
  eso escribir texto libre en la fila **borra** el `purpose`: dos respuestas a la misma
  pregunta acaban contradiciéndose.
- **Tampoco son seis kinds.** Separarlos haría que `resolveOpenToChannelGaps` pidiese un
  enlace por casilla marcada, que es justo el formulario que regaña que esto evita. El dato
  sigue siendo `kind: "collaborate"`, con `purpose` como matiz, y el validador lo rechaza en
  cualquier otro kind: ahí no se pinta, así que sería un dato muerto.
- `resolveOpenToChannelLinks` enlaza **un destino por puerta**, y sigue dejando **uno solo sin
  nombrar por kind**: ahí no hay nada que leer que los distinga.
- **Pintar el enlace en dos sitios no choca con "un campo, un sitio"**: esa regla es sobre
  **editar** (dos inputs acaban con dos valores). Para pintar ya hay precedente: la URL
  principal es el enlace principal **y** entra en el grupo "Comunidad".
- **La ficha lo dice en voz alta** cuando hay `openTo` y ni canal, ni correo, ni chat
  (`hasOpenToContactGap`): mismo criterio que `resolveMissingLocationReason` con
  `locations: []`. Las redes sociales **no** cuentan como contacto: un DM es por donde se
  acaba preguntando, no una puerta que alguien haya abierto; contarlo haría que el aviso no
  saltara nunca y el hueco seguiría invisible.

### `urls` son pares, no una lista fija de plataformas

Forma y valores en `schema.json`; la lógica, en `src/lib/communityUrls.js`. Aquí solo lo que
no se deduce de ninguno de los dos.

**Por qué.** `eventsUrl` era una clave única y en los GDG ya estaba ocupada por el Meetup, así
que no había dónde decir "y además organizan este encuentro anual, aquí". Eso dejó nueve
DevFest sin sitio al cerrar #475.

- **El `kind` se omite cuando el dominio lo delata**, así que una entrada sin `kind` no es una
  entrada sin clasificar. Consecuencia para quien consuma los datos: **un canal se localiza
  por su URL, no sólo por su `kind`**.
- **Una inferencia que falta no da error, da un canal con cara de enlace suelto**: se pinta con
  su dominio, fuera del grupo que le toca, y en el formulario hay que escribir a mano lo que el
  dominio ya decía. Es lo que pasó al dar de alta esLibre con Matrix, GitLab y `floss.social`,
  los tres sin reconocer. Mastodon es el caso raro: no es un dominio sino una red de
  instancias, así que se reconocen **las conocidas** y la convención `mastodon.*` / `mstdn.*`
  (`MASTODON_HOSTS`), y en una instancia con dominio propio el `kind` sigue viajando explícito.
  Matrix entra por `matrix.to`, `matrix.org` y `element.io`; un servidor propio, no.
- **El mismo `kind` puede repetirse**, y entonces `label` es lo que distingue una entrada de
  otra. Es el caso que motivó el cambio, no una excepción.
- Meetup, Eventbrite y Luma tienen clave propia porque antes competían por `eventsUrl` y
  compartían icono. Para saber dónde publica eventos una comunidad hay que mirar **toda la
  familia**, no una clave.
- **`eventsUrl` es el cajón genérico, así que su etiqueta no dice a dónde lleva el clic**: sin
  `label` propio se pinta el **dominio** (`saraos.tech`, `gdg.community.dev`). Eran ~35
  entradas enseñando "Eventos" a secas. Un `.ics` queda fuera: su dominio dice quién lo aloja,
  no dónde se consulta la agenda.
- **Cuál de varias plataformas es la oficial no se guarda** (issue #561). Lo tienen 17 de las
  413 activas, y hoy se resuelve con `label`; un campo propio sólo se justifica si los datos
  abiertos tienen que responder "dónde se inscribe uno" sin interpretar texto libre.
- `URL_KINDS` es la **única** lista de plataformas. Añadir una son dos sitios: esa constante y
  su clave en los dos locales. `ALLOWED_URL_KEYS`, `URL_PLATFORM_OPTIONS` y
  `URL_KIND_PICKER_OPTIONS` (el desplegable, que es `URL_KINDS` menos `ote`) se derivan de
  ella a propósito: mantenidas a mano se quedaron atrás en cuanto llegó Meetup, y el síntoma fue
  que el alta asistida tiraba en silencio una URL que el propio `schema.json` le había
  ofrecido al modelo.

#### Por qué la migración fue un script

Eran 510 fichas: una migración a ojo pierde información sin que nadie se entere hasta meses
después. El script comprueba ficha a ficha que la conversión es **reversible** antes de
escribir, y aborta entero si una sola no cuadra. El mismo ida y vuelta corre como test sobre
el dataset completo, así que la garantía no caduca con el script.

El formato antiguo (objeto `{ clave: url }`) se sigue **leyendo**: es lo que traen los issues
abiertos antes del cambio y los borradores a medias en `localStorage`.

#### El formulario: una fila por canal

El formulario edita **la misma lista que se guarda**. Lo que no es evidente leyendo el
componente:

- **El orden de la fila es URL → "¿qué es?" → icono.** Al revés se pedía primero un dato que
  el propio pegado resuelve: en cuanto hay URL, el dominio rellena el campo solo, así que
  empezar por el desplegable era hacer trabajar a mano para que lo de al lado lo sobrescriba.
  El icono va al final porque no es un control: es la confirmación de lo deducido, y confirmar
  algo antes de decirlo no se puede.
- El campo "¿qué es?" hace dos trabajos con un control, y poder elegir plataforma **no es
  cosmético**: hay kinds que no se infieren nunca por dominio. Sin poder elegirlos, alguien
  guardaría su feed OTE como etiqueta libre, sin `kind`, y la sección de próximos eventos de
  su ficha se apagaría en silencio. Por eso esa decisión es una función pura con test
  (`resolveKindOrLabelInput`) y no lógica dentro del componente: el fallo que importa no da
  error, da una ficha que parece correcta.
- El desplegable es propio porque el `<datalist>` nativo no admite ni grupos ni iconos, y la
  lista ya no se lee de un vistazo. Dentro de Eventos, las plataformas concretas van antes que
  el genérico: con "Eventos" encabezando el grupo, quien tenía un Meetup elegía el genérico
  por orden de aparición. `hintKey` existe porque filtrar "even" devuelve cuatro etiquetas
  casi iguales.
- El panel dice en su pie que se puede escribir un nombre propio. Sin eso, algo con aspecto de
  lista cerrada esconde la mitad de lo que el campo hace.
- **Todos** los caminos que siembran el borrador pasan por `toUrlRows`, y por eso vive en
  `communityUrls.js`. Cuando uno no lo hacía, las filas quedaban sin identidad y quitar un
  canal **borraba todos los demás**.
- `urlExtras` fue el andamio de cuando el formulario aún no editaba pares. Ya no existe en el
  borrador; sólo se lee al recuperar uno de entonces.

#### Los grupos de la ficha: un canal, un clic

- Un grupo con **un solo canal se pinta como enlace**, no como desplegable: abrirlo para elegir
  la única opción son dos clics para llegar al mismo sitio (LechazoConf → Chat → Telegram). Y
  entonces lo que se enseña es la etiqueta del canal ("Telegram"), no la del grupo ("Chat"):
  importa a dónde lleva el clic, no en qué cajón lo hemos guardado. La decisión es una función
  pura con test (`resolveUrlGroupDisplay`).
- La URL principal entra en ese reparto como un canal más del grupo "Comunidad" cuando no está
  ya entre las entradas, así que **cuenta para decidir si el grupo es uno o varios**. Y para
  que pueda entrar hace falta `withEmptyUrlGroups`: `groupUrlEntries` descarta los grupos
  vacíos, y con el grupo "Comunidad" filtrado la URL principal no se pintaba en ninguna parte
  de la ficha (a LechazoConf le faltaba su web).

### Slugs

`slugifyCommunityName` existe en `scripts/lib/communities-store.js` y en
`src/lib/communitySubmission.js`, y **deben** producir el mismo resultado: los deep links por
slug dependen de esa equivalencia. Hay un test que lo verifica
(`tests/communitiesStore.test.js`).

---

## La revalidación al volver a la pestaña es silenciosa

Volver a la pestaña vuelve a pedir `communities.json` para no quedarse con datos viejos. Eso
**no se anuncia**: la comprobación no pinta nada y no bloquea la lectura. Toda la decisión está
en `src/lib/freshness.js` (`shouldRevalidateFreshData`, función pura con test).

- Antes la comprobación bloqueaba el detalle: mientras corría, la **ficha abierta se cerraba** y
  en su hueco aparecía un aviso que empujaba el contenido. Un alt-tab bastaba para perder lo que
  estabas leyendo, y el aviso ni se llegaba a leer.
- Lo que sí espera a confirmar la última versión es **solo la edición**: una propuesta construida
  sobre datos viejos pisa cambios de otra persona. Leer una ficha diez minutos desactualizada no
  hace daño a nadie.
- Si la revalidación falla, el aviso sale **en el formulario**, con un botón de reintentar, no en
  el listado de quien solo venía a mirar.
- Hay un **throttle** (`FRESH_DATA_MIN_INTERVAL_MS`): sin él, cinco alt-tab eran cinco descargas
  del dataset completo. No aplica cuando nunca se llegó a confirmar la versión, porque reintentar
  es justo lo que desbloquea la edición.
- Con el formulario abierto no se revalida: recargar movería el suelo bajo lo que se está
  escribiendo.

## Patrones y convenciones

- **Naming**: lógica de negocio en español (`comunidades`, `filtros`), componentes técnicos en inglés
- **Búsqueda facetada**: índice invertido + intersección de sets (evitar bucles O(n²))
- **Rendimiento**: `useMemo` en Map, `requestAnimationFrame` para cambios de extent del mapa
- **Estilos**: clases Bulma (`.is-*`, `.has-*`) + clases propias con prefijo de contexto (`.custom-switch`, `.popover-*`, `.mycard`)
- **Grid responsive**: 1 col móvil → 2 tablet → 4 desktop → 5 large
- Tests con **Vitest** (`npm test`). Los ficheros viven en `tests/`
- Ejecutar `npm test` tras corregir bugs o implementar funcionalidad nueva
- Añadir tests para cada bug fix (test que reproduce el bug + verifica la corrección)
- Para testear scripts Node, exportar las funciones puras y guardar `main()` bajo `if (import.meta.url === \`file://\${process.argv[1]}\`)`

## Despliegue

- Estático en GitHub Pages
- Build genera `dist/` con HTML/CSS/JS
- Base path dinámico según variable `VITE_BASE`
- Entry: `index.html` → monta en `<div id="search_app">`

### El CHANGELOG se regenera solo, en dos sitios (y un tercero a mano)

`CHANGELOG.md` **nunca se edita a mano**: lo genera `scripts/generate-changelog.js` a partir
del log de git, entero, en cada ejecución.

1. **En local**: el hook `.githooks/post-commit` lo regenera y lo mete en el commit con
   `--amend`. Depende de `core.hooksPath`, que configura `npm install` (script `prepare`).
2. **En `master`**: el job `build` de `deploy.yml` lo regenera y commitea, después de
   asignar los IDs y antes del build.

El paso de CI es el que de verdad lo garantiza: **el hook solo existe en los clones locales
que hayan hecho `npm install`**, así que nada de lo que se mergea desde la web de GitHub
—incluidas todas las propuestas de comunidad— pasa por él. Sin ese paso, el changelog se
quedaba atrás hasta que alguien commiteaba a mano desde su máquina.

`update-changelog.yml` hace lo mismo, pero **solo a mano** (`workflow_dispatch`). Cuando se
disparaba también en cada push a `master`, los dos workflows escribían `CHANGELOG.md` sobre
la misma rama a la vez y el segundo se quedaba sin poder empujar
(`! [rejected] master -> master (fetch first)`). No fallaba de vez en cuando: fallaba siempre
que los dos tenían algo que escribir. **El que manda es el de `deploy.yml`**, porque va
después de asignar los ids y antes del build, así que lo que se publica ya lleva el cambio.
Es el mismo criterio que con los ids: dos jobs escribiendo lo mismo en grupos de concurrencia
distintos es una carrera, no una red de seguridad.

Va **después** de asignar los IDs porque una comunidad recién dada de alta necesita su id
para poder enlazar su ficha del directorio.

### Qué entra y qué no en el changelog

- Los cambios de comunidad salen con su acción y su enlace: `Añadida X`, `Actualizada X`,
  `Eliminada X`, con la PR de la que vinieron. Los deriva `describeCommunityChanges`
  comparando el listado en el commit y en su padre, **una línea por comunidad**: un commit
  que toque varias las lista todas.
- Una baja solo se llama baja si aparece en `data/deleted-communities/`. Sin ese registro,
  la comunidad desapareció del listado por otro motivo y decir "eliminada" sería mentir.
- `isNoiseCommitSubject` descarta el mantenimiento de los propios ficheros generados
  (`update changelog`, `update README.md`, `update .all-contributorsrc`, la asignación de
  IDs). Ahogaban los cambios reales: eran la mitad del fichero.

### `[skip ci]` salta el push entero, no solo su commit

GitHub mira **únicamente el commit de cabeza** del push. El hook de pre-commit regenera
`CHANGELOG.md`, y si ese cambio acaba en un commit propio con `[skip ci]` encima de tu
trabajo, el push no dispara `deploy.yml` y **nada de lo que va debajo se publica**, aunque
esos commits no lleven la marca.

- La marca se busca en **todo el mensaje**, cuerpo incluido: un commit que la cite al
  explicarla (como este apartado) también salta el deploy. Si necesitas nombrarla en un
  mensaje de commit, pártela.
- Al pushear a `master` a mano, deja el commit del changelog en medio, o comprueba que haya
  salido un run: `gh run list --workflow deploy.yml --limit 1`.
- Si no salió, se lanza a mano: `gh workflow run deploy.yml --ref master`.

## Analítica: nada se carga antes de que alguien diga que sí

Dos contadores, y ninguno de los dos existe para perfilar a nadie:

- **LibreCounter** (icono del pie, `src/components/Footer.jsx`): sin cookies, sin
  identificar a nadie, y el total es público. Cuenta a todo el mundo, por eso no hace falta
  pedirle permiso a nadie. Va **sin `loading="lazy"`** a propósito: el pie es
  `is-hidden-mobile`, y una imagen diferida dentro de un contenedor en `display:none` no se
  pide nunca, así que en móvil no contaría. `referrerPolicy="unsafe-url"` es lo que permite
  atribuir la visita al dominio; sin él, no se cuenta.
- **Google Tag Manager** (`GTM-MT4LP53K`, con GA4 dentro): sólo cuántas visitas hay.

`index.html` declara el `dataLayer` y el `consent default: denied` (Consent Mode v2) antes de
cualquier etiqueta, pero **no carga `gtm.js`**. Lo carga `src/lib/analytics.js`
(`enableAnalytics`, idempotente) únicamente cuando alguien acepta el aviso: así, para quien
rechaza o no responde, no hay ni una petición a Google, no sólo cookies de menos.

- La decisión se guarda con fecha y versión (`src/lib/analyticsConsent.js`) y **caduca al
  año**. Ante cualquier duda —valor ilegible, versión distinta del aviso, caducado— el estado
  es `unknown` y se vuelve a preguntar: preguntar de más molesta; medir sin permiso, no es
  legal. Sube `ANALYTICS_CONSENT_VERSION` sólo si cambia **para qué** se usan los datos.
- El banner (`src/components/CookieConsent/`) da **las dos respuestas al mismo peso**: un
  "aceptar" destacado junto a un "rechazar" en letra pequeña convierte la pregunta en un
  trámite. Va por debajo de los modales (`z-index` 8900) para no tapar la ficha que alguien
  acaba de abrir.
- El pie tiene un enlace "Analítica" que **vuelve a abrir la pregunta**: sin él, quien
  rechaza no tiene forma de cambiar de opinión durante un año.

## PWA — Detección de actualizaciones

La app es una PWA con service worker en `public/sw.js`. Para que los usuarios reciban la notificación "Hay una nueva versión" al refrescar, **el fichero `sw.js` debe cambiar en cada build**.

### Mecanismo implementado

`public/sw.js` contiene el placeholder literal `__BUILD_VERSION__` en el `CACHE_NAME`:

```js
const CACHE_NAME = "community-builders-shell-__BUILD_VERSION__";
```

El plugin `injectSwBuildVersion` en `vite.config.js` lo reemplaza por `Date.now()` al hacer `npm run build`, generando p.ej.:

```js
const CACHE_NAME = "community-builders-shell-1748123456789";
```

Como el `CACHE_NAME` cambia en cada build:

1. El navegador detecta un SW diferente → instala el nuevo en segundo plano
2. `InstallPromptBar` muestra "Hay una nueva versión lista"
3. El usuario pulsa "Recargar" → el nuevo SW se activa, borra la caché antigua y recarga

### Regla crítica

> **Nunca cambies `__BUILD_VERSION__` por un valor fijo en `public/sw.js`.** Ese placeholder debe mantenerse intacto para que el plugin lo sustituya en cada build. Si lo reemplazas manualmente, todos los builds futuros generarán el mismo `CACHE_NAME` y la detección de actualizaciones dejará de funcionar.

### Por qué `{ cache: "no-cache" }` en navegación

GitHub Pages sirve `index.html` con `Cache-Control: max-age=600`. Sin `{ cache: "no-cache" }` en el fetch de navegación del SW, el navegador devuelve el HTML cacheado durante esos 10 minutos aunque el SW sea "network-first". La opción `no-cache` fuerza revalidación con el servidor en cada navegación.
