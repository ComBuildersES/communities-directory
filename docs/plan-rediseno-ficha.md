# Rediseño de la ficha de comunidad (CommunityModal)

Decisiones tomadas con @hhkaos el 03/12/2026, sobre las capturas de la iteración anterior.
Este documento es el acuerdo de diseño; la implementación va por fases al final.

## El problema de raíz

La ficha tenía **dos sistemas de maquetación mezclados**:

- Cajas-acordeón con borde y cabecera (`details.community-modal-disclosure`): *Más sobre la
  comunidad*, *Enlaces y contacto*, *Eventos*, *Sobre esta ficha*.
- Secciones planas sin caja (`.community-modal-section`): descripción, *De qué va*,
  *Organizada por*, *Organiza*, *Parte de la red*, *Comunidades fusionadas*, hijas.

Lo importante (descripción, temáticas) iba desnudo y lo secundario (datos del registro) iba en
caja con cromo, así que el peso visual decía lo contrario de la jerarquía. Y como todas las
cajas pesaban igual, la ficha se leía como un panel de administración en vez de como la
presentación de una comunidad. Casi todos los síntomas reportados salen de ahí.

**Un solo sistema: secciones planas separadas por línea fina.** El borde de caja deja de ser
decoración y pasa a significar una cosa concreta: un aviso (fusión, ficha pendiente).

## El orden

El de siempre —qué es → de qué va → dónde encontrarlos → eventos → relaciones → colaborar—
con participación y Community Builders colocados en su sitio:

```
[cabecera]  logo · nombre · cerrar
[avisos]    fusionada / ficha pendiente de revisar     ← lo único con caja
            identidad en prosa + descripción
DE QUÉ VA           temáticas · para quién
ENLACES Y CONTACTO  un chip por canal
CÓMO PARTICIPAR     qué aceptan + por dónde se pide     ← sale de "De qué va"
PRÓXIMOS EVENTOS    carrusel + atribución en el título
DATOS DE LA COMUNIDAD   estado · tipo · formato · idiomas · sedes
COMUNIDADES RELACIONADAS   todas las relaciones, filas iguales
COMMUNITY BUILDERS  la invitación a la red
▸ Sobre esta ficha  calidad del dato, revisión
[barra fija]  [✎ Editar/Revisar ficha]        [⌁ Compartir]
```

## Las decisiones, una a una

### 1. Secciones planas, no cajas

Título en versalita pequeña + `hr` fina. Sin fondo, sin borde, sin padding de caja. La ficha
mediana (0,6 pantallas de contenido real) deja de parecer un acordeón vacío.

La caja se reserva para los avisos: el banner de fusión y el de ficha pendiente de revisar.
Cuando todo lleva borde, el borde no avisa de nada.

### 2. Todas las secciones se pliegan, en los dos tamaños

**Corregido el 03/12 a mitad de la implementación.** La primera versión plegaba sólo las tres
de abajo y sólo por debajo de 768px. El razonamiento era contar pulsaciones: si todo se pliega,
quien abre una ficha en el móvil se encuentra una lista de títulos y tiene que pulsar tres o
cuatro veces para leer lo que ha venido a leer.

Pero eso dejaba **dos mecanismos en la misma tira**: unas secciones eran `<h3>` y otras
`<summary>` con chevron, con la misma letra y el mismo peso. Obligaba a aprender cuáles se
abren, que es el mismo fallo que la ficha tenía antes de todo esto, a menor escala.

La salida no era "colapsar todo", era **un solo mecanismo con defaults distintos**: chevron en
las nueve, y lo que cambia es el estado inicial. Nacen abiertas **descripción** y **de qué va**;
el resto, cerrado, en móvil y en escritorio.

- Las dos que nacen abiertas son las que responden "qué es esto", que es a lo que se viene. Y
  son las que salvan el caso malo: **165 de las 413 activas no tienen ni descripción ni
  temáticas**, y ahí arrancar con todo cerrado deja un índice que al abrirlo está vacío. Con la
  descripción abierta, lo que se ve es el aviso de lo que falta (`resolveFichaGaps`), que es
  justo lo que esa ficha tiene que decir.
