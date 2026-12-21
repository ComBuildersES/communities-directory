import { describe, expect, it } from 'vitest';
import {
  OPEN_TO_CHANNEL_KIND,
  resolveCfpPromptKey,
  OPEN_TO_OPTIONS,
  hasOpenToContactGap,
  resolveOpenToChannelGaps,
  resolveOpenToChannelLinks,
} from '../src/lib/communityOpenTo.js';
import { URL_KIND_BY_KEY } from '../src/lib/communityUrls.js';

describe('OPEN_TO_CHANNEL_KIND', () => {
  it('cubre todas las opciones de openTo con kinds que existen', () => {
    expect(Object.keys(OPEN_TO_CHANNEL_KIND).sort()).toEqual([...OPEN_TO_OPTIONS].sort());
    for (const kind of Object.values(OPEN_TO_CHANNEL_KIND)) {
      expect(URL_KIND_BY_KEY[kind]).toBeDefined();
    }
  });

  it('solo ponentes tiene canal propio: el resto comparte destino', () => {
    const kinds = new Set(Object.values(OPEN_TO_CHANNEL_KIND));
    expect(kinds).toEqual(new Set(['cfp', 'collaborate']));
    expect(OPEN_TO_CHANNEL_KIND.speakers).toBe('cfp');
  });
});

describe('resolveOpenToChannelGaps', () => {
  it('no sugiere nada sin openTo declarado', () => {
    expect(resolveOpenToChannelGaps({ openTo: [], urls: [] })).toEqual([]);
    expect(resolveOpenToChannelGaps({})).toEqual([]);
  });

  // Las opciones salen en el orden canónico de `OPEN_TO_OPTIONS`, no en el que se marcaron:
  // el aviso las enumera en su texto y el orden de los clics no es un dato.
  it('agrupa los cinco "quiero sumarme" en un solo aviso', () => {
    const gaps = resolveOpenToChannelGaps({
      openTo: ['volunteers', 'mentors', 'sponsors'],
      urls: [],
    });

    expect(gaps).toEqual([{ kind: 'collaborate', options: ['mentors', 'volunteers', 'sponsors'] }]);
  });

  it('pone cfp antes que collaborate', () => {
    const gaps = resolveOpenToChannelGaps({ openTo: ['volunteers', 'speakers'], urls: [] });
    expect(gaps.map(({ kind }) => kind)).toEqual(['cfp', 'collaborate']);
  });

  it('calla cuando el canal ya está', () => {
    const gaps = resolveOpenToChannelGaps({
      openTo: ['speakers'],
      urls: [{ kind: 'cfp', url: 'https://saraos.tech/@x/cfp' }],
    });

    expect(gaps).toEqual([]);
  });

  // Haber hecho caso al aviso no puede ser motivo para seguir recibiéndolo: el botón crea la
  // fila con el `kind` puesto y la URL vacía, y ahí el hueco ya está en manos de la persona.
  it('calla con la fila creada aunque la URL esté sin escribir', () => {
    const gaps = resolveOpenToChannelGaps({
      openTo: ['speakers'],
      urls: [{ kind: 'cfp', url: '' }],
    });

    expect(gaps).toEqual([]);
  });

  it('lee el formato antiguo de objeto, que es lo que traen los issues abiertos', () => {
    const gaps = resolveOpenToChannelGaps({
      openTo: ['volunteers'],
      urls: { collaborate: 'https://x.org/participa' },
    });

    expect(gaps).toEqual([]);
  });

  it('no confunde el canal de otra opción', () => {
    const gaps = resolveOpenToChannelGaps({
      openTo: ['speakers', 'volunteers'],
      urls: [{ kind: 'collaborate', url: 'https://x.org/participa' }],
    });

    expect(gaps).toEqual([{ kind: 'cfp', options: ['speakers'] }]);
  });
});

