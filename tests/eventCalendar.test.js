import { describe, expect, it } from 'vitest';
import {
  buildEventDetailsText,
  buildEventIcs,
  buildFeedCalendarUrls,
  buildGoogleCalendarDates,
  buildGoogleCalendarUrl,
  buildEventIcsFilename,
  buildEventIcsHref,
  escapeIcsText,
  foldIcsLine,
  formatIcsDate,
  wallTimeToUtc,
} from '../src/lib/eventCalendar.js';

const NOW = new Date('2026-06-01T10:00:00Z');

describe('formatIcsDate', () => {
  it('un día suelto es un evento de todo el día', () => {
    expect(formatIcsDate('2026-10-16')).toEqual({ params: ';VALUE=DATE', value: '20261016' });
  });

  // Madrid en junio es UTC+2: las 18:30 locales son las 16:30 UTC.
  it('resuelve la hora local a UTC con la zona del feed', () => {
    expect(formatIcsDate('2026-06-11T18:30', 'Europe/Madrid'))
      .toEqual({ params: '', value: '20260611T163000Z' });
  });

  // En enero Madrid es UTC+1: si la zona se resolviera una sola vez, el cambio de hora
  // metería una hora de error.
  it('acierta al otro lado del cambio de hora', () => {
    expect(formatIcsDate('2026-01-11T18:30', 'Europe/Madrid'))
      .toEqual({ params: '', value: '20260111T173000Z' });
  });

  it('respeta un offset explícito del feed', () => {
    expect(formatIcsDate('2026-06-11T18:30:00+02:00')).toEqual({ params: '', value: '20260611T163000Z' });
  });

  // Sin zona declarada el feed no está diciendo a qué hora absoluta ocurre, así que la hora
  // se deja flotante: la que marque el reloj de quien abra la cita.
  it('deja la hora flotante cuando no hay zona', () => {
    expect(formatIcsDate('2026-06-11T18:30')).toEqual({ params: '', value: '20260611T183000' });
  });

  it('devuelve null sin fecha', () => {
    expect(formatIcsDate('')).toBeNull();
    expect(formatIcsDate(undefined)).toBeNull();
  });
});

describe('wallTimeToUtc', () => {
  it('no revienta con una zona inventada', () => {
    expect(wallTimeToUtc(Date.parse('2026-06-11T18:30Z'), 'Mordor/Barad-dur')).toBeNull();
  });
});

describe('escapeIcsText', () => {
  it('escapa los separadores de campo de iCalendar', () => {
    expect(escapeIcsText('Charlas, talleres; y más\nluego')).toBe('Charlas\\, talleres\\; y más\\nluego');
  });
});

describe('foldIcsLine', () => {
  it('deja en paz lo que cabe', () => {
    expect(foldIcsLine('SUMMARY:Hola')).toBe('SUMMARY:Hola');
  });

  it('pliega por octetos, no por caracteres', () => {
    const folded = foldIcsLine(`SUMMARY:${'á'.repeat(60)}`);
    expect(folded).toContain('\r\n ');
    for (const line of folded.split('\r\n')) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
  });
});