- Nada se oculta sin dejar su título visible. Ctrl+F y el traductor del navegador siguen
  funcionando: un `<details>` cerrado sigue en el DOM y la búsqueda del navegador lo abre.
- "Ir a eventos" abre su sección antes de llevar el foco (`head.closest("details")`), porque
  ahora esa sección nace cerrada.
- El aire entre secciones lo pone el borde superior de cada una, no el `gap` del cuerpo: con
  todo plegado, 1rem de hueco convertía el índice en una lista desperdigada.

### 3. Editar y Compartir, en barra fija al pie

Son acciones **de la ficha entera**, no de una sección, y hoy vivían dentro de un colapsable
opcional al final (`community-modal-collaboration-actions`, dentro de `Sobre esta ficha`).

Barra pegada al fondo del modal, fuera del scroll:
`[✎ Editar / Revisar ficha]` a la izquierda, `[⌁ Compartir ▾]` a la derecha.

- La etiqueta cambia con el estado: **Revisar ficha** si `humanValidated === false` (que es lo
  que el proyecto quiere empujar), **Editar** si ya está revisada. Es lo que ya hace hoy.
- En móvil es el patrón esperado y queda a tiro de pulgar.
- El desplegable de compartir ya abre hacia arriba por CSS; al vivir en una barra fija lo sigue
  necesitando, y ahora de verdad (antes estaba al final del scroll).
- La barra ocupa alto fijo: hay que descontarlo del `max-height` del cuerpo, y el
  `scroll-padding-bottom` tiene que evitar que la barra tape lo último de la lista.

### 4. Enlaces: un chip por canal, sin desplegables

El problema no era el diseño, era la **afordancia mixta**: en la misma rejilla convivían
botones que navegan fuera y botones que abren un panel, distinguidos sólo por un chevron de
8px. Y llegar a Discord costaba dos clics.

Cada canal pasa a ser un enlace con icono de plataforma y nombre propio, en fila que envuelve.
Las fichas reales tienen 4-9 canales: caben. Ganancias: una sola afordancia, todo a un clic,
y Ctrl+F encuentra "Discord".

**Rejilla de columnas iguales, no `flex-wrap`** (ajuste del 03/12 tras ver el resultado). Todos
los chips son visualmente idénticos —mismo borde, mismo fondo, mismo color—, así que lo único
que variaba era el ancho; cuando el único eje de variación es el tamaño, el ojo no tiene dónde
anclarse y lee ruido. La envoltura dejaba además borde derecho irregular y un hueco distinto al
final de cada fila. Con columnas iguales (2 en móvil, `auto-fill` desde 150px en el modal ancho)
hay tres alineaciones verticales —icono, nombre y flecha— donde antes no había ninguna. El alto
táctil en móvil baja de 44 a 40px: en la rejilla cada celda mide ~160px de ancho, y lo que cuesta
pulsar es un objetivo estrecho, no uno de 40px de alto.

Las acciones (correo, mapa, agenda) van en **su propia rejilla**, no con un margen suelto dentro
de la de canales: en una rejilla de columnas iguales, un margen en una celda rompe justo la
alineación que la rejilla viene a dar.

- Umbral de corte: a partir de ~10 chips, el excedente va a un único **"+N canales"** que
  expande en el sitio (no un dropdown flotante).
- Esto deja sin uso `resolveUrlGroupDisplay` para este caso, pero **la lógica de agrupación no
  se borra**: el orden de los chips sale de los grupos (Comunidad primero, luego chat, luego
  redes), y la regla de "la URL principal entra como un canal más del grupo Comunidad" sigue
  siendo lo que evita que una ficha se quede sin su web.
- El grupo "Eventos" sigue pintándose dentro de la sección de eventos cuando hay feed, y en
  Enlaces cuando no lo hay. Eso no cambia.
- Correo y "Ver en el mapa" son chips más, al final de la fila (son acciones, no canales: van
  separados por un hueco mayor).

### 5. Eventos: carrusel con los controles junto al evento, y repartido por ámbito

Sobre `OteEvents.jsx`:

