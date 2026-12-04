# Plan de contacto para comunidades no validadas

Actualizado automaticamente a partir de `public/data/communities.json`.

## Decision operativa

- **No contactar por defecto a comunidades con `status = inactive`.**
- El outreach se centra en comunidades pendientes de validacion humana con estado `active` o `unknown`.
- Las inactivas se dejan para revision pasiva o limpieza posterior del dataset, no para una campana de contacto inicial.

## Resumen

- Comunidades pendientes de validacion humana: **555**
- Comunidades inactivas excluidas del outreach: **162**
- Comunidades objetivo para contactar ahora: **393**
- Con email disponible: **142**
- Sin email pero con canal social o plataforma: **213**
- Solo con web o URL principal: **38**
- Sin ningun canal en el dataset: **0**

## Orden recomendado de trabajo

1. Empezar por las comunidades con `strategy = email` porque son las mas faciles de validar y dejan rastro.
2. Continuar con `strategy = social`, priorizando LinkedIn, Instagram, Bluesky, Mastodon o X antes que canales efimeros.
3. Despues revisar `strategy = web` buscando formulario de contacto, pagina de equipo o pie de pagina.
4. Dejar `strategy = manual` para investigacion ad hoc.

## Cadencia sugerida

1. Primer contacto.
2. Recordatorio amable a los 7-10 dias.
3. Ultimo intento a los 21-30 dias.
4. Si no hay respuesta, mantener la comunidad como no validada y anotar el intento en tu hoja de seguimiento.

## Que pedirles

- Confirmar si la comunidad sigue activa.
- Corregir nombre, ubicacion, enlaces, formato y estado si hace falta.
- Revisar etiquetas y publico objetivo.
- Confirmar si desean aparecer en el mapa y en el directorio.
- Invitarles a editar directamente o a responder por email si prefieren no usar GitHub.

## Mensaje base por email

Asunto sugerido: `Validacion de vuestra comunidad en el directorio de Community Builders`

```text
Hola {{nombre}},

te escribo desde Community Builders porque hemos incluido {{comunidad}} en el directorio abierto de comunidades tecnologicas de Espana:
{{url_directorio}}

La idea del directorio es facilitar que mas personas descubran comunidades, mejorar la conexion entre iniciativas y mantener un dataset abierto y reutilizable para el ecosistema.

Nos gustaria validar con vosotras/os que la informacion publicada es correcta y sigue vigente. Si quereis, podeis:
- responder a este correo con correcciones o datos actualizados,
- editar directamente la ficha desde la web,
- o enviarnos un JSON / texto con los cambios y lo revisamos nosotras/os.

Los datos del directorio son abiertos y el proyecto esta hecho con vocacion comunitaria y de servicio. Si os apetece contribuir, tambien podeis proponer mejoras o nuevas comunidades.

Si no usais GitHub, no pasa nada: podeis responder a este correo y os ayudamos con la edicion.

Muchas gracias por vuestro trabajo impulsando comunidad.

Un abrazo,
Community Builders
communitybuilders.es@gmail.com
```

## Mensaje corto para redes sociales

```text
Hola. Hemos incluido {{comunidad}} en el directorio abierto de comunidades tecnologicas de Espana de Community Builders. Os importaria revisar si la ficha esta bien y sigue vigente? Si quereis, os paso el enlace para validar o podeis responder por aqui / por email a communitybuilders.es@gmail.com. Gracias.
```

## Mensaje para formulario web o contacto general

```text
Hola,

os escribimos desde Community Builders. Hemos incorporado vuestra comunidad al directorio abierto de comunidades tecnologicas de Espana y nos gustaria validar que la informacion es correcta y esta actualizada.

Si os parece bien, podeis contestarnos por email a communitybuilders.es@gmail.com con cualquier correccion o, si preferis, editar la ficha directamente desde el directorio.

Gracias por vuestro trabajo.
```

## Como pedir contribucion si no usan GitHub

- Compartirles el enlace directo a su ficha o al formulario de alta/edicion.
- Explicarles que no hace falta cuenta de GitHub si prefieren responder por correo.
- Pedirles que copien uno de estos bloques minimos: nombre, ciudad, URL principal, estado, formato, tags y publico.
- Si quieren enviar JSON, aceptar el bloque tal cual por email y revisarlo manualmente antes de incorporarlo.

JSON minimo orientativo:

```json
{
  "name": "Nombre de la comunidad",
  "status": "active",
  "communityType": "tech-meetup",
  "eventFormat": "in-person",
  "location": "Ciudad, Espana",
  "communityUrl": "https://example.org",
  "contactInfo": "hola@example.org",
  "tags": [],
  "targetAudience": [],
  "langs": ["es"]
}
```

## Casos especiales

- Las comunidades inactivas quedan fuera de esta lista operativa. Si mas adelante quieres, podemos preparar un listado aparte solo para auditoria o limpieza.
- Si alguna comunidad con `status = unknown` parece claramente abandonada, conviene revisar primero su actividad reciente antes de escribir.
- La unica comunidad objetivo sin ningun canal en el dataset seria un caso `manual`; si ahora mismo no aparece ninguna, mejor.

## Inventario operativo

El detalle por comunidad esta en [contactos-comunidades-no-validadas.csv](./contactos-comunidades-no-validadas.csv). Este CSV ya excluye las comunidades inactivas.

- `strategy`: email, social, web o manual.
- `primaryChannel`: canal sugerido para el primer contacto.
- `primaryContact`: email o URL principal recomendada.
- `emails`: todos los correos detectados en `contactInfo`.
- `urls`: resto de URLs utiles almacenadas en el dataset.
- `recommendation`: siguiente paso sugerido para esa comunidad.
