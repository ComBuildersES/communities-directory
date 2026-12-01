import { describe, expect, it } from 'vitest';
import { resolveHeaderPresenceLine } from '../src/lib/communityLocations.js';

const BROAD = new Set(['regional', 'national', 'international']);
const resolve = (locationCount, geographicScope) =>
  resolveHeaderPresenceLine({ locationCount, geographicScope, broadScopes: BROAD });

describe('resolveHeaderPresenceLine', () => {
  it('calla con una sede y ámbito estrecho: los badges ya lo dicen todo', () => {
    expect(resolve(1, 'local')).toBeNull();
    expect(resolve(0, 'local')).toBeNull();
  });

  // El caso de la captura: la frase repetía los badges `Presencial`, la ubicación y el
  // ámbito. Lo único que no está en ningún badge es la coletilla del ámbito.
  it('con una sede y ámbito amplio deja solo el ámbito', () => {
    expect(resolve(1, 'regional')).toEqual({ showsPlaces: false, showsScope: true });
  });

  // Con varias sedes la frase sí trabaja: los badges las pintan sueltas, la frase las
  // enumera de corrido, que es como se lee "dónde puedo ir".
  it('con varias sedes enumera los sitios', () => {
    expect(resolve(3, 'local')).toEqual({ showsPlaces: true, showsScope: false });
    expect(resolve(3, 'national')).toEqual({ showsPlaces: true, showsScope: true });
  });

  it('sin sedes no habla de ámbito, aunque sea amplio', () => {
    expect(resolve(0, 'national')).toBeNull();
  });
});
