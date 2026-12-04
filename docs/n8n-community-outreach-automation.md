# Automatizacion en n8n para validar comunidades

Este documento propone una automatizacion casi completa para el outreach de comunidades no validadas.

Objetivo operativo:

- Excluir comunidades con `status = inactive`.
- Priorizar comunidades con email.
- Automatizar primeros contactos y recordatorios.
- Registrar respuestas sin trabajo manual o con el minimo posible.
- Dejar los casos sin email fuera del envio automatico y registrarlos para una segunda fase.

## Resumen de la arquitectura

Recomiendo **3 workflows** en n8n:

1. **Sync targets**
   - Descarga `communities.json`
   - Filtra solo `humanValidated = false` y `status != inactive`
   - Clasifica canal principal
   - Sincroniza una hoja de control

2. **Send outreach**
   - Lee la hoja de control
   - Envia el primer email automaticamente
   - Envia recordatorios a 7-10 dias y 21-30 dias
   - Marca fecha, numero de intentos y siguiente accion

3. **Process replies**
   - Escucha respuestas en el buzon
   - Extrae el `communityId` desde el asunto
   - Marca la comunidad como `replied`
   - Guarda extracto de la respuesta y fecha

## Por que asi

- El nodo **Send Email** de n8n soporta SMTP y tambien `Send and Wait for Response`, pero la documentacion indica una limitacion importante: no soporta cabeceras `In-Reply-To` ni `References`, asi que el threading de email no es fiable con SMTP. Fuente: [Send Email](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.sendemail/).
- Para capturar respuestas de forma robusta, es mejor combinar envio SMTP con un workflow aparte usando **Email Trigger (IMAP)**. Fuente: [Email Trigger (IMAP)](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.emailimap/).
- Para evitar saturar el servidor de correo o limites del proveedor, conviene usar lotes y pausas con **Loop Over Items** y **Wait**. Fuente: [Handling API rate limits](https://docs.n8n.io/integrations/builtin/rate-limits/) y [Loop Over Items](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.splitinbatches/).
- Para el estado operativo y trazabilidad, una hoja en Google Sheets funciona bien y n8n soporta `Append or Update Row`. Fuente: [Google Sheets](https://docs.n8n.io/integrations/builtin/app-nodes/n8n-nodes-base.googlesheets/) y [Sheet operations](https://docs.n8n.io/integrations/builtin/app-nodes/n8n-nodes-base.googlesheets/sheet-operations/).

## Configuracion minima

Necesitas estas credenciales en n8n:

- `Send Email (SMTP)` para enviar correos.
- `Email Trigger (IMAP)` para leer respuestas.
- `Google Sheets` para la hoja de control.

Variables recomendadas:

- `COMMUNITIES_JSON_URL`
  - Valor sugerido: `https://raw.githubusercontent.com/ComBuildersES/communities-directory/master/public/data/communities.json`
- `DIRECTORY_BASE_URL`
  - Valor sugerido: `https://combuilderses.github.io/communities-directory/`
- `FROM_EMAIL`
  - Ejemplo: `Community Builders <communitybuilders.es@gmail.com>`
- `REPLY_TO_EMAIL`
  - Ejemplo: `communitybuilders.es@gmail.com`

## Hoja de control recomendada

Crea una hoja llamada `community_outreach` con estas columnas:

- `id`
- `name`
- `status`
- `location`
- `community_url`
- `edit_url`
- `primary_channel`
- `primary_contact`
- `contact_email`
- `other_urls`
- `outreach_status`
- `touch_count`
- `first_contact_at`
- `last_contact_at`
- `next_contact_due`
- `last_reply_at`
- `reply_excerpt`
- `human_review_needed`
- `notes`

Valores utiles para `outreach_status`:

- `pending_email`
- `pending_manual`
- `sent_1`
- `sent_2`
- `sent_3`
- `replied`
- `bounced`
- `skip`

## Workflow 1: Sync targets

Trigger recomendado:

- `Schedule Trigger`
  - 1 vez al dia, por ejemplo 06:00 Europe/Madrid

Nodos:

1. `Schedule Trigger`
2. `HTTP Request`
   - Metodo: `GET`
   - URL: `{{$env.COMMUNITIES_JSON_URL}}`
   - Response Format: `JSON`
3. `Code` con este script:

```javascript
const communities = Array.isArray($json) ? $json : [];

const websiteKeys = new Set(["web", "website", "homepage"]);
const socialPriority = [
  "linkedin",
  "instagram",
  "bluesky",
  "mastodon",
  "twitter",
  "telegram",
  "discord",
  "slack",
  "whatsapp",
  "facebook",
  "github",
  "youtube",
  "eventsUrl",
  "linkAggregator",
];

function clean(value = "") {
  return typeof value === "string" ? value.trim() : "";
}

function parseEmails(raw = "") {
  return clean(raw).split(/[;,]/).map((item) => item.trim()).filter(Boolean);
}

function getEntries(urls = {}) {
  return Object.entries(urls)
    .filter(([, value]) => clean(value))
    .map(([key, value]) => ({ key, value: clean(value) }));
}

function pickPrimarySocial(entries) {
  for (const key of socialPriority) {
    const found = entries.find((entry) => entry.key === key);
    if (found) return found;
  }
  return entries[0] ?? null;
}

return communities
  .filter((community) => community.humanValidated === false)
  .filter((community) => community.status !== "inactive")
  .map((community) => {
    const entries = getEntries(community.urls || {});
    const emails = parseEmails(community.contactInfo);
    const social = entries.filter((entry) => !websiteKeys.has(entry.key));
    const website = entries.find((entry) => websiteKeys.has(entry.key))?.value || clean(community.communityUrl);
    const primarySocial = pickPrimarySocial(social);

    let primaryChannel = "manual";
    let primaryContact = "";
    let outreachStatus = "pending_manual";

    if (emails.length) {
      primaryChannel = "email";
      primaryContact = emails[0];
      outreachStatus = "pending_email";
    } else if (primarySocial) {
      primaryChannel = primarySocial.key;
      primaryContact = primarySocial.value;
    } else if (website) {
      primaryChannel = "web";
      primaryContact = website;
    }

    return {
      json: {
        id: String(community.id),
        name: clean(community.name),
        status: clean(community.status),
        location: clean(community.location),
        community_url: clean(community.communityUrl),
        edit_url: `${$env.DIRECTORY_BASE_URL}?edit=${community.id}`,
        primary_channel: primaryChannel,
        primary_contact: primaryContact,
        contact_email: emails[0] || "",
        other_urls: entries.map((entry) => `${entry.key}:${entry.value}`).join(" | "),
        outreach_status: outreachStatus,
        touch_count: 0,
        first_contact_at: "",
        last_contact_at: "",
        next_contact_due: "",
        last_reply_at: "",
        reply_excerpt: "",
        human_review_needed: primaryChannel === "email" ? "false" : "true",
        notes: "",
      },
    };
  });
```

4. `Google Sheets`
   - Resource: `Sheet Within Document`
   - Operation: `Append or Update Row`
   - Match column: `id`

Resultado:

- La hoja se convierte en la fuente operativa de la campana.
- Las comunidades sin email quedan registradas, pero no se envian automaticamente.

## Workflow 2: Send outreach

Trigger recomendado:

- `Schedule Trigger`
  - Cada dia a las 09:00 Europe/Madrid

Nodos:

1. `Schedule Trigger`
2. `Google Sheets`
   - Operation: `Get Row(s)`
3. `Code` para decidir a quien enviar hoy:

```javascript
function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function addDays(dateIso, days) {
  const d = new Date(`${dateIso}T09:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const today = todayIso();

return items
  .map((item) => item.json)
  .filter((row) => row.primary_channel === "email")
  .filter((row) => row.outreach_status !== "replied")
  .filter((row) => row.outreach_status !== "skip")
  .filter((row) => {
    if (!row.first_contact_at) return true;
    return row.next_contact_due && row.next_contact_due <= today;
  })
  .filter((row) => Number(row.touch_count || 0) < 3)
  .map((row) => {
    const touchCount = Number(row.touch_count || 0);
    const nextTouchCount = touchCount + 1;
    const nextDue = nextTouchCount === 1
      ? addDays(today, 8)
      : nextTouchCount === 2
        ? addDays(today, 14)
        : "";

    const subject = `[CBID:${row.id}] Validacion de vuestra comunidad en el directorio de Community Builders`;

    const text = nextTouchCount === 1
      ? `Hola,\n\nte escribo desde Community Builders porque hemos incluido ${row.name} en el directorio abierto de comunidades tecnologicas de Espana:\n${row.edit_url}\n\nNos gustaria validar si la informacion sigue vigente. Si quereis, podeis responder a este correo con correcciones o editar directamente la ficha.\n\nSi no usais GitHub, podeis responder por email y nos encargamos nosotras/os.\n\nMuchas gracias.\n`
      : nextTouchCount === 2
        ? `Hola,\n\nos escribimos de nuevo por si se os paso el mensaje anterior sobre la ficha de ${row.name} en el directorio de Community Builders:\n${row.edit_url}\n\nSi os viene bien, basta con responder a este correo con cualquier correccion o confirmacion.\n\nGracias.\n`
        : `Hola,\n\nultimo recordatorio sobre la ficha de ${row.name} en el directorio de Community Builders:\n${row.edit_url}\n\nSi no recibimos respuesta, dejaremos la ficha como pendiente de validacion humana por el momento.\n\nGracias por vuestro tiempo.\n`;

    return {
      json: {
        ...row,
        send_subject: subject,
        send_text: text,
        next_touch_count: nextTouchCount,
        computed_next_due: nextDue,
        computed_status: `sent_${nextTouchCount}`,
        today,
      },
    };
  });
```

4. `Limit`
   - Max Items: `25`
   - Para no disparar toda la base de golpe

5. `Loop Over Items`
   - Batch Size: `1`

6. `Send Email`
   - To: `={{ $json.contact_email }}`
   - From: `={{ $env.FROM_EMAIL }}`
   - Reply To: `={{ $env.REPLY_TO_EMAIL }}`
   - Subject: `={{ $json.send_subject }}`
   - Email Format: `Text`
   - Text: `={{ $json.send_text }}`

7. `Wait`
   - 2 o 3 segundos

8. `Google Sheets`
   - Operation: `Append or Update Row`
   - Match column: `id`
   - Actualiza:
     - `touch_count = {{$json.next_touch_count}}`
     - `outreach_status = {{$json.computed_status}}`
     - `first_contact_at = {{$json.first_contact_at || $json.today}}`
     - `last_contact_at = {{$json.today}}`
     - `next_contact_due = {{$json.computed_next_due}}`

## Workflow 3: Process replies

Trigger recomendado:

- `Email Trigger (IMAP)`
  - Mailbox: `INBOX`
  - Action: `Mark as Read`
  - Format: `Simple` o `Resolved`

Nodos:

1. `Email Trigger (IMAP)`
2. `Code` para extraer el `communityId`:

```javascript
const subject = $json.subject || "";
const text = $json.textPlain || $json.text || "";
const from = $json.from?.text || $json.from || "";

const match = subject.match(/\\[CBID:(\\d+)\\]/);
if (!match) {
  return [{
    json: {
      unmatched: true,
      from,
      subject,
      reply_excerpt: text.slice(0, 500),
    },
  }];
}

return [{
  json: {
    id: match[1],
    unmatched: false,
    from,
    subject,
    last_reply_at: new Date().toISOString().slice(0, 10),
    reply_excerpt: text.slice(0, 1000),
    outreach_status: "replied",
    human_review_needed: "true",
  },
}];
```

3. `IF`
   - Si `unmatched = true`
4. Rama `true`
   - `Google Sheets` o `Send Email` interno para avisar
5. Rama `false`
   - `Google Sheets`
   - Operation: `Append or Update Row`
   - Match column: `id`

Resultado:

- Cualquier respuesta queda marcada automaticamente.
- Luego ya puedes revisar solo las filas con `outreach_status = replied`.

## Casos sin email

Mi recomendacion es **no automatizar redes sociales ni formularios web en la primera version**.

Motivos:

- Es mas fragil.
- Puede rozar spam o automatizacion poco deseable.
- Requiere integraciones muy distintas segun canal.

En vez de eso:

- deja `human_review_needed = true`
- filtra por `primary_channel != email`
- genera una vista en la hoja para segunda fase manual

## Nivel real de automatizacion

Con esta arquitectura, lo manual se reduce a:

1. Configurar 3 credenciales.
2. Crear la hoja.
3. Importar o montar 3 workflows.
4. Revisar las respuestas que entren.

Todo lo demas puede quedar automatizado:

- sincronizacion de objetivos
- exclusion de inactivas
- primeros envios
- recordatorios
- marcaje de respuestas

## Recomendacion practica

Empezaria asi:

1. Activar solo `Sync targets`
2. Revisar 20 filas en la hoja
3. Activar `Send outreach` con `Limit = 10`
4. Validar entregabilidad y tono
5. Subir el limite a `25` o `50` al dia
6. Activar `Process replies`

## Si quieres que lo deje mas cerrado

Puedo prepararte lo siguiente en el siguiente paso:

- un JSON de workflow para importar en n8n
- una version adaptada a Gmail en vez de SMTP generico
- una version adaptada a Google Sheets o Airtable
- una version que lea directamente el CSV generado en este repo en vez de `communities.json`