- **La atribución cierra la propia línea del evento**, por sus juntas como el nombre, la fecha
  y el sitio. Pasó por tres sitios antes de encontrar el suyo: al **pie** de la sección se leía
  como vocabulario interno cerrando un bloque de contenido (que es como estaba); en la **línea
  del título** competía con él y, en pantalla estrecha, bajaba igualmente a su propia línea y
  empujaba el chevron del `<summary>` a una tercera, con lo que la sección **parecía rota**.
  Dentro de la línea del evento no hace ninguna de las tres cosas.
  - Queda dentro del `aria-live` del carrusel, así que se vuelve a anunciar al cambiar de
    evento. Se asume: el lector repite una coletilla corta, que es menos malo que una
    atribución que ni el teclado ni el lector encuentran cerca de lo que atribuye.
- **Dos botones, uno por ámbito.** "Añadir este evento" vive **dentro de la tarjeta del
  evento**, como un icono en la esquina (`fa-calendar-plus`, con `aria-label` y `title`): así
  la acción está agrupada con lo que actúa y la tarjeta no gana altura. Lleva Google y
  `.ics`; "Suscribirse" va en la línea de abajo, junto a dónde publica la comunidad, con
  la suscripción (`webcal:` + `cid` de Google), el **RSS** y el enlace al lector de OTE. El
  botón único con sus dos cabeceras dentro era el único elemento de la sección que cruzaba la
  frontera entre "este evento" y "toda la agenda" — y suscribirse a dieciséis eventos por
  querer apuntar una fecha es justo el efecto que nadie espera. Abrir uno cierra el otro.
- **La tarjeta y la región `aria-live` dejan de ser el mismo elemento.** Eran uno solo, y por
  eso el botón del evento no podía entrar: un control dentro de una región que se reanuncia
  entera en cada cambio de evento se repite al pasar de uno a otro, y el contenido se
  actualizaría bajo un desplegable abierto. Ahora `.community-modal-ote-card` pinta el recuadro
  y dentro van la región viva y el botón, que queda visualmente dentro y fuera de lo que se
  reanuncia (hay aserción en el test de navegador).
- **RSS** (`convert.opentechevents.org/rss?feed=`, comprobado que existe junto a `/ics` y
  `/schema`): hay quien sigue comunidades desde un lector de feeds y no desde un calendario.
  Mismo patrón que el `.ics` — se construye aquí y sólo se visita al pulsar, así que **no
  reabre** la puerta al widget `<ote-subscribe>`, que sigue descartado.
- **Los canales de agenda usan la misma rejilla que el resto**, con la etiqueta **encima**. El
  problema nunca fue la rejilla: era la etiqueta *al lado*, que dejaba un hueco demasiado
  estrecho para los 150px de columna y colapsaba a una sola, apilando tres chips enormes.
- **"Suscribirse" va en su propia línea y a todo el ancho.** Es *la* acción de la sección, y en
  las fichas sin canales de agenda se quedaba sola y pegada a la izquierda. Así mide lo mismo
  haya canales o no.
- **Los controles `‹ 1/16 ›` bajan a la altura del evento**, a sus flancos, en vez de ir en el
  `<header>` sobre el título. El control tiene que estar donde está lo que controla.
- En móvil los flancos no caben: ahí van debajo del evento, centrados, con el contador en medio.
  El swipe horizontal es un extra deseable, no un requisito.

### 6. Datos de la comunidad: rejilla de celdas, etiqueta encima

Esto es una **ficha técnica** —seis datos del mismo tipo—, y de una ficha técnica se espera
poder barrerla en vertical. La misma rejilla que los canales: celdas de ancho igual, 2 columnas
en móvil y `auto-fill` desde 150px en el modal ancho, con la etiqueta en versalita pequeña
encima del valor.

El bloque era una rejilla **sólo en móvil**: en escritorio pasaba a `flex-wrap`, o sea pares
etiqueta/valor de anchos distintos envueltos en una tira, sin ningún punto de alineación y con
los saltos de línea cayendo donde tocara. De una ficha a otra, "Ámbito" aparecía debajo de un
dato distinto.

- **Las sedes son el único dato que a veces es una frase** —tres ciudades, o la explicación de
  por qué no hay ninguna—, así que a partir de `WIDE_FACT_CHARS` esa celda ocupa la fila entera
  y va la última. Si no, estiraba de alto a sus dos vecinas y partía una ciudad en dos líneas.
  El umbral es de **caracteres, no de número de sedes**: "Madrid" y "San Sebastián de los Reyes"
  son una sede cada una y no ocupan lo mismo.
