# Informe: etiquetado de comunidades activas sin `tags`

Fecha: 28/12/2026 · Segunda ronda: 29/12/2026 · Las fichas siguen con `humanValidated: false`, pendientes de revisión humana.

**Criterio.** Entraban las fichas con `status: "active"`, `tags` vacío, sin `matchesAllTags: true` y con `humanValidated: false`. Cada ficha se contrastó con sus propios canales (web, Meetup, GitHub, feeds OTE de eventos.wiki y confs.rauljimenez.info, Saraos, Mastodon, Linktree y wiki de hackerspaces) y con `label`, `description` y `synonyms` de `tags.json`. No se visitaron X, LinkedIn, Instagram, Facebook, Discord ni Telegram. No se usó la salida del scraper. Solo cambian `tags` y `lastReviewed` (`28/12/2026`). `humanValidated` sigue en `false`.

**Confianza.** *Alta*: el canal de la comunidad declara el tema de forma explícita y sostenida. *Media*: el tema se deduce de una descripción genérica, de una marca conocida, de una web mínima o de la descripción tipo de un programa (por ejemplo, la de los GDG). Las de confianza baja se han dejado vacías.

## 0. Segunda ronda, tras la revisión (29/12/2026)

Los apartados 1 a 5 describen la primera pasada. Esta ronda aplica el feedback de la revisión. Commits `d87fb75`, `9069e54`, `0d64489` y `6008743`.

**Etiquetas nuevas en el catálogo.** Se crean `artificial-intelligence`, `agile`, `apis` (APIs e integración), `testing` (Testing y QA), `web-development`, `cloud` y `devops`, con el mismo id en `tags.json` y `tags.en.json`. Se eligieron pensando en que las reutilicen otras comunidades. Fichas **activas** que las llevan: `artificial-intelligence` 12, `apis` 8, `agile` 5, `web-development` 4, `cloud` 4, `devops` 3 y `testing` 2. `testing` se queda con 2 a propósito. Encaja también en QA&TEST Safety & Cybersecurity, pero esa ficha está revisada por una persona y no la toco, y en Software Testers & QA Experts de Málaga, que está inactiva. Además, el catálogo no tenía nada para QA aparte de `tdd`. Sinónimos: en `agile`, `lean` pasa a `lean software development` para no cruzarse con `lean-startup`. En `web-development` se quitan `web`, `frontend` y `front-end`, para que esas búsquedas lleven a las etiquetas de la categoría Web y Frontend. MuleSoft entra como sinónimo de `apis`, no como etiqueta propia. No se crean las de una sola comunidad (Salesforce, Elasticsearch, WebAssembly, ingeniería de lenguajes, blogging, cultura hackathon).

**Fichas etiquetadas en esta ronda (37).**
- `agile`: Agile Alliance, Agile Aragón, AOS, Agile Spain, Agile Sur y Madriagil.
- `apis`: APIAddicts, APIAddictsDays y las seis fichas de MuleSoft.
- `testing`: QA Málaga y #VLCTesting. `web-development`: Subflash.
- IA: Global AI Community, Málaga-AI, TAI Granada, AI Summit Barcelona, Beers Storming y Saturdays.AI cambian `machine-learning` (aproximación) por `artificial-intelligence`. GDG Madrid y GDG Alicante lo conservan, porque sus eventos sí hablan de machine learning. AI4MED: `artificial-intelligence` y `healthtech`, por el nombre.
- Áreas explícitas en vez de "candidata a generalista":
  - BiznagaFest: `devops`, `web-development`, `artificial-intelligence`, `blockchain`.
  - GDG Granada: `cloud`, `artificial-intelligence`, `web-development`.
  - GDG Jaén: `artificial-intelligence`, `web-development`, `cloud`.
  - Hackers Week: `cybersecurity`, `game-development`, `artificial-intelligence`.
  - Madrid Tech Show: `artificial-intelligence`, `cloud`, `cybersecurity`, `big-data`.
  - CODE FEST: `artificial-intelligence`. Bitnami Sevilla: `cloud`. MultitecUA: `game-development` (game jams).
  - nosday: `startups`. Tech Barcelona: `innovation`. Indismatic: `robotics`.