describe('hasOpenToContactGap', () => {
  it('no dice nada si la ficha no declara disponibilidad', () => {
    expect(hasOpenToContactGap({ openTo: [], contactInfo: '', urls: [] })).toBe(false);
  });

  it('avisa cuando lo declara y no publica forma de contactar', () => {
    expect(hasOpenToContactGap({
      openTo: ['volunteers'],
      contactInfo: '',
      urls: [{ url: 'https://instagram.com/x' }, { url: 'https://x.org' }],
    })).toBe(true);
  });

  it('un correo basta para preguntar', () => {
    expect(hasOpenToContactGap({
      openTo: ['volunteers'],
      contactInfo: 'hola@x.org',
      urls: [],
    })).toBe(false);
  });

  it('un grupo de chat basta para preguntar', () => {
    expect(hasOpenToContactGap({
      openTo: ['volunteers'],
      contactInfo: '',
      urls: [{ url: 'https://t.me/x' }],
    })).toBe(false);
  });

  // Si las redes contaran como contacto el aviso no saltaría nunca, y el hueco que viene a
  // enseñar seguiría invisible: un DM es por donde se acaba preguntando, no una puerta.
  it('las redes sociales no cuentan como contacto', () => {
    expect(hasOpenToContactGap({
      openTo: ['speakers'],
      contactInfo: '',
      urls: [{ url: 'https://linkedin.com/company/x' }, { url: 'https://bsky.app/profile/x' }],
    })).toBe(true);
  });

  it('el canal específico cierra el hueco por sí solo', () => {
    expect(hasOpenToContactGap({
      openTo: ['speakers'],
      contactInfo: '',
      urls: [{ kind: 'cfp', url: 'https://saraos.tech/@x/cfp' }],
    })).toBe(false);
  });
});