- Se mantiene la regla de la ficha vacía: **una celda que falta no deja encabezado huérfano**.
- **Sin sedes, la celda no repite lo que ya dice otra celda de la misma rejilla.** "Comunidad
  online: no tiene sede física" iba dos celdas a la derecha de "Formato de eventos: Online", y
  la de paraguas dos a la derecha de "Tipo de comunidad: Organización paraguas" — la misma
  regla que la cabecera aplica con sus badges, que aquí no se había aplicado. Queda un valor de
  dos palabras (`locations.missingShort`) y la frase entera pasa a un tooltip. **Sigue habiendo
  respuesta** a "¿dónde se reúnen?", que es distinto de no pintar la fila.
- **`pending` no se acorta**: "aún no consta dónde se reúne" no lo dice ninguna otra celda y es
  lo que pide ayuda para completar la ficha.
- **No se pinta `n/a`** aunque sea el marcador natural: esa cadena está en `LOCATION_PLACEHOLDERS`,
  la lista cerrada que autoriza a **descartar** una sede al procesar una propuesta. Enseñarla en
  la ficha pone en pantalla justo el texto que el dataset trata como "esto hay que borrarlo", y
  el día que alguien lo copie al formulario se pierde el dato sin aviso.

### 7. Cómo participar: sección propia, y ahí los badges no filtran

`openTo` sale de "De qué va" (que responde de qué trata la comunidad) y pasa a su propia
sección después de Enlaces, junto a su canal: **qué aceptan** y **por dónde se pide**, que son
las dos mitades de la misma pregunta y hoy estaban en el mismo `dd` pero sin nombrar.

**En esta sección los badges dejan de ser botones.** Un chip de temáticas que filtra es
descubrimiento ("más comunidades de Java") y encaja con quien está explorando. Un badge de
"Abierta a" dentro de "Cómo participar" es lo contrario: quien lee ahí quiere **actuar**
(apuntarse), y el clic le cierra la ficha y le reordena el listado por debajo. Era la misma
etiqueta haciendo dos trabajos opuestos según la sección.

Las temáticas y el público **siguen filtrando**: ahí el gesto sí es el que la persona quiere.
Quien busca "todas las que aceptan voluntariado" lo pide desde el panel de filtros, que es
donde se piden los recortes del directorio.

El aviso de `hasOpenToContactGap` ("lo aceptan pero no publican por dónde") vive en esta
sección, que es donde se nota el hueco.

### 8. Comunidades relacionadas: una sección, filas iguales

*Parte de la red* · *comunidades locales* · *Organizada por* · *Organiza* · *Comunidades que se
fusionaron en esta* eran cuatro bloques sueltos con cuatro diseños, flotando entre las cajas.

Pasan a una sección con filas iguales: **rol · nombre · estado**, y el nombre navega a la otra
ficha con `openRelatedCommunity`.

- El **aviso de fusión de la propia ficha sigue arriba del todo**: no es una relación más, es
  una redirección — quien llega por un enlace viejo tiene que poder seguir hasta la comunidad
  viva antes de leer nada.
- Las notas que explican cada vínculo (la de `organizedByNote`, la de `mergedFromBody`) se
  quedan, pero como tooltip sobre el icono de su fila, no como párrafo: eran líneas de letra
  pequeña sobre listas de uno o dos elementos.
- El estado del otro lado se sigue pintando (una asociación dormida que aún saca su
  conferencia), con el mismo atenuado de `community-modal-relation--dimmed`.

### 9. Community Builders: la invitación, no los avatares

Lo que este bloque tiene que hacer es **reclutar**: que quien dinamiza esa comunidad y aterriza
en su ficha entienda que detrás del directorio hay una red de gente que organiza comunidades
tech en español, y que le encantaría tenerle dentro. Eso hoy no se decía en ninguna parte: lo
que había era una rejilla de avatares de GitHub bajo el título "Community Builders", que para
quien no conoce la iniciativa no significa nada.