describe('buildEventIcs', () => {
  const event = {
    id: 'https://pyalmeria.example/2026-06-async',
    name: 'PyAlmería — Intro to async/await',
    startDate: '2026-06-11T18:30',
    endDate: '2026-06-11T20:30',
    timezone: 'Europe/Madrid',
    url: 'https://pyalmeria.example/2026-06-async',
    location: { venue: 'El Cable, Almería' },
  };

  it('emite un VEVENT completo', () => {
    const ics = buildEventIcs(event, { now: NOW });

    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('DTSTART:20260611T163000Z');
    expect(ics).toContain('DTEND:20260611T183000Z');
    expect(ics).toContain('UID:https://pyalmeria.example/2026-06-async');
    expect(ics).toContain('DTSTAMP:20260601T100000Z');
    expect(ics).toContain('LOCATION:El Cable\\, Almería');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it('separa las líneas con CRLF, como pide la especificación', () => {
    expect(buildEventIcs(event, { now: NOW }).split('\r\n').length).toBeGreaterThan(10);
  });

  // Inventar dos horas de duración es inventar un dato: el calendario de alguien diría que
  // la quedada acaba a una hora que nadie ha anunciado.
  it('omite DTEND cuando el feed no lo trae', () => {
    const ics = buildEventIcs({ ...event, endDate: undefined }, { now: NOW });
    expect(ics).not.toContain('DTEND');
    expect(ics).toContain('DTSTART:20260611T163000Z');
  });

  it('usa la URL en línea como sitio cuando no hay sede', () => {
    const ics = buildEventIcs(
      { ...event, location: { onlineUrl: 'https://meet.example/x' } },
      { now: NOW }
    );
    expect(ics).toContain('LOCATION:https://meet.example/x');
  });

  it('devuelve null sin nombre o sin fecha de inicio', () => {
    expect(buildEventIcs({ ...event, name: '' }, { now: NOW })).toBeNull();
    expect(buildEventIcs({ ...event, startDate: undefined }, { now: NOW })).toBeNull();
    expect(buildEventIcs(null, { now: NOW })).toBeNull();
  });

  it('inventa un UID estable cuando el evento no trae ni id ni url', () => {
    const ics = buildEventIcs({ name: 'Quedada', startDate: '2026-10-16' }, { now: NOW });
    expect(ics).toContain('UID:20261016-Quedada');
  });
});

describe('buildEventIcsHref', () => {
  it('es un data: URI, sin objeto que revocar', () => {
    const href = buildEventIcsHref({ name: 'Quedada', startDate: '2026-10-16' }, { now: NOW });
    expect(href.startsWith('data:text/calendar;charset=utf-8,')).toBe(true);
    expect(decodeURIComponent(href.split(',').slice(1).join(','))).toContain('SUMMARY:Quedada');
  });

  it('es null cuando el evento no da para una cita', () => {
    expect(buildEventIcsHref({ name: 'Sin fecha' }, { now: NOW })).toBeNull();
  });
});

describe('buildEventIcsFilename', () => {
  it('convierte el nombre en un fichero legible', () => {
    expect(buildEventIcsFilename({ name: 'PyAlmería — Intro to async/await' }))
      .toBe('pyalmeria-intro-to-async-await.ics');
  });

  it('cae a un nombre genérico si no hay ninguno', () => {
    expect(buildEventIcsFilename({})).toBe('evento.ics');
  });
});

describe('buildGoogleCalendarDates', () => {
  // El fin de un evento de todo el día es **exclusivo** en Google: con el 17, un evento del
  // 16 al 17 se pinta de un solo día y la segunda jornada desaparece.
  it('suma un día al fin de los eventos de todo el día', () => {
    expect(buildGoogleCalendarDates({ startDate: '2026-10-16', endDate: '2026-10-17' }))
      .toBe('20261016/20261018');
  });

  it('un solo día también acaba al día siguiente', () => {
    expect(buildGoogleCalendarDates({ startDate: '2026-10-16' })).toBe('20261016/20261017');
  });

  it('cruza el cambio de mes sin inventarse un día 32', () => {
    expect(buildGoogleCalendarDates({ startDate: '2026-10-31' })).toBe('20261031/20261101');
  });

  it('las horas van en UTC, con la zona del feed', () => {
    expect(buildGoogleCalendarDates({
      startDate: '2026-06-11T18:30', endDate: '2026-06-11T20:30', timezone: 'Europe/Madrid',
    })).toBe('20260611T163000Z/20260611T183000Z');
  });

  // Google exige las dos fechas; repetir el inicio es duración cero, que es lo mismo que
  // dice el ICS al omitir DTEND.
  it('repite el inicio cuando el feed no da fin', () => {
    expect(buildGoogleCalendarDates({
      startDate: '2026-06-11T18:30', timezone: 'Europe/Madrid',
    })).toBe('20260611T163000Z/20260611T163000Z');
  });

  it('es null sin fecha de inicio', () => {
    expect(buildGoogleCalendarDates({ name: 'Sin fecha' })).toBeNull();
  });
});

describe('buildGoogleCalendarUrl', () => {
  it('monta la plantilla con nombre, fechas y sitio', () => {
    const url = new URL(buildGoogleCalendarUrl({
      name: 'NetCoreConf Barcelona 2026',
      startDate: '2026-12-13',
      endDate: '2026-12-13',
      location: { venue: 'Barcelona, Spain' },
    }));

    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(url.searchParams.get('action')).toBe('TEMPLATE');
    expect(url.searchParams.get('text')).toBe('NetCoreConf Barcelona 2026');
    expect(url.searchParams.get('dates')).toBe('20261213/20261214');
    expect(url.searchParams.get('location')).toBe('Barcelona, Spain');
  });

  // Un `ctz` sobre una hora flotante la reinterpreta en una zona que el feed nunca declaró.
  it('nunca manda ctz', () => {
    const url = new URL(buildGoogleCalendarUrl({
      name: 'Quedada', startDate: '2026-06-11T18:30', timezone: 'Europe/Madrid',
    }));
    expect(url.searchParams.has('ctz')).toBe(false);
  });

  it('lleva la URL del evento en los detalles cuando no hay descripción', () => {
    const url = new URL(buildGoogleCalendarUrl({
      name: 'Quedada', startDate: '2026-10-16', url: 'https://x.org/quedada',
    }));
    expect(url.searchParams.get('details')).toBe('Event: https://x.org/quedada');
  });

  it('es null cuando el evento no da para una cita', () => {
    expect(buildGoogleCalendarUrl({ name: 'Sin fecha' })).toBeNull();
    expect(buildGoogleCalendarUrl(null)).toBeNull();
  });
});

describe('buildFeedCalendarUrls', () => {
  const urls = buildFeedCalendarUrls('https://communitybuilders.dev/events/feed.json');

  // Ningún calendario lee JSON, y el feed no declara una alternativa en .ics: deducir
  // `feed.json` → `feed.ics` da un 404 en cuanto la comunidad no sigue esa convención.
  it('pasa el feed por el conversor de OTE', () => {
    expect(urls.ics).toBe(
      'https://convert.opentechevents.org/ics?feed=https%3A%2F%2Fcommunitybuilders.dev%2Fevents%2Ffeed.json'
    );
  });

  // El mismo conversor publica la agenda como RSS: hay quien sigue comunidades desde un lector
  // de feeds y no desde un calendario.
  it('ofrece también el RSS del mismo conversor', () => {
    expect(urls.rss).toBe(
      'https://convert.opentechevents.org/rss?feed=https%3A%2F%2Fcommunitybuilders.dev%2Fevents%2Ffeed.json'
    );
  });

  it('el RSS arrastra el idioma igual que el .ics', () => {
    const localized = buildFeedCalendarUrls('https://communitybuilders.dev/events/feed.json', { locale: 'en' });
    expect(localized.rss).toContain('&lang=en');
  });

  // Con https el calendario baja un fichero suelto y la agenda se congela; webcal da de alta
  // una suscripción que se actualiza sola.
  it('webcal es el mismo .ics con el esquema que suscribe', () => {
    expect(urls.webcal).toBe(urls.ics.replace('https:', 'webcal:'));
  });

  // Google recibe la URL `webcal:`, no la `https:`. Con `https` corta el `cid` en el `?` del
  // parámetro del conversor —aunque viaje escapado— y la suscripción falla; con `webcal:` lo
  // reconoce como suscripción y lo respeta entero.
  it('Google recibe la URL webcal en su parámetro de alta', () => {
    const google = new URL(urls.google);
    expect(google.origin + google.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(google.searchParams.get('cid')).toBe(urls.webcal);
    expect(google.searchParams.get('cid').startsWith('webcal://')).toBe(true);
  });

  it('no monta nada sobre algo que no es una URL web', () => {
    expect(buildFeedCalendarUrls('')).toBeNull();
    expect(buildFeedCalendarUrls('no soy una url')).toBeNull();
    expect(buildFeedCalendarUrls('javascript:alert(1)')).toBeNull();
    expect(buildFeedCalendarUrls(null)).toBeNull();
  });
});

/*
  El idioma de la ficha tiene que llegar al calendario: si estoy leyendo el directorio en
  inglés y la comunidad publica la traducción, la cita no puede caer en castellano. Lo que
  no esté traducido se queda en su idioma, marcado con `LANGUAGE`, que es lo mismo que hace
  el conversor oficial de OTE.
*/
describe('idioma del evento en el calendario', () => {
  const event = {
    id: 'https://devfest.example/2026',
    name: 'DevFest Levante',
    description: 'Dos días, tres tracks: cloud, IA y web.',
    textLanguage: 'es',
    translations: { en: { description: 'Two days, three tracks: cloud, AI and web.' } },
    startDate: '2026-10-16',
    location: { venue: 'Alicante' },
  };

  it('el ICS usa la traducción del locale y marca el idioma de cada texto', () => {
    const ics = buildEventIcs(event, { now: NOW, locale: 'en' });
    expect(ics).toContain('DESCRIPTION;LANGUAGE=en:Two days\\, three tracks: cloud\\, AI and web.');
    // El nombre no está traducido: se queda en castellano, pero dicho en voz alta.
    expect(ics).toContain('SUMMARY;LANGUAGE=es:DevFest Levante');
  });

  it('en el idioma del canónico no inventa traducción', () => {
    const ics = buildEventIcs(event, { now: NOW, locale: 'es' });
    expect(ics).toContain('DESCRIPTION;LANGUAGE=es:Dos días');
  });

  it('un locale con región aprovecha la traducción del idioma', () => {
    const ics = buildEventIcs(event, { now: NOW, locale: 'en-GB' });
    expect(ics).toContain('DESCRIPTION;LANGUAGE=en:Two days');
  });

  // Sin `textLanguage` no hay nada que declarar: emitir `LANGUAGE` sería adivinarlo.
  it('omite LANGUAGE cuando el feed no dice en qué idioma escribe', () => {
    const ics = buildEventIcs({ name: 'Quedada', startDate: '2026-10-16' }, { now: NOW, locale: 'en' });
    expect(ics).toContain('SUMMARY:Quedada');
    expect(ics).not.toContain('LANGUAGE');
  });

  // El mismo evento añadido desde /es/ y desde /en/ es **una** cita, no dos.
  it('el UID no cambia con el idioma', () => {
    const anonymous = { ...event, id: undefined, url: undefined, translations: { en: { name: 'Levante DevFest' } } };
    expect(buildEventIcs(anonymous, { now: NOW, locale: 'en' })).toContain('UID:20261016-DevFest Levante');
  });

  it('Google recibe el texto traducido', () => {
    const url = new URL(buildGoogleCalendarUrl(event, { locale: 'en' }));
    expect(url.searchParams.get('details')).toBe('Two days, three tracks: cloud, AI and web.');
    expect(url.searchParams.get('text')).toBe('DevFest Levante');
  });

  it('el nombre del fichero sale del nombre traducido', () => {
    expect(buildEventIcsFilename(
      { name: 'Quedada', textLanguage: 'es', translations: { en: { name: 'Meetup' } } },
      'en',
    )).toBe('meetup.ics');
  });

  // El conversor usa las traducciones del feed cuando las haya y deja el resto en su idioma:
  // es la misma promesa que `resolveOteText` cumple aquí con cada evento suelto.
  it('la agenda entera se convierte en el idioma activo', () => {
    const urls = buildFeedCalendarUrls('https://communitybuilders.dev/events/feed.json', { locale: 'en' });
    expect(urls.ics).toBe(
      'https://convert.opentechevents.org/ics?feed=https%3A%2F%2Fcommunitybuilders.dev%2Fevents%2Ffeed.json&lang=en'
    );
    expect(urls.webcal).toBe(urls.ics.replace('https:', 'webcal:'));
    expect(new URL(urls.google).searchParams.get('cid')).toBe(urls.webcal);
  });

  it('sin locale el conversor no recibe lang', () => {
    expect(buildFeedCalendarUrls('https://x.org/feed.json').ics).not.toContain('lang=');
  });
});

/*
  Lo que se añade desde "este evento" tenía que llevar lo mismo que la agenda entera que
  convierte OTE. Le faltaba casi todo: la URL del evento no viajaba a Google en cuanto había
  descripción (y en esa plantilla no hay campo donde ponerla, así que se perdía), y el .ics
  no decía ni dónde cae en el mapa ni si la fecha está en el aire.
*/
describe('un evento tan completo como la agenda entera', () => {
  const event = {
    id: 'https://lechazoconf.com/2027',
    name: 'LechazoConf 2027',
    description: 'Un fracaso y un éxito.',
    url: 'https://lechazoconf.com/',
    startDate: '2027-05-29',
    timezone: 'Europe/Madrid',
    status: 'tentative',
    updatedAt: '2026-11-23T12:23:18+00:00',
    location: {
      venue: 'Palacio de Congresos Conde Ansúrez',
      address: { locality: 'Valladolid', country: 'ES' },
      geo: { lat: 41.652251, lon: -4.728562 },
    },
    tags: ['Web', 'PHP'],
    organizers: [{ name: 'LechazoConf' }, { name: 'VLCTechHub' }],
    cfp: { url: 'https://cfp.lechazoconf.com/', closesAt: '2027-02-01T23:59:59+01:00' },
  };

  const labels = { eventUrl: 'Evento', cfp: 'Convocatoria de ponencias', cfpDeadline: 'cierra el {{date}}' };

  it('el ICS emite sitio, mapa, estado, etiquetas, organización y CFP', () => {
    const ics = buildEventIcs(event, { now: NOW });

    expect(ics).toContain('LOCATION:Palacio de Congresos Conde Ansúrez');
    expect(ics).toContain('GEO:41.652251;-4.728562');
    expect(ics).toContain('STATUS:TENTATIVE');
    expect(ics).toContain('URL:https://lechazoconf.com/');
    expect(ics).toContain('CATEGORIES:Web,PHP');
    expect(ics).toContain('X-OTE-ORGANIZER:LechazoConf');
    expect(ics).toContain('X-OTE-ORGANIZER:VLCTechHub');
    expect(ics).toContain('X-OTE-CFP-URL:https://cfp.lechazoconf.com/');
    expect(ics).toContain('LAST-MODIFIED:20261123T122318Z');
  });

  // En el .ics `URL` y `X-OTE-CFP-URL` son propiedades de verdad: repetirlas en el texto es
  // enseñar dos veces el mismo enlace a quien ya lo tiene pinchable.
  it('el ICS no repite los enlaces dentro de la descripción', () => {
    expect(buildEventIcs(event, { now: NOW })).toContain('DESCRIPTION:Un fracaso y un éxito.');
  });

  // Un `CONFIRMED` de oficio afirmaría en el calendario de alguien algo que nadie ha dicho.
  it('sin status declarado no emite STATUS', () => {
    expect(buildEventIcs({ ...event, status: undefined }, { now: NOW })).not.toContain('STATUS:');
  });

  it('rescheduled reafirma la fecha; postponed la pone en duda', () => {
    expect(buildEventIcs({ ...event, status: 'rescheduled' }, { now: NOW })).toContain('STATUS:CONFIRMED');
    expect(buildEventIcs({ ...event, status: 'postponed' }, { now: NOW })).toContain('STATUS:TENTATIVE');
  });

  // Sin sede, un evento presencial con ciudad llegaba al calendario sin sitio ninguno.
  it('cae a la dirección cuando el feed no da sede', () => {
    const ics = buildEventIcs({ ...event, location: { ...event.location, venue: undefined } }, { now: NOW });
    expect(ics).toContain('LOCATION:Valladolid\\, ES');
  });

  it('no se inventa un GEO a medias', () => {
    const half = { ...event, location: { ...event.location, geo: { lat: 41.65 } } };
    expect(buildEventIcs(half, { now: NOW })).not.toContain('GEO:');
  });

  // El bug: con descripción, el enlace al evento no llegaba a Google por ninguna vía.
  it('Google recibe descripción, URL del evento y convocatoria en los detalles', () => {
    const details = new URL(buildGoogleCalendarUrl(event, { locale: 'es', labels })).searchParams.get('details');

    expect(details).toContain('Un fracaso y un éxito.');
    expect(details).toContain('Evento: https://lechazoconf.com/');
    expect(details).toContain('Convocatoria de ponencias: https://cfp.lechazoconf.com/ (cierra el 2027-02-01)');
  });
});

describe('buildEventDetailsText', () => {
  it('separa la prosa de la comunidad de los enlaces', () => {
    expect(buildEventDetailsText(
      { description: 'Hola', url: 'https://x.org/' },
      { labels: { eventUrl: 'Evento' } },
    )).toBe('Hola\n\nEvento: https://x.org/');
  });

  // El plazo es un instante con offset en OTE, pero se enseña como día: es la precisión que
  // declaran los feeds, y una hora exacta en un paréntesis no la lee nadie.
  it('el plazo del CFP se queda en el día', () => {
    expect(buildEventDetailsText(
      { cfp: { url: 'https://cfp.x.org/', closesAt: '2027-02-01T23:59:59+01:00' } },
      { labels: { cfp: 'CFP', cfpDeadline: 'cierra el {{date}}' } },
    )).toBe('CFP: https://cfp.x.org/ (cierra el 2027-02-01)');
  });

  it('sin plazo no abre un paréntesis vacío', () => {
    expect(buildEventDetailsText({ cfp: { url: 'https://cfp.x.org/' } }, { labels: { cfp: 'CFP' } }))
      .toBe('CFP: https://cfp.x.org/');
  });

  it('es null cuando no hay nada que contar', () => {
    expect(buildEventDetailsText({ name: 'Quedada' })).toBeNull();
    expect(buildEventDetailsText(null)).toBeNull();
  });
});
