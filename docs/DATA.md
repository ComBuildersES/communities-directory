# Datos abiertos del directorio

Todos los datos de este directorio son abiertos y están publicados bajo
[CC BY 4.0](../DATA_LICENSE.md). Esta página explica dónde está cada cosa, en qué formato y
qué significa cada campo.

## Si solo quieres descargar los datos

Los ficheros publicados se sirven desde la propia app, listos para consumir:

| Fichero | Contenido |
| --- | --- |
| [`communities.json`](https://directory.communitybuilders.dev/data/communities.json) | Todas las comunidades del directorio, en un array JSON |
| [`communities.geojson`](https://directory.communitybuilders.dev/data/communities.geojson) | Las comunidades con ubicación (presenciales e híbridas), como `FeatureCollection` GeoJSON: una feature por sede, con el `id` de la comunidad |
| [`deleted-communities.json`](https://directory.communitybuilders.dev/data/deleted-communities.json) | Bajas del directorio, con su motivo |
| [`tags.json`](https://directory.communitybuilders.dev/data/tags.json) | Taxonomía de etiquetas temáticas (`id`, `label`, `description`, `category`, `synonyms`) |
| [`audience.json`](https://directory.communitybuilders.dev/data/audience.json) | Perfiles de público objetivo |
| [`communities.csv`](https://directory.communitybuilders.dev/data/communities.csv) | Las comunidades como tabla plana, una fila por comunidad (arrays separados por `\|`) |
| [`schema.json`](https://directory.communitybuilders.dev/data/schema.json) | Diccionario de datos: JSON Schema con qué significa cada campo y cada valor de enum |
| [`coverage.json`](https://directory.communitybuilders.dev/data/coverage.json) | Qué parte del dataset ha revisado una persona, y cuántas fichas traen cada campo poco relleno |
| [`stats.json`](https://directory.communitybuilders.dev/data/stats.json) | Los recuentos del panel de estadísticas sobre las activas (tipo, formato, temáticas, provincia, canales…): cada cifra es lo que lista el directorio con ese filtro. El panel, con filtros: `?view=stats` |

### Seguir las novedades

[`feeds/es/all.xml`](https://directory.communitybuilders.dev/feeds/es/all.xml) (y
[`feeds/en/all.xml`](https://directory.communitybuilders.dev/feeds/en/all.xml)) es un feed
Atom con las comunidades que se suman al directorio, dejan de estar activas, se fusionan,
vuelven o salen de él. Hay feeds más estrechos, todos bajo `feeds/<es|en>/`:

| Ruta | Qué trae |
| --- | --- |
| `region/<id>.xml` | Comunidades con sede en una comunidad autónoma (`andalucia`, `catalunya`, `madrid`, `pais-vasco`…) |
| `province/<id>.xml` | Comunidades con sede en una provincia (`sevilla`, `a-coruna`, `soria`…). Existen todas, también las que aún no tienen novedades |
| `type/<communityType>.xml` | Por tipo de comunidad (`conference`, `tech-meetup`, `hacklab`…) |
| `community/<id>.xml` | Una comunidad concreta. Es lo que exporta la lista de favoritas como OPML |

Además, la **agenda**: los próximos eventos que publican las comunidades en su feed Open Tech
Events, leídos en cada build y reconstruidos cada día, en `feeds/<es|en>/agenda/all.xml` (y
`agenda/region/<id>.xml`, `agenda/province/<id>.xml`), y las **convocatorias de charlas
abiertas** en `feeds/<es|en>/cfp/all.xml` (y `cfp/region/<id>.xml`). Es una foto del día: el
dato vivo es el feed de cada comunidad.

Los mismos hechos están en JSON en
[`feeds/events.json`](https://directory.communitybuilders.dev/feeds/events.json), con la zona,
el tipo y las temáticas de cada comunidad para poder filtrarlos.

La agenda agregada también está en JSON en
[`feeds/agenda.json`](https://directory.communitybuilders.dev/feeds/agenda.json): cada evento
lleva su **fuente** (`source.feedUrl`, `source.domain` y las comunidades que lo anuncian), que
es el sitio donde seguirlo. `generatedAt` es cuándo se leyeron los feeds. Es lo que pinta la
vista de Novedades (`?view=news`).

`cfp` es el estado de la convocatoria ya resuelto en el build (`open`, `opens`, `undated`, con
su fecha en `at`); el CFP tal cual lo publica el feed va en `cfpDetails` (`url`, `opensAt`,
`closesAt`), y las tarifas con fecha de fin en `offers`. Cada evento lleva también `timezone`,
`organizers`, `tags`, `description` y `translations`, en la forma OTE. Las fechas clave de la
vista (`?view=news#fechas-clave`) salen de ahí.

Las correcciones de fichas no se publican ahí a propósito: los lotes de etiquetado tocan
cientos de fichas y ahogarían lo que de verdad es novedad. Una comunidad sin sede física (online,
paraguas) solo sale en el feed general y en el de su tipo.

Las etiquetas y los perfiles también están traducidos al inglés en
[`tags.en.json`](https://directory.communitybuilders.dev/data/tags.en.json) y
[`audience.en.json`](https://directory.communitybuilders.dev/data/audience.en.json).

Las claves `tags` y `targetAudience` de cada comunidad son **IDs** que referencian esos dos
catálogos: para mostrar etiquetas legibles hay que cruzarlas con `tags.json` / `audience.json`.

## Cómo se hacen estos datos

Conviene decirlo antes de que nadie construya nada encima, porque cambia cómo se leen los
campos:

1. **Las comunidades las ha añadido gente**, una a una, a lo largo del tiempo. Ninguna la ha
   creado una máquina a partir de un volcado.
2. **El etiquetado mínimo lo puso un proceso semiautomático**: temáticas, enlaces por
   plataforma y estado. Era la única forma de que 600+ comunidades fuesen buscables sin esperar
   a que alguien las clasificase a mano. Esas llevan `humanValidated: false`.
3. **La revisión completa va comunidad por comunidad**, y es donde estamos ahora. Una persona
   abre la comunidad, comprueba cada campo contra las fuentes y la corrige. Entonces pasa a
   `humanValidated: true`.

Así que una comunidad sin revisar no es una comunidad inventada: es una comunidad con un
etiquetado que nadie ha confirmado. Si presentas estos datos a otras personas, la distinción
importa, y por eso el campo viaja en el dataset en vez de quedarse en una nota al pie.

**El porcentaje que publicamos es el de las comunidades activas**, no el del dataset entero.
Repasar una comunidad que ya no organiza nada no mejora lo que alguien va a consultar hoy, así
que medir sobre el total castigaría el esfuerzo sin que sirva de nada. Los dos recuentos están
en [`coverage.json`](https://directory.communitybuilders.dev/data/coverage.json) (`active` y el
bloque raíz), se regeneran en cada despliegue, y el de activas es lo que muestra la barra de
progreso del popover "Sobre el proyecto" de la web.

En el directorio se puede filtrar: `?s=active&hv=true` deja solo las activas revisadas y
`?s=active&hv=false` solo las activas pendientes — que es, de paso, la lista de trabajo de quien
quiera echar una mano. Con que cada persona que pasa por el directorio repase una, esto se
cierra rápido.

El **código** de la aplicación también se ha programado en buena parte con ayuda de IA,
revisado por personas antes de cada despliegue, y está publicado entero.

## Si quieres corregir o añadir datos

La fuente de verdad **no** son los ficheros anteriores: son un fichero JSON por comunidad en el
repositorio.

| Directorio | Contenido |
| --- | --- |
| [`data/communities/`](https://github.com/ComBuildersES/communities-directory/tree/master/data/communities) | Una comunidad por fichero, `<slug>.json` |
| [`data/deleted-communities/`](https://github.com/ComBuildersES/communities-directory/tree/master/data/deleted-communities) | Una baja por fichero |
| [`public/data/tags.json`](https://github.com/ComBuildersES/communities-directory/blob/master/public/data/tags.json) · [`audience.json`](https://github.com/ComBuildersES/communities-directory/blob/master/public/data/audience.json) | Las taxonomías, editables directamente |

`communities.json`, `communities.geojson` y `deleted-communities.json` son **artefactos
generados** a partir de esos ficheros y están gitignorados: no aparecen en el repositorio y no
tiene sentido editarlos (los cambios se perderían en el siguiente build).

El motivo de un fichero por comunidad es el conflicto de merge: con las 650+ comunidades en un
único JSON, dos propuestas simultáneas tocaban las mismas líneas y chocaban siempre.

Para regenerar los artefactos en local:

```bash
npm install
npm run compile-communities   # escribe public/data/communities.json y .geojson
npm run validate-data         # valida el dataset completo
```

La forma más cómoda de proponer un cambio no es editar JSON a mano, sino el
[formulario del directorio](https://directory.communitybuilders.dev/): genera un issue con los
datos ya estructurados, y de ahí sale una PR automática. Ver
[CONTRIBUTING.md](../CONTRIBUTING.md).

## Qué campos tiene una comunidad

```js
{
  id: number | null,            // null mientras la propuesta no se ha publicado
  name: string,
  previousNames?: string[],     // nombres históricos para búsquedas y enlaces por slug. El ID y el slug actual tienen prioridad.
  status: "active" | "inactive" | "unknown" | "merged",
  lastReviewed: "DD/MM/YYYY",   // fecha de la última edición o revisión de la ficha
  communityType: "tech-meetup" | "conference" | "hackathon" | "umbrella-org" | "hacklab"
               | "collaborative-group" | "meta-community" | "mutual-aid",
  eventFormat: "in-person" | "online" | "hybrid" | "unknown",
  locations: Array<{            // ciudades donde se reúne en persona; la primera es la principal
    name: string,
    latLon: { lat: number | null, lon: number | null },
  }>,                           // [] = sin ubicación física (online, paraguas o sin rellenar)
  geographicScope: "unknown" | "local" | "provincial" | "regional"
                 | "national" | "international",   // a qué territorio da servicio
  shortDescription: string,       // en el idioma de la propia comunidad
  shortDescriptionI18n?: {        // traducciones de shortDescription, por idioma
    [lang: string]: string,       // se omite cuando no hay ninguna
  },
  topics: string,               // texto libre heredado, separado por comas
  langs: string[],              // "es", "en", "ca", "eu", "gl", "oc"
  tags: string[],               // IDs de tags.json
  targetAudience: string[],     // IDs de audience.json
  matchesAllTags?: boolean,     // comunidad generalista: encaja con cualquier filtro de tags
  matchesAllAudience?: boolean, // idem para cualquier perfil de público
  contactInfo: string,          // email público
  communityUrl: string,         // URL principal
  urls: { web?, eventsUrl?, blog?, rss?, github?, discord?, telegram?, ... },
  archivedUrls?: string[],      // canales que la comunidad ya no atiende; no se muestran
  parentId?: number | null,     // organización paraguas a la que pertenece
  mergedIntoId?: number | null, // solo con status "merged": comunidad en la que continúa
  organizedBy?: number[],       // comunidades del directorio que organizan esta
  thumbnailUrl: string,
  displayOnMap: boolean,        // un pin por sede con coordenadas
  humanValidated: boolean       // false = datos enriquecidos automáticamente, sin revisar
}
```

Al interpretar los datos:

- «Ficha al día» requiere `humanValidated: true`, un `lastReviewed` de hace menos de 365 días y los datos esenciales completos. Las temáticas y los públicos se cuentan por separado, y las declaraciones de alcance general (`matchesAllTags` y `matchesAllAudience`) cumplen su criterio correspondiente.
- `humanValidated: false` significa que el etiquetado de esa comunidad lo puso un proceso
  semiautomático y nadie lo ha repasado. Cuántas hay en cada estado, en
  [`coverage.json`](https://directory.communitybuilders.dev/data/coverage.json).
- `status: "inactive"` no se borra: las comunidades que dejaron de organizar eventos siguen en
  el directorio, porque forman parte de la historia del ecosistema y pueden reactivarse.
- `status: "merged"` es otra cosa: la comunidad dejó de existir por separado porque se fusionó
  con otras (Makers of Murcia, GameDev Murcia y murcia dev pasaron a ser MurciaTech). No la
  recomiendes: su actividad continúa en la comunidad que indica `mergedIntoId`. Tampoco es
  `parentId`, donde la comunidad local y su organización paraguas siguen existiendo las dos.
  La cara inversa ("qué comunidades se fusionaron en esta") no se guarda: se deriva buscando
  las fichas cuyo `mergedIntoId` apunta a ese id.
- `organizedBy` son las comunidades **del directorio** que organizan esa ficha. Es como se
  modela una asociación y su conferencia anual (GDG Málaga y el Biznaga Fest; GeeksCAT y la
  GeeksCAT Conf): dos fichas, las dos vivas, con audiencia y canales propios. No es
  `parentId` (pertenencia a una red) ni `mergedIntoId` (sucesión). Dos cosas que se
  malinterpretan solas:
  - **No es la lista completa de organizadores.** Un encuentro tiene empresas,
    patrocinadores y apoyo institucional que no están en el directorio, así que nunca se lee
    como "lo organiza solo esta gente".
  - **Que falte no significa que no lo organice nadie.** Hay conferencias sin una comunidad
    detrás que mantenga canales activos (CommitConf), y por eso el campo es opcional.

  La cara inversa ("qué encuentros organiza esta comunidad") tampoco se guarda: se deriva
  buscando las fichas cuyo `organizedBy` contiene ese id.

`urls` solo trae las claves con valor. La lista canónica de plataformas está en
`URL_PLATFORM_OPTIONS` ([`src/lib/communitySubmission.js`](https://github.com/ComBuildersES/communities-directory/blob/master/src/lib/communitySubmission.js));
no existe una clave por plataforma de eventos (Meetup, Eventbrite, Luma…): esas URLs van en
`eventsUrl`.

## Eventos

El directorio **no** almacena eventos. Cuando una comunidad publica un feed en formato
[Open Tech Events](https://opentechevents.org/), ese feed es la entrada de `urls` con
`"kind": "ote"`, y la ficha lo lee en caliente al abrirse. Para consumir eventos, el feed es la
fuente; la entrada con `"kind": "eventosWiki"` apunta a la página de la comunidad en
[eventos.wiki](https://eventos.wiki/).

**Que una comunidad publique feed no prueba que esté activa.** El campo solo dice que hay un
feed; lo que contenga y cuándo se actualice es cosa de la comunidad, no del directorio, que se
limita a leerlo. Para saber si hay algo próximo, mira las fechas del feed, no la presencia del
campo.

## Si quieres usar los datos con IA o con un agente

Los datos están pensados para que un modelo o un agente los lea sin tener que rastrear la web.
La app es una SPA que renderiza en cliente: rastrear el HTML da mucha peor información que
leer estos ficheros, que se regeneran en cada despliegue.

| Fichero | Para qué |
| --- | --- |
| [`llms.txt`](https://directory.communitybuilders.dev/llms.txt) | Punto de entrada siguiendo la convención de [llmstxt.org](https://llmstxt.org/): qué ficheros hay, qué contiene cada uno y las reglas para interpretar un registro sin equivocarse |
| [`llms-full.txt`](https://directory.communitybuilders.dev/llms-full.txt) | El directorio entero en Markdown, una sección por comunidad, con tags y público ya resueltos a etiquetas legibles |
| [`schema.json`](https://directory.communitybuilders.dev/data/schema.json) | El significado de cada campo, en JSON Schema |
| [`robots.txt`](https://directory.communitybuilders.dev/robots.txt) | Política de rastreo: todos los crawlers, los de IA incluidos, son bienvenidos |
| [`sitemap.xml`](https://directory.communitybuilders.dev/sitemap.xml) | Un deep link por comunidad activa, en los dos idiomas |

El botón **Datos abiertos + IA** de la cabecera del directorio lleva a lo mismo con prompts
listos para copiar, ejemplos de código e instrucciones para pegar en el contexto de un agente.

No hay servidor MCP y no hace falta: los datos son ficheros estáticos públicos servidos con
CORS abierto, así que cualquier agente con acceso a la red los lee directamente.

Los cinco artefactos los genera `npm run generate-llm-artifacts`
([`scripts/generate-llm-artifacts.js`](https://github.com/ComBuildersES/communities-directory/blob/master/scripts/generate-llm-artifacts.js))
a partir de la fuente de verdad, dentro de `npm run build`. Como el resto de artefactos, están
gitignorados: no se editan a mano.

## Licencia y atribución

Datos bajo [CC BY 4.0](../DATA_LICENSE.md): puedes copiarlos, redistribuirlos y construir
encima, también con fines comerciales, citando a **Community Builders** y, a poder ser,
enlazando a <https://directory.communitybuilders.dev/>.

El código de la app está bajo [Apache 2.0](../LICENSE).

### `openTo`: disponibilidad para recibir aportaciones

Array opcional de IDs: `volunteers` (ayuda en tareas concretas), `collaborations`
(acciones conjuntas entre comunidades), `co-organisers` (personas que se incorporan al equipo
organizador de forma continuada), `speakers` (ponentes para charlas, talleres o demos),
`sponsors` (apoyo económico o en especie), `venues` (espacios para eventos) y `mentors`
(personas para programas de mentoría). No admite duplicados ni otros valores.

Expresa «abierta a…», no una búsqueda urgente. Solo se rellena con disponibilidad declarada
explícitamente por la comunidad; la IA no debe inferirla por su temática, tipo o actividad.
Vacío o ausente significa **sin información**, nunca rechazo. No se migran ni rellenan
automáticamente las fichas antiguas. Al editar, `[]` permite retirar todas las opciones;
el procesado elimina la clave vacía del fichero fuente.

La faceta usa OR entre sus opciones y AND con las otras facetas. Se puede compartir por
URL con `ot=volunteers,speakers` (también se admite la clave larga `openTo`).

En la interfaz, las opciones se ordenan como ponentes, personas coorganizadoras, mentores /
mentoras, voluntariado, espacio, colaboraciones entre comunidades y patrocinadores.
Los filtros solo muestran opciones declaradas por alguna comunidad visible del directorio.
El formulario permite añadir cualquiera mediante un desplegable; la selección aparece en
chips eliminables con su explicación en un tooltip.