Sale de "Sobre esta ficha" (donde además descuadraba la ficha en dos columnas) y pasa a sección
propia, antes de "Sobre esta ficha". Dos caras:

- **Sin representantes** — la invitación: qué es Community Builders, en una frase, y el enlace a
  conocer la iniciativa. **Sin número de personas**: una cifra pequeña resta y mantenerla cuesta.
- **Con representantes** — se nombran en una línea discreta (`@hhkaos y @alvarosaugar representan
  a esta comunidad en Community Builders`) y la llamada pasa a "conocer la iniciativa". Los
  avatares de GitHub se retiran: ocupaban el sitio del mensaje y traían una petición a
  `avatars.githubusercontent.com` por cada handle.
- El dato sigue significando lo mismo que antes: hay alguien del programa, activo o pasado. **No
  es autoría de la ficha** y no se escribe "mantenida por".

### 10. Sobre esta ficha: una columna

Deja de tener dos columnas porque deja de tener tres contenidos sin relación entre sí: las
acciones se van a la barra fija (3) y Community Builders a su sección (9). Queda sólo el estado
del dato —revisada el X, pendiente de validación, qué falta— en una columna. Sigue colapsada,
en los dos tamaños: es metadato.

## Lo que NO cambia

- La ficha de una comunidad **fusionada** abre con su banner y sigue siendo enlegable.
- `resolveFichaGaps` / `shouldAnnounceFichaGaps`: el hueco se nombra **en el sitio del texto que
  falta**, no apilado como otro aviso más.
- La identidad en prosa (`resolveIdentityParts`) y la línea de presencia
  (`resolveHeaderPresenceLine`) siguen donde están, con su regla de no repetir los badges.
- `shortDescriptionI18n`: el `lang` en el elemento y el aviso de descripción en otro idioma.
- Nada de pestañas. La ficha mediana cabe en 0,6 pantallas.
- El feed OTE se sigue pidiendo al abrir, y si falla la sección no rompe la ficha.
- `dropdownPlacement` sigue haciendo falta: el desplegable de compartir (ahora en barra fija) y
  el de añadir al calendario siguen pudiendo asomar por abajo.

## Fases — **todas aplicadas** (03/12/2026)

Cada fase se probó antes de pasar a la siguiente (unit + `tests/browser/communityModal.browser.mjs`
a 320 / 390 / 1440px).

1. ✅ **Sistema de secciones.** (revisado: todas plegables, ver 2) Un solo componente de sección (título versalita + separador),
   `<details>` sólo por debajo de 768px para las tres de abajo. Sin mover contenido todavía.
2. ✅ **Barra fija de acciones.** Editar/Revisar + Compartir fuera del scroll; ajuste de alturas
   y del `drop-up` del compartir.
3. ✅ **Enlaces aplanados.** Chips por canal, orden heredado de los grupos, corte en ~10.
4. ✅ **Cómo participar.** Sección propia, badges a etiquetas, canal y aviso de hueco dentro.
5. ✅ **Eventos.** Atribución al título, controles junto al evento, variante móvil.
6. ✅ **Relaciones unificadas.** Una sección, filas iguales, notas a tooltip.
7. ✅ **Community Builders + Sobre esta ficha.** Invitación con sus dos caras; metadato a una
   columna.

### Qué hay que vigilar al tocar esto

- **Probar con fichas vacías, no con las llenas.** La mediana de una activa no tiene ni
  descripción ni temáticas: 165 de 413. Un rediseño que sólo se ve bien en Community Builders
  arregla el percentil 99.
- Casos que tienen que repasarse en cada fase: fusionada · paraguas con hijas · encuentro sin
  canales propios · ficha con feed OTE y sin él · ficha sin logo · ficha sin ubicación ·
  comunidad generalista (`matchesAllTags`) · ficha pendiente de revisar.
- La barra de scroll que aparece al pulsar un desplegable no la detecta ningún test de unidad:
  hay que medir `scrollHeight` del cuerpo antes y después de abrir.

## Dónde quedó cada cosa

