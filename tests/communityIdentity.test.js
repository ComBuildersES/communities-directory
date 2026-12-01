import { describe, expect, it } from 'vitest';
import {
  resolveFichaGaps,
  resolveIdentityParts,
  shouldAnnounceFichaGaps,
} from '../src/lib/communityIdentity.js';

describe('resolveIdentityParts', () => {
  it('ordena la frase: qué es, cómo queda, hasta dónde llega, dónde y en qué idioma', () => {
    const parts = resolveIdentityParts({
      communityType: 'conference', eventFormat: 'in-person', geographicScope: 'national',
      places: ['Tenerife'], langs: ['es'],
    });

    expect(parts.map((p) => p.kind)).toEqual(['type', 'format', 'scope', 'places', 'langs']);
    expect(parts[3].value).toEqual(['Tenerife']);
  });

  // "Desconocido" no es un dato: dicho en la frase sonaría a afirmación.
  it('se calla lo que no afirma nada', () => {
    const parts = resolveIdentityParts({
      communityType: 'tech-meetup', eventFormat: 'unknown', geographicScope: 'unknown',
      places: [], langs: [],
    });

    expect(parts.map((p) => p.kind)).toEqual(['type']);
  });

  it('descarta los marcadores que se colaron en las sedes', () => {
    const parts = resolveIdentityParts({ communityType: 'tech-meetup', places: ['n/a', 'Madrid'] });
    expect(parts.find((p) => p.kind === 'places').value).toEqual(['Madrid']);
  });

  it('no inventa frase sin nada que decir', () => {
    expect(resolveIdentityParts({})).toEqual([]);
    expect(resolveIdentityParts()).toEqual([]);
  });
});

describe('resolveFichaGaps', () => {
  it('no ve huecos en una ficha completa', () => {
    expect(resolveFichaGaps({
      shortDescription: 'Somos una comunidad.', tags: ['python'],
      targetAudience: ['student'], openTo: ['speakers'],
    })).toEqual([]);
  });

  it('enumera lo que falta', () => {
    expect(resolveFichaGaps({})).toEqual(['description', 'tags', 'audience', 'openTo']);
  });

  // "Encaja con todo" es una respuesta, no un hueco, aunque el array venga vacío.
  it('cuenta las generalistas como rellenas', () => {
    expect(resolveFichaGaps({
      shortDescription: 'x', tags: [], targetAudience: [], openTo: ['volunteers'],
      matchesAllTags: true, matchesAllAudience: true,
    })).toEqual([]);
  });

  it('una descripción en blanco no cuenta', () => {
    expect(resolveFichaGaps({ shortDescription: '   ', tags: ['python'], targetAudience: ['student'], openTo: ['speakers'] }))
      .toEqual(['description']);
  });
});

describe('shouldAnnounceFichaGaps', () => {
  it('avisa si falta la descripción', () => {
    expect(shouldAnnounceFichaGaps(['description'])).toBe(true);
  });

  it('avisa si no hay clasificación ninguna', () => {
    expect(shouldAnnounceFichaGaps(['tags', 'audience', 'openTo'])).toBe(true);
  });

  // Un aviso que sale casi siempre deja de leerse: `openTo` lo tienen 13 fichas de 670.
  it('no avisa a una ficha descrita y etiquetada a la que sólo le falta openTo', () => {
    expect(shouldAnnounceFichaGaps(['openTo'])).toBe(false);
    expect(shouldAnnounceFichaGaps(['audience', 'openTo'])).toBe(false);
  });

  it('no avisa sin huecos', () => {
    expect(shouldAnnounceFichaGaps([])).toBe(false);
  });
});