describe('resolveOpenToChannelLinks', () => {
  it('no enlaza nada sin openTo declarado', () => {
    expect(resolveOpenToChannelLinks({
      openTo: [],
      urls: [{ kind: 'cfp', url: 'https://x.org/cfp' }],
    })).toEqual([]);
  });

  it('enlaza el canal de lo que declara', () => {
    expect(resolveOpenToChannelLinks({
      openTo: ['speakers'],
      urls: [{ kind: 'cfp', url: 'https://saraos.tech/@x/cfp' }],
    })).toEqual([{ kind: 'cfp', url: 'https://saraos.tech/@x/cfp', label: null, purpose: null }]);
  });

  // Un enlace por badge llevaría tres veces al mismo sitio, y entonces el clic miente sobre
  // lo que lo distingue de los otros dos.
  it('los cinco "quiero sumarme" dan un solo enlace', () => {
    expect(resolveOpenToChannelLinks({
      openTo: ['volunteers', 'venues', 'sponsors'],
      urls: [{ kind: 'collaborate', url: 'https://x.org/participa' }],
    })).toEqual([{ kind: 'collaborate', url: 'https://x.org/participa', label: null, purpose: null }]);
  });

  // Lo que decide cuántos salen es cómo se nombran, no el kind: Gen AI Summit EU publica una
  // página para colaboradores y otra para patrocinio, y enseñar solo la primera esconde la
  // mitad de lo que ofrece. `purpose` es un id, así que cada idioma lo pinta a su manera.
  it('enlaza cada puerta de collaborate que diga de qué es', () => {
    expect(resolveOpenToChannelLinks({
      openTo: ['collaborations', 'sponsors'],
      urls: [
        { kind: 'collaborate', url: 'https://genaisummit.eu/partners/', purpose: 'collaborations' },
        { kind: 'collaborate', url: 'https://genaisummit.eu/sponsorships/', purpose: 'sponsors' },
      ],
    })).toEqual([
      { kind: 'collaborate', url: 'https://genaisummit.eu/partners/', label: null, purpose: 'collaborations' },
      { kind: 'collaborate', url: 'https://genaisummit.eu/sponsorships/', label: null, purpose: 'sponsors' },
    ]);
  });

  // Sin `purpose` ni `label` no hay nada que las distinga: las dos se pintarían "Cómo
  // participar" llevando a sitios distintos, así que gana la primera.
  it('con dos collaborate sin nada que las nombre sigue enlazando uno', () => {
    expect(resolveOpenToChannelLinks({
      openTo: ['sponsors'],
      urls: [
        { kind: 'collaborate', url: 'https://x.org/participa' },
        { kind: 'collaborate', url: 'https://x.org/patrocinio' },
      ],
    })).toEqual([{ kind: 'collaborate', url: 'https://x.org/participa', label: null, purpose: null }]);
  });

  // `purpose` solo significa algo en `collaborate`: en otro kind no se pinta, así que no
  // puede servir para colar dos entradas que se leerían igual.
  it('ignora purpose fuera de collaborate', () => {
    expect(resolveOpenToChannelLinks({
      openTo: ['speakers'],
      urls: [
        { kind: 'cfp', url: 'https://x.org/cfp-uno', purpose: 'sponsors' },
        { kind: 'cfp', url: 'https://x.org/cfp-dos', purpose: 'volunteers' },
      ],
    })).toEqual([{ kind: 'cfp', url: 'https://x.org/cfp-uno', label: null, purpose: null }]);
  });

  it('no repite la misma URL aunque venga dos veces', () => {
    expect(resolveOpenToChannelLinks({
      openTo: ['sponsors'],
      urls: [
        { kind: 'collaborate', url: 'https://x.org/participa', purpose: 'sponsors' },
        { kind: 'collaborate', url: 'https://x.org/participa', purpose: 'volunteers' },
      ],
    })).toEqual([
      { kind: 'collaborate', url: 'https://x.org/participa', label: null, purpose: 'sponsors' },
    ]);
  });

  it('pone cfp antes que collaborate', () => {
    const links = resolveOpenToChannelLinks({
      openTo: ['volunteers', 'speakers', 'sponsors', 'mentors'],
      urls: [
        { kind: 'collaborate', url: 'https://x.org/participa' },
        { kind: 'cfp', url: 'https://x.org/cfp' },
      ],
    });

    expect(links).toEqual([
      { kind: 'cfp', url: 'https://x.org/cfp', label: null, purpose: null },
      { kind: 'collaborate', url: 'https://x.org/participa', label: null, purpose: null },
    ]);
  });

  // El canal que la ficha tiene pero no ha declarado no se enlaza aquí: la sección habla de
  // lo que dice `openTo`, y un enlace sin badge encima no se entiende.
  it('ignora el canal de algo que no declara', () => {
    expect(resolveOpenToChannelLinks({
      openTo: ['speakers'],
      urls: [{ kind: 'collaborate', url: 'https://x.org/participa' }],
    })).toEqual([]);
  });

  it('con el kind repetido y sin etiqueta gana el primero: el enlace es uno', () => {
    expect(resolveOpenToChannelLinks({
      openTo: ['speakers'],
      urls: [
        { kind: 'cfp', url: 'https://x.org/cfp-uno' },
        { kind: 'cfp', url: 'https://x.org/cfp-dos' },
      ],
    })).toEqual([{ kind: 'cfp', url: 'https://x.org/cfp-uno', label: null, purpose: null }]);
  });

  it('no enlaza nada cuando el canal falta, que es el caso de casi todas', () => {
    expect(resolveOpenToChannelLinks({
      openTo: ['speakers', 'volunteers'],
      urls: [{ url: 'https://t.me/x' }],
    })).toEqual([]);
  });
});

describe('resolveCfpPromptKey', () => {
  // El enlace de `cfp` es la puerta permanente. En una conferencia eso casi nunca existe: la
  // convocatoria se abre por edición, así que la pregunta genérica se responde que sí y lo que
  // se pega es un CFP que caduca.
  it('en una conferencia sin feed nombra las dos vías', () => {
    expect(resolveCfpPromptKey({ communityType: 'conference' })).toBe('cfpConference');
  });

  it('con feed manda el texto del feed, sea del tipo que sea', () => {
    expect(resolveCfpPromptKey({ communityType: 'conference', hasOteFeed: true })).toBe('cfpWithFeed');
    expect(resolveCfpPromptKey({ communityType: 'tech-meetup', hasOteFeed: true })).toBe('cfpWithFeed');
  });

  // En un meetup la pregunta de siempre vale: no hay ediciones ni plazos, y nombrar el feed
  // ahí es explicar algo que no viene a cuento.
  it('fuera de las conferencias sigue preguntando lo de siempre', () => {
    expect(resolveCfpPromptKey({ communityType: 'tech-meetup' })).toBe('cfp');
    expect(resolveCfpPromptKey({})).toBe('cfp');
  });
});