- `devops` (además de sus etiquetas): GrafanaCON y Grafana Meetups, con confianza media. Las dos se definen como de "open source observability", y la observabilidad está en la descripción y los sinónimos de `devops`.
- DevBcn y Spring I/O no se tocan: mientras tanto las ha etiquetado una persona en `master` (#594, #596).

**Pasadas a `unknown` (26).** El criterio es el de CONTRIBUTING: un meetup lleva más de un año sin actividad. Se marcan como desconocidas, no inactivas, porque solo consta que no se ve actividad. La lista, con la fecha del último evento, está en el issue #601, que pide la revisión manual:
- Último evento hace más de un año: /dev/null talks, CATzure, Python Sevilla, SVQJUG, Wunderdog Málaga, PHPMad, NSCoder Night Madrid, Frontend Developers Madrid, HTML5Spain y Databeers Madrid.
- Meetup borrado y ningún otro canal legible: Agile Aragón, Granada Interactiva, GranadaJUG, Málaga Indie Hackers, PHP Coruña, Galstech, Tech Riders y MongoDB Sevilla.
- Dominio caído: Alhambra Hub, Impulsar.ai, LibreLabGRX y SVQTech.
- Solo copia en archive.org: AI4MED, Latinas in Tech Madrid, Madrid Tech Talks y Tech Club Asturias.

**Cuatro con chat, revisadas a mano.** Python Sevilla, LibreLabGRX, Alhambra Hub y Granada Interactiva tienen un canal de chat que no se había mirado. Se revisaron a mano antes de cambiarles el estado:
- Python Sevilla: el grupo de Telegram no aparece, y Bluesky, GitHub y Meetup no tienen actividad.
- LibreLabGRX y Alhambra Hub: Granada Tech (granadatech.org) las da en standby.
- Granada Interactiva: no tiene eventos desde febrero de 2025. En Discord hay comentarios, pero no actividades recientes.

Las cuatro pasan también a `unknown`.

Se comprobaron también Global AI Bootcamp Madrid, HBSCON y WordCamp Sevilla, cuyos feeds estaban desfasados. Siguen activas: tuvieron edición en 2026 o preparan la de 2027.

**Siguen sin etiquetar, como generalistas reales.** No declaran áreas concretas: BCN Engineering, Comunidades técnicas en Málaga, ETSIITTech_Club, Extremadura Digital Day, Guarandinga Tech, IBM Groups, Intellias, Madrid Tech Talks, Vigo Tech Alliance, Wunderdog, XantarDev, XauenDevs, DevMad!, Valencia Codes, HackSpain y HackUPC. GDG Málaga, Sevilla, Menorca y Ponferrada siguen pendientes de decidir el criterio común de los GDG.

**Descripciones (`shortDescription`), por petición de la revisión.** 151 de las 156 fichas del lote no tenían descripción. Se han escrito 127, en castellano, que es el idioma que declaran todas en `langs`. Salen de lo que dicen sus propios canales: qué es la comunidad, dónde está y de qué trata. No dicen nada del estado ni de la actividad. Miden entre 80 y 223 caracteres, cerca de la mediana del directorio (199). Se quedan sin descripción las 24 de las que no hay nada legible: Agile Aragón, Alhambra Hub, Asociación Ciberseguridad y Hacking Ético Asturias, Databeers Valencia, ETSIITTech_Club, Google Developer Student Clubs Spain, Granada Interactiva, GranadaJUG, HackCS, Impulsar.ai, Latinas in Tech Madrid, LibreLabGRX, Madrid Tech Talks, Málaga Indie Hackers, Midudev, MorcillaConf, Mouredev, PHP Coruña, RioJakers, SVQTech, Tech Club Asturias, Galstech, Tech Riders y MongoDB Sevilla. Para tres fichas sin web legible la descripción sale de otra fuente: los `topics` (Productbeers y DisiTech) y la descripción común del programa (Women Techmakers Barcelona).

**Propuesta para las generalistas: marcar "todo un ámbito".** `matchesAllTags` es demasiado ancho: una conferencia sin track de seguridad no debería salir al filtrar por seguridad. Poner a mano todas las etiquetas de un ámbito tampoco escala: son 18 en "Datos, IA y Analítica" y se quedan atrás cada vez que el catálogo crece. Propuesta: un campo `matchesAllTagsIn: ["<categoría>"]` que haga entrar la ficha en cualquier filtro de esas categorías, igual que hoy `matchesAllTags` con todo el catálogo. Tendría que tocar `searchFaceted`, el formulario, `schema.json` y `llms.txt`. Las categorías necesitarían un id estable, porque hoy son etiquetas de texto distintas en cada idioma. Las generalistas reales seguirían sin nada hasta decidirlo.

## 1. Fichas etiquetadas (75)

| id | Nombre | Tipo | Etiquetas | Evidencia principal | Confianza |
|---|---|---|---|---|---|
| 1 | /dev/null talks | tech-meetup | `diversity` | https://devnulltalks.github.io/ | media |
| 9 | Adopta un Junior | collaborative-group | `mentoring` | https://adoptaunjunior.es/ | media |
| 32 | Area UR-Maker | hacklab | `makerspace` | https://www.unirioja.es/urmaker/ | alta |
| 40 | AsturCON.tech | conference | `cybersecurity` | https://eventos.wiki/organizations/asturcontech/events.json | alta |
| 68 | BSides Barcelona | conference | `cybersecurity` | https://bsides.barcelona/ | media |
| 69 | C1b3rWall | conference | `cybersecurity` | https://c1b3rwall.policia.es/ | alta |
| 75 | CATzure | tech-meetup | `azure` | https://www.meetup.com/es-ES/CATzure/ | alta |
| 79 | Cloud Native | umbrella-org | `kubernetes`, `microservices` | https://github.com/cncf | alta |
| 80 | Cloud Native (CNCF) Barcelona | tech-meetup | `kubernetes`, `microservices` | https://www.meetup.com/cloud-native-bcn/ | alta |
| 82 | Cloud Native (CNCF) Galicia | tech-meetup | `kubernetes` | https://cloudnativegalicia.es/ | media |
| 84 | Cloud Native (CNCF) Madrid | tech-meetup | `kubernetes` | https://www.meetup.com/cloud-native-madrid/ | alta |
| 86 | Cloud Native (CNCF) Mallorca | tech-meetup | `kubernetes` | https://www.meetup.com/cloud-native-mallorca/ | media |
| 89 | Cloud Native (CNCF) Valencia | tech-meetup | `kubernetes` | https://cloudnativevalencia.com/ | alta |
| 92 | Codebar | umbrella-org | `diversity`, `mentoring` | https://codebar.io | alta |
| 93 | Codebar Barcelona | tech-meetup | `diversity`, `mentoring` | https://codebar.io/barcelona | alta |
| 99 | Collaborative Modeling (CoMo) Madrid | tech-meetup | `ddd` | https://collaborativemodeling.carrd.co/ | media |
| 103 | Comunidad de R Hispano | umbrella-org | `r-lang` | https://r-es.org/ | alta |
| 123 | Danaus | hacklab | `stem` | https://www.danaus.io/ | media |
| 130 | Databeers Madrid | tech-meetup | `data-science` | https://databeers.tumblr.com/ | media |
| 131 | Databeers Sevilla | tech-meetup | `data-science` | https://www.meetup.com/databeersvq/ | media |
| 132 | Databeers Valencia | tech-meetup | `data-science` | https://databeersvlc.com/ | alta |
| 146 | DotNetters | tech-meetup | `csharp` | https://www.meetup.com/es-ES/dotnetters/ | alta |
| 148 | Droidcon | umbrella-org | `android` | https://www.droidcon.com/ | alta |
| 172 | E-Show | conference | `digital-marketing` | https://www.techshowmadrid.es/e-show | alta |
| 188 | Frontend Developers Madrid | tech-meetup | `html`, `css`, `javascript`, `web-performance` | https://www.meetup.com/es-ES/Front-Developers-Madrid/ | alta |
| 190 | Fullstack Sevilla | tech-meetup | `javascript`, `php` | https://saraos.tech/@fullstacksvq | media |
| 191 | GALPon | collaborative-group | `linux`, `free-software` | https://www.galpon.org/ | alta |
| 202 | GDG Madrid | tech-meetup | `android`, `flutter`, `gcp`, `machine-learning` | https://eventos.wiki/organizations/gdg-madrid/events.json | media |
| 214 | Global AI Community | umbrella-org | `machine-learning`, `generative-ai` | https://globalai.community/ | alta |
| 215 | Global AI Bootcamp Madrid | conference | `generative-ai`, `azure` | https://globalai.es/ | alta |
| 224 | Granada Jam | tech-meetup | `game-development` | https://granadajam.com/ | alta |
| 229 | Grupo de Usuarios de Joomla de Vigo | collaborative-group | `joomla` | https://www.joomlavigo.es/ | alta |
| 236 | Guadalindie | conference | `game-development`, `indie-games` | https://guadalindie.com/ | alta |
| 242 | HackCS | hacklab | `makerspace`, `robotics`, `3d-printing` | https://wiki.hackerspaces.org/HackCS | media |
| 245 | HackMadrid %27 | tech-meetup | `ethical-hacking`, `cybersecurity` | https://www.meetup.com/es-ES/hackmadrid-27/ | alta |
| 246 | HBSCON | conference | `cybersecurity`, `ethical-hacking` | https://hbscon.com/ | alta |
| 247 | HTML5Spain | tech-meetup | `html`, `css`, `javascript`, `web-performance` | https://www.meetup.com/es-ES/HTML5-Spain/ | alta |
| 252 | Ingeniería Sin Fronteras | umbrella-org | `tech4good` | https://www.isf.es/ | alta |
| 319 | MADE Makerspace | hacklab | `makerspace` | http://made-bcn.org/ | alta |
| 337 | MakespaceMadrid | hacklab | `makerspace` | https://makespacemadrid.org/ | alta |
| 341 | Málaga-AI | tech-meetup | `machine-learning` | https://malaga-ai.community/ | media |
| 345 | Mermelada.tech | tech-meetup | `women-in-tech`, `mentoring` | https://mermeladatech.com/ | alta |
| 352 | MsCoders Madrid | tech-meetup | `csharp` | https://www.meetup.com/es-ES/mscoders/ | media |
| 370 | NSCoder Night Madrid | tech-meetup | `ios`, `macos` | https://www.meetup.com/nscoder-night-madrid/ | alta |
| 371 | NSSpain | conference | `ios`, `macos` | https://2024.nsspain.com/ | alta |
| 386 | PHPMad | tech-meetup | `php` | https://www.meetup.com/phpmad/events/304894313/ | alta |
| 390 | Pica Pica HackLab | hacklab | `free-software`, `tech-ethics`, `digital-activism` | http://www.picahack.org/ | alta |
| 394 | ProductTank Málaga | tech-meetup | `product-management` | https://www.meetup.com/producttank-malaga/ | alta |
| 398 | PyCon España | conference | `python` | https://2026.es.pycon.org/ | alta |
| 407 | Python Málaga | tech-meetup | `python` | https://www.meetup.com/es-ES/python_malaga/ | alta |
| 412 | Red Hat User Group Community | umbrella-org | `open-source` | https://www.redhat.com/en/red-hat-user-group/europe-middle-east-africa | media |
| 429 | South Summit | conference | `startups` | https://www.southsummit.io/ | alta |
| 430 | Spring I/O | conference | `java` | https://2025.springio.net/ | alta |
| 431 | Startup Oasis | tech-meetup | `startups` | https://www.meetup.com/startup-oasis/ | alta |
| 435 | SVQJUG | tech-meetup | `java` | https://www.meetup.com/svqjug | alta |
| 438 | Sysarmy | umbrella-org | `sysadmin` | https://sysarmy.com/ | alta |
| 441 | TAI Granada | conference | `machine-learning` | https://taigranada.com/ | media |
| 446 | TenerifeDev | tech-meetup | `csharp` | https://www.meetup.com/TenerifeDev/ | alta |
| 456 | Valencia Interactive | tech-meetup | `game-development` | https://www.meetup.com/valenciainteractive/ | alta |
| 457 | VDS | conference | `startups` | https://vds.tech/ | alta |
| 458 | viCON | conference | `cybersecurity` | https://www.vicon.gal/ | alta |
| 483 | Wordcamp | umbrella-org | `wordpress` | https://wordcamp.org/ | alta |
| 487 | Wordcamp Sevilla | conference | `wordpress` | https://sevilla.wordcamp.org/2024/ | alta |
| 535 | Yes we tech | tech-meetup | `women-in-tech`, `stem` | https://www.yeswetech.org/ | alta |
| 549 | Women Techmakers Barcelona | tech-meetup | `women-in-tech` | https://www.wtmbarcelona.com/ | alta |
| 560 | Beers Storming | tech-meetup | `machine-learning`, `blockchain` | https://beersstorming.com/ | media |
| 570 | Python Sevilla | tech-meetup | `python` | https://www.meetup.com/es-es/python-sevilla/ | alta |
| 571 | Programamos | collaborative-group | `stem` | https://programamos.es/ | media |
| 583 | Saturdays.AI | umbrella-org | `machine-learning`, `tech4good` | https://saturdays.ai/cities/ | media |
| 584 | Rural Hackers | collaborative-group | `tech4good` | https://ruralhackers.com/ | media |
| 585 | HackBcn | conference | `cybersecurity`, `ethical-hacking` | https://hackbcn.org/ | alta |
| 587 | GDG Alicante | tech-meetup | `android`, `flutter`, `gcp`, `machine-learning` | https://eventos.wiki/organizations/gdg-alicante/events.json | media |
| 595 | AI Summit Barcelona | conference | `machine-learning` | https://aisummitbarcelona.com/ | media |
| 599 | Upscale Conf | conference | `generative-ai` | https://www.upscaleconf.com/ | alta |
| 613 | GDG Barcelona | tech-meetup | `android`, `kotlin`, `flutter`, `dart`, `angular` | https://www.meetup.com/es-ES/gdg-barcelona/ | media |

Notas sobre las de confianza media:

- **GDG Madrid, Alicante y Barcelona**: sus canales nombran las tecnologías de Google con las que trabajan. Los otros GDG no las nombran y van en la sección 2. Esto deja a la familia GDG con un criterio desigual: conviene una decisión editorial común (ver sección 2).
- **IA (Málaga-AI, TAI Granada, AI Summit Barcelona, Saturdays.AI, BeersStorming)**: el catálogo no tiene una etiqueta genérica de inteligencia artificial, así que se ha usado `machine-learning`, el término más cercano. Ver sección 3.
- **Databeers Madrid**: la web (tumblr) describe el grupo, pero no enseña fechas recientes.
- **BSides Barcelona**: la web solo tiene el título. La marca BSides es, por definición, de seguridad.
- **/dev/null talks**: la divulgación es generalista. Se etiqueta `diversity` porque el grupo declara como objetivo dar voz a colectivos infrarrepresentados. También es candidata a generalista.

## 2. Fichas sin etiquetar (81)

### 2.1 Candidatas a generalista (32)

No se ha marcado `matchesAllTags`, porque esa es una decisión editorial.

| id | Nombre | Motivo |
|---|---|---|
| 55 | BCN Engineering | Comunidad de ingeniería de software de Barcelona sin un tema concreto |
| 62 | BiznagaFest | Conferencia: DevOps, backend, frontend, IA y blockchain |
| 72 | Comunidades técnicas en Málaga | Meta-comunidad local |
| 135 | DevBcn | Seis tracks: backend, frontend, IA, cloud y liderazgo (con raíz Java/JVM) |
| 175 | ETSIITTech_Club | Club universitario generalista (retos de Advent of Code) |
| 177 | Extremadura Digital Day | "Tecnología, innovación y desarrollo digital" |
| 198 | GDG Granada | Topics: cloud, IA, backend, frontend y soft skills |
| 200 | GDG Jaén | DevFest sobre IA, web, móvil y cloud |
| 203 | GDG Málaga | "Tecnologías de Google y cualquier actividad informática" |
| 205 | GDG Ponferrada | La web no declara un tema |
| 206 | GDG Sevilla | "Tecnologías proporcionadas por Google", sin concretar |
| 543 | GDG Menorca | Solo la descripción tipo de GDG |
| 237 | Guarandinga Tech | "Tecnologías de programación, arquitectura y desarrollo" |
| 243 | Hackers Week | Semana cultural de la ETSII de Málaga |
| 249 | IBM Groups | Paraguas de grupos de usuarios de IBM de todos los temas |
| 297 | Intellias Spain Tech Talks | Charlas de empresa sin tema fijo |
| 328 | Madrid Tech Show | Feria multisectorial: IA, cloud, ciberseguridad, ecommerce… |
| 329 | Madrid Tech Talks | "Comunidad tech en Madrid" (web solo archivada; ver sección 4) |
| 368 | nosday | Historias de proyectos, sin tema técnico fijo |
| 460 | Vigo Tech Alliance | Federación de comunidades |
| 530 | Wunderdog Málaga Meetup | Grupo de una consultora (ver sección 4) |
| 531 | XantarDev | Comunidad técnica gallega generalista |
| 532 | XauenDevs | Comunidad de desarrollo de Jaén |
| 548 | Tech Barcelona | "Tecnología e innovación del ecosistema local" |
| 556 | DevMad! Developers | Developers de Madrid de habla inglesa |
| 557 | Valencia Codes | Comunidad tech de habla inglesa |
| 588 | MultitecUA | Asociación de estudiantes: hackathones, jams y cohetería |
| 596 | CODE FEST | Evento de tecnología y empleabilidad de una academia |
| 672 | HackSpain | Hackathon juvenil multitemático |
| 673 | HackUPC | Hackathon estudiantil multitemático |
| 580 | Bitnami by VMware Sevilla | "Desarrollo de software y cloud computing", sin concretar |
| 251 | Indismatic | "Divulgación de las TIC" en general |

**Decisión pendiente sobre los GDG.** Hay dos opciones coherentes: (a) todos los GDG con un conjunto mínimo común (`gcp`, `android`, `flutter`), o (b) todos como generalistas. Hoy el dataset mezcla las dos: GDG La Rioja tiene `[gcp]` y GDG Toledo tiene diez etiquetas.

### 2.2 Falta una etiqueta en el catálogo (23)

Los detalles están en la sección 3.

| id | Nombre | Etiqueta que falta |
|---|---|---|
| 10 | Agile Alliance | agile |
| 11 | Agile Aragón | agile |
| 13 | Agile Open Spain (AOS) | agile |
| 14 | Agile Spain | agile |
| 15 | Agile Sur | agile |
| 320 | Madriagil | agile |
| 29 | APIAddicts | APIs / integración |
| 30 | APIAddictsDays | APIs / integración |
| 353 | Mulesoft Barcelona | APIs / integración (MuleSoft) |
| 354 | Mulesoft Madrid | APIs / integración (MuleSoft) |
| 355 | MuleSoft Meetups | APIs / integración (MuleSoft) |
| 356 | Mulesoft Murcia | APIs / integración (MuleSoft) |
| 357 | Mulesoft Sevilla | APIs / integración (MuleSoft) |
| 358 | Mulesoft Valencia | APIs / integración (MuleSoft) |
| 409 | QA Málaga | testing / QA |
| 586 | #VLCTesting | testing / QA |
| 574 | Salesforce Developer Group, Sevilla | Salesforce |
| 174 | Elastic Local Meetups | Elasticsearch / búsqueda |
| 465 | Wasm I/O | WebAssembly |
| 313 | LangDev Conference | ingeniería de lenguajes / DSL |
| 240 | HackathonLovers | hackathones (cultura) |
| 111 | Coruña Bloggers | blogging |
| 434 | Subflash Summer Workshops | desarrollo web (genérico): web, diseño y multimedia sin un stack concreto |

QA Málaga declara además CI/CD. No se le ha puesto `ci-cd`, porque su tema principal es el testing.

### 2.3 Sin información suficiente o canales caídos (26)

| id | Nombre | Motivo |
|---|---|---|
| 19 | AI4MED - IA para medicina | La URL es una copia en archive.org, y lo que guarda es "Website Suspended". Solo cuenta con `topics` |
| 22 | Alhambra Hub | El dominio está en venta |
| 33 | Asociación Atlantics | Asociación de familias sobre seguridad digital en la crianza. Ninguna etiqueta encaja sin forzar |
| 34 | Asociación Ciberseguridad Y Hacking Ético Asturias | El Linktree no describe nada y el resto son redes bloqueadas. El nombre sugiere `cybersecurity` y `ethical-hacking`, pero falta confirmarlo en un canal |
| 117 | CrossOver | Asociación cultural de ocio (FicZone, Japón en Granada). No es una comunidad tech |
| 121 | Cyberhippietotalism | La base de Canarias ya no existe y ahora operan en México y Cuba |
| 219 | Google Developer Student Clubs Spain | Solo tiene X y YouTube |
| 222 | Granada Gaming | Festival de jugadores (torneos, retro). No es de desarrollo |
| 223 | Granada Interactiva | El Meetup no existe. "Tecnologías interactivas" es ambiguo |
| 227 | GranadaJUG | El Meetup no existe y es su único canal |
| 250 | Impulsar.ai | El dominio no resuelve |
| 314 | Latinas in Tech Madrid | La copia en archive.org está vacía |
| 316 | LibreLabGRX | La web da 404. El resto son redes bloqueadas |
| 338 | Málaga Indie Hackers | El Meetup no existe |
| 347 | Midudev | Solo tiene Discord |
| 349 | MorcillaConf | La web no tiene contenido |
| 351 | Mouredev | Solo tiene Discord |
| 385 | PHP Coruña | El Meetup no existe y es su único canal |
| 414 | RioJakers | El GitHub no tiene descripción |
| 436 | SVQTech | La web está desactivada |
| 442 | Tech Club Asturias | La URL es una copia en archive.org que no carga (429) |
| 551 | Galstech | El Meetup no existe |
| 561 | Tech Riders | La web da 404 y el Meetup no existe |
| 568 | MongoDB Sevilla | El Meetup no existe |
| 590 | Productbeers | Fourvenues bloquea el acceso y archive.org devuelve 429. Solo cuenta con `topics` |
| 593 | DisiTech | Solo tiene LinkedIn |

## 3. Etiquetas que faltan en el catálogo

Solo se proponen las que usarían al menos 3 comunidades de este lote.

| Propuesta | Comunidades | Nota |
|---|---|---|
| `agile` (Agile / metodologías ágiles) | 10, 11, 13, 14, 15, 320. También encajaría en SVQJUG (435) | Es la carencia más clara: seis fichas que solo tratan de esto |
| `apis` (APIs e integración) | 29, 30, 353, 354, 355, 356, 357, 358 | MuleSoft se describe como "API, Microservices and MuleSoft-focused" |
| `artificial-intelligence` (IA en general) | 214, 341, 441, 583, 595, 560, y AI4MED (19) si se confirma | Hoy se ha usado `machine-learning` como aproximación. Con la etiqueta genérica, esas fichas deberían revisarse |

No llegan al mínimo de 3 en este lote: testing/QA (2: 409 y 586; puede que haya más fuera del lote), desarrollo web genérico (434; Front Developers Madrid y HTML5 Spain se cubren con `html`, `css` y `javascript`), Salesforce, Elasticsearch, WebAssembly, ingeniería de lenguajes, blogging y cultura hackathon.

`open-knowledge` (entró en `master` con `f55d796`, después de este etiquetado): se repasaron las 81 fichas sin etiquetar contra sus sinónimos (Wikipedia, Wikidata, OpenStreetMap, cultura libre, editatón…). Ninguna encaja, así que no cambia nada de lo anterior ni de esta lista.

## 4. Errores en otros campos (sin corregir)

**Estado dudoso o canal muerto**

- La `communityUrl` apunta a una copia en archive.org, así que el sitio en vivo ya no existe, pero el estado sigue en `active`: 19 AI4MED ("Website Suspended"), 314 Latinas in Tech Madrid, 329 Madrid Tech Talks, 442 Tech Club Asturias y 590 Productbeers (canal `web`).
- El dominio está en venta, desactivado o no resuelve: 22 Alhambra Hub, 436 SVQTech y 250 Impulsar.ai.
- El Meetup no existe: 11 Agile Aragón, 29 APIAddicts, 223 Granada Interactiva, 227 GranadaJUG, 240 HackathonLovers, 338 Málaga Indie Hackers, 385 PHP Coruña, 551 Galstech, 561 Tech Riders y 568 MongoDB Sevilla.
- La página de MuleSoft da 404: 356 Murcia y 357 Sevilla.
- 316 LibreLabGRX y 561 Tech Riders: la web da 404.
- 13 AOS: la edición de 2026 se ha cancelado.
- 487 Wordcamp Sevilla: la URL y el feed van de 2023 a 2024, sin edición posterior a la vista.
- 121 Cyberhippietotalism: la base de Canarias ha desaparecido y ahora operan en México y Cuba. Conviene revisar el estado y la ubicación.
- 130 Databeers Madrid: la web no enseña actividad reciente.

**URLs mejorables**

- 132 Databeers Valencia: el certificado TLS ha caducado, aunque la web está activa (último evento el 26/11/2026).
- 174 Elastic Local Meetups: una de las URLs es la página de eventos de Meetup en Bangkok.
- 386 PHPMad: la `communityUrl` apunta a un evento concreto de 2024, no al grupo. Puede estar duplicada con **PhpMadrid**, que ya está etiquetada `[php]`.
- 549 Women Techmakers Barcelona: `womentechmakersbcn.github.io` redirige a `wtmbarcelona.com`.
- 530 Wunderdog Málaga Meetup: el grupo de Meetup se llama ahora "Sevendos Málaga Events" y es de una consultora.
- 252 Ingeniería Sin Fronteras: el validador avisa de que `locations[0]` junta varias comunidades autónomas en una sola sede.

**Tipo o encaje dudoso**

- 222 Granada Gaming tiene tipo `tech-meetup`, pero es un festival anual de videojuegos para jugadores. Lo organiza CrossOver (117), que es una asociación cultural de ocio. Ninguna de las dos es una comunidad tech.
- 123 Danaus tiene tipo `hacklab`, pero es una empresa maker itinerante de talleres STEAM para niños.
- 33 Asociación Atlantics: es una asociación de familias sobre seguridad digital en la crianza. Su encaje en el directorio es dudoso.
- 172 E-Show y 328 Madrid Tech Show son ferias comerciales (IFEMA, expositores), no conferencias de comunidad.
- 438 Sysarmy: la comunidad es argentina y su Meetup está en Buenos Aires. Conviene confirmar que tiene actividad en España.
- 188 Front Developers Madrid y 247 HTML5 Spain tienen en Meetup la misma descripción, palabra por palabra. Probablemente las organiza la misma gente.
- 219 Google Developer Student Clubs Spain: el programa se ha renombrado a "GDG on Campus".

## 5. Totales

| | Fichas |
|---|---|
| Cumplían las condiciones | 156 (81 tech-meetup, 32 conference, 16 umbrella-org, 9 collaborative-group, 7 hacklab, 6 mutual-aid, 3 meta-community, 2 hackathon) |
| Etiquetadas | **75** (52 de confianza alta y 23 de confianza media) |
| Sin etiquetar | **81**: 32 candidatas a generalista, 23 a las que les falta una etiqueta del catálogo y 26 sin información o con canales caídos |

Por tipo, las etiquetadas son 36 tech-meetup, 18 conference, 10 umbrella-org, 6 hacklab y 5 collaborative-group. Las mutual-aid, meta-community y hackathon se han quedado todas sin etiquetar.