| Pieza | Fichero |
|---|---|
| Sección (siempre `<details>`, con `defaultOpen`) | `src/components/CommunityModal/ModalSection.jsx` |
| Aplanado de canales a chips, con corte | `flattenUrlGroups` en `src/lib/communityUrls.js` (+ `tests/communityUrlChips.test.js`) |
| Barra fija de acciones | `.community-modal-actions` en `CommunityModal.jsx` / `.css` |
| Atribución del feed en la línea del título | `sourceMeta` en `OteEvents.jsx`, pintado por `meta` de `ModalSection` |
| Controles del carrusel junto al evento | `.community-modal-ote-nav` (`grid-template-areas`, variante <520px) |
| Fila de relación común | `renderRelation` en `CommunityModal.jsx` |
| Rejilla de datos y celda ancha de sedes | `.community-modal-facts` / `.community-modal-fact--wide` |
| Tarjeta del evento y su región `aria-live` | `.community-modal-ote-card` / `.community-modal-ote-item` |

Lo que se retiró por el camino: `resolveUrlGroupDisplay` ya no lo usa la ficha (sigue exportado
y con test), y con él se fueron el estado `openUrlGroup`, su `useDropUp`, el cierre-al-clicar-fuera
y las clases `community-modal-disclosure*`, `community-modal-two-col`, `community-modal-cb-members`
y `community-modal-cb-avatar`. Las claves `communityModal.cbCta`, `cbCtaLink`, `cbTooltip` y
`githubHandle` se borraron de los dos locales.

## Alineación vertical de las filas etiqueta/valor

`.community-modal-about-row` va **centrada**, no `align-items: start` con un `padding-top`
cosido a mano en el `dt`. Ese padding (0,25rem) estaba calibrado para un chip de otra altura y
dejaba "TEMÁTICAS" y "PARA" **3,4px por encima** de su valor — medido en el navegador. Y no hay
un número que sirva para todas, porque los valores miden 24,8 / 27,6 / 28,7px según sean badge
de `openTo`, chip de tema o chip de enlace. Centrar no depende de la altura de nadie.

- Con el valor en **varias filas** de chips, la etiqueta se centra contra el bloque entero en
  vez de contra la primera fila. Es lo que se aceptó a cambio de que el caso común —una sola
  fila, que es la inmensa mayoría— quede exacto.
- En móvil la fila se apila (etiqueta encima), y ahí el `dt` lleva `align-self: start`.

## Un chip mide lo mismo en toda la ficha

Métricas únicas para `.community-modal-url-chip` y para el botón de la sección de eventos:
`padding: 0.3rem 0.6rem`, `font-size: 0.78rem`, `line-height: 1.4`. Medido en el navegador:
29,1px en los cinco sitios (enlaces, acciones, canales de agenda, suscribirse, cómo participar).

**El alto táctil sólo donde hay dedo.** Por debajo de 768px los chips de las rejillas suben a
`min-height: 40px`; en escritorio no, porque ahí 36px era un botón enorme para un enlace de una
línea y además rompía la igualdad con los de eventos.

### Dos bugs de CSS, no dos números mal puestos

**`box-sizing: content-box`.** Esos chips no eran `border-box`, así que `min-height` fijaba el
alto del **contenido** y el botón acababa midiendo 54,8px con un mínimo de 40 (40 + 12,8 de
padding + 2 de borde). Es lo que hacía que en escritorio se vieran enormes con un mínimo de 36,
y lo que explicaba que tres grupos de chips con el mismo padding declarado midieran
30,3 / 28,7 / 26px.

**`flex-wrap: wrap` heredado en un contenedor en columna.** `.community-modal-ote-actions` trae
`wrap` de su regla base, y `--feed` cambia la dirección a `column` pero lo heredaba. Un flex en
columna con `wrap` reparte el contenido en columnas y estira los ítems a lo alto: la rejilla de
canales pasaba de 29,06 a **64,5px**, y los chips de la sección de eventos se veían altísimos en
escritorio aunque su alto natural fuese el correcto. Se ve midiendo `gridTemplateRows` con y sin
`wrap`; no se ve leyendo el CSS del chip, que estaba bien.

Los dos se arreglan en la causa. Subir o bajar `min-height` a ojo los habría tapado en una ficha
y reabierto en la siguiente.

### Medida, no intuición

