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
      urls: [{ kind: 'meetup', url: 'https://meetup.com/x' }],
    })).toEqual([]);
  });

  it('enumera lo que falta', () => {
    expect(resolveFichaGaps({})).toEqual(['description', 'tags', 'audience', 'openTo', 'events']);
  });

  // "Encaja con todo" es una respuesta, no un hueco, aunque el array venga vacío.
  it('cuenta las generalistas como rellenas', () => {
    expect(resolveFichaGaps({
      shortDescription: 'x', tags: [], targetAudience: [], openTo: ['volunteers'],
      matchesAllTags: true, matchesAllAudience: true, urls: [{ kind: 'meetup', url: 'https://meetup.com/x' }],
    })).toEqual([]);
  });

  it('una descripción en blanco no cuenta', () => {
    expect(resolveFichaGaps({ shortDescription: '   ', tags: ['python'], targetAudience: ['student'], openTo: ['speakers'], urls: [{ kind: 'meetup', url: 'https://meetup.com/x' }] }))
      .toEqual(['description']);
  });

  /*
    Cualquier canal de eventos vale: un Meetup responde "¿cuándo se reúnen?" igual que un feed
    OTE. Exigir el feed saltaría en 328 de las 424 activas, y un aviso que sale casi siempre
    esconde los que sí se van a atender.
  */
  it('acepta cualquier canal de eventos, no sólo el feed OTE', () => {
    const base = { shortDescription: 'x', tags: ['python'], targetAudience: ['student'], openTo: ['speakers'] };
    expect(resolveFichaGaps({ ...base, urls: [{ kind: 'ote', url: 'https://x/feed.json' }] })).toEqual([]);
    expect(resolveFichaGaps({ ...base, urls: [{ kind: 'eventosWiki', url: 'https://eventos.wiki/x' }] })).toEqual([]);
    expect(resolveFichaGaps({ ...base, urls: [{ kind: 'telegram', url: 'https://t.me/x' }] })).toEqual(['events']);
  });

  // No hay a quién pedírselo, y su ficha existe para decir que ya no se reúnen.
  it('no se la pide a las paradas, las fusionadas ni a los paraguas', () => {
    const base = { shortDescription: 'x', tags: ['python'], targetAudience: ['student'], openTo: ['speakers'] };
    expect(resolveFichaGaps({ ...base, status: 'inactive' })).toEqual([]);
    expect(resolveFichaGaps({ ...base, status: 'merged' })).toEqual([]);
    expect(resolveFichaGaps({ ...base, communityType: 'umbrella-org' })).toEqual([]);
    expect(resolveFichaGaps({ ...base, status: 'active' })).toEqual(['events']);
  });
});

describe('shouldAnnounceFichaGaps', () => {
  it('avisa si falta la descripción', () => {
    expect(shouldAnnounceFichaGaps(['description'])).toBe(true);
  });

  // Quien llega a mirar cuándo se reúnen se va con las manos vacías: cuenta como la descripción.
  it('avisa si no hay ninguna vía para saber cuándo se reúnen', () => {
    expect(shouldAnnounceFichaGaps(['events'])).toBe(true);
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
