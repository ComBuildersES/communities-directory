import { describe, expect, it } from 'vitest';
import {
  OPEN_TO_CHANNEL_KIND,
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
    })).toEqual([{ kind: 'cfp', url: 'https://saraos.tech/@x/cfp' }]);
  });

  // Un enlace por badge llevaría tres veces al mismo sitio, y entonces el clic miente sobre
  // lo que lo distingue de los otros dos.
  it('los cinco "quiero sumarme" dan un solo enlace', () => {
    expect(resolveOpenToChannelLinks({
      openTo: ['volunteers', 'venues', 'sponsors'],
      urls: [{ kind: 'collaborate', url: 'https://x.org/participa' }],
    })).toEqual([{ kind: 'collaborate', url: 'https://x.org/participa' }]);
  });

  it('nunca pasa de dos, y cfp va primero', () => {
    const links = resolveOpenToChannelLinks({
      openTo: ['volunteers', 'speakers', 'sponsors', 'mentors'],
      urls: [
        { kind: 'collaborate', url: 'https://x.org/participa' },
        { kind: 'cfp', url: 'https://x.org/cfp' },
      ],
    });

    expect(links).toEqual([
      { kind: 'cfp', url: 'https://x.org/cfp' },
      { kind: 'collaborate', url: 'https://x.org/participa' },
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

  it('con el kind repetido gana el primero: el enlace es uno', () => {
    expect(resolveOpenToChannelLinks({
      openTo: ['speakers'],
      urls: [
        { kind: 'cfp', url: 'https://x.org/cfp-uno' },
        { kind: 'cfp', url: 'https://x.org/cfp-dos' },
      ],
    })).toEqual([{ kind: 'cfp', url: 'https://x.org/cfp-uno' }]);
  });

  it('no enlaza nada cuando el canal falta, que es el caso de casi todas', () => {
    expect(resolveOpenToChannelLinks({
      openTo: ['speakers', 'volunteers'],
      urls: [{ url: 'https://t.me/x' }],
    })).toEqual([]);
  });
});