Esos chips estaban en `content-box`, así que `min-height` fijaba el alto del **contenido** y el
botón acababa midiendo 54,8px con un mínimo de 40 (40 + 12,8 de padding + 2 de borde). Es lo que
hacía que en escritorio se vieran enormes con un mínimo de 36, y lo que explicaba que tres
grupos de chips con el mismo padding declarado midieran 30,3 / 28,7 / 26px. Comprobado en el navegador: 29,1px en los doce chips de una ficha completa (T3chFest) en
escritorio y 40px en móvil, enlaces y eventos incluidos.

### El título del grupo de eventos se adapta

"Agenda disponible en" es exacto para un Meetup o un eventos.wiki, y falso para un CFP: una
convocatoria de ponencias no es un sitio donde se publique la agenda. Cae en ese grupo porque en
la taxonomía `cfp` tiene `group: "events"`, no porque sea lo mismo.

Tampoco vale sacarlo de ahí: el canal `cfp` es la **puerta permanente** —siempre abierta, sin
fecha— y es otra cosa que la convocatoria de una edición concreta, que la publica el feed con su
plazo y la pinta la tarjeta del evento. Las dos tienen que estar.

Así que el título se adapta y sólo cuando hace falta (`resolveEventsChannelsLabelKey`, pura y con
test): con CFP nombra las dos cosas ("Agenda y convocatorias"), sin él sigue diciendo lo concreto
de siempre en vez de un genérico que no dice nada.

## Una vía para saber cuándo se reúnen es un dato esencial

Falta si la ficha no tiene **ningún** canal del grupo `events` — ni feed OTE, ni Meetup, ni
eventos.wiki, ni Luma, ni Eventbrite, ni página propia. Sale en los tres sitios: el aviso de la
ficha (`resolveFichaGaps`), la lista de "Sobre esta ficha" y el tooltip del logo de la tarjeta
(los dos últimos vienen de `getCommunityCardProgress`, así que basta con añadir el check ahí).

- **No se exige un feed OTE.** Esa regla saltaría en **328 de las 424 activas (77%)**; la de "no
  hay ninguna vía" salta en **125 (29%)**. Es la misma lección que `requiresBranding`: un aviso
  que nadie va a atender esconde los que sí, y eran 95 de 119 advertencias. Además el aviso de
  la ficha sólo enseña tres ítems, así que el del feed taparía a los demás casi siempre.
- **Exentas**: paradas y fusionadas (no organizan nada, y su ficha existe para decir que ya no se
  reúnen) y paraguas (su actividad la organizan sus comunidades, igual que con las sedes).
  `requiresEventsChannel` lo decide, pura y con test.
- **Cuenta como la descripción**, no como `openTo`: dispara el aviso grande por sí sola. Quien
  llega a mirar cuándo se reúnen y no encuentra nada se va con las manos vacías.
- **Efecto colateral medido**: 12 fichas dejan de estar "al día" (de 69 a 57), porque
  `isCommunityCardUpToDate` exige los esenciales completos. Afecta al badge de la tarjeta y al
  orden por defecto. La métrica pública de transparencia **no** cambia: esa cuenta
  `humanValidated`, no el progreso.

## Indicativos en la cabecera de las secciones

Sólo donde **varían** y donde **cambian la decisión de abrir**: número de canales en "Enlaces y
contacto", número de comunidades en "Relacionadas" y **la fecha del próximo** en "Eventos".

- En "Datos" serían siempre los mismos 4-6 campos y en "Cómo participar" siempre 2-3. Un número
  constante es ruido, y enseña a ignorar la esquina donde a veces sí hay información.
- En eventos va la fecha, **no el recuento**: con la sección plegada lo que decide si abrirla es
  "¿hay algo pronto?", y un "16" no responde a eso. Sólo si lo que se lista está por venir — la
  fecha del último celebrado invitaría a abrir una agenda vacía.
- Reutiliza `.community-modal-sec-meta`, el hueco que ya existía para la atribución del feed. La
  etiqueta lleva `flex: 1` para que el indicativo caiga **junto al chevron**: con
  `space-between` y tres elementos se quedaba flotando en mitad de la línea.
- El número cuenta **canales, no acciones**: correo, mapa y el salto a la agenda no son sitios
  de la comunidad.
