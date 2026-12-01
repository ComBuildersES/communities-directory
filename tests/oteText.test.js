import { describe, expect, it } from 'vitest';
import { resolveOteText, resolveOteTextValue, resolveTranslationTag } from '../src/lib/oteText.js';

describe('resolveTranslationTag', () => {
  it('prefiere la coincidencia exacta a la del idioma', () => {
    expect(resolveTranslationTag({ en: {}, 'en-US': {} }, 'en-US')).toBe('en-US');
  });

  // Un feed que traduce a en-GB sirve a quien lee en inglés: rechazarlo por la región
  // dejaría la traducción publicada sin usar.
  it('cae al idioma cuando la región no coincide', () => {
    expect(resolveTranslationTag({ 'en-GB': {} }, 'en')).toBe('en-GB');
    expect(resolveTranslationTag({ en: {} }, 'en-US')).toBe('en');
  });

  it('no inventa nada', () => {
    expect(resolveTranslationTag({ ca: {} }, 'en')).toBeNull();
    expect(resolveTranslationTag(null, 'en')).toBeNull();
    expect(resolveTranslationTag({ en: {} }, '')).toBeNull();
    expect(resolveTranslationTag({ en: 'no soy un objeto' }, 'en')).toBeNull();
  });
});

describe('resolveOteText', () => {
  const event = {
    name: 'DevFest Levante',
    description: 'Dos días, tres tracks.',
    textLanguage: 'es',
    translations: { en: { description: 'Two days, three tracks.' } },
  };

  it('devuelve la traducción con su idioma', () => {
    expect(resolveOteText(event, 'description', 'en')).toEqual({ value: 'Two days, three tracks.', lang: 'en' });
  });

  // La ausencia es "no traducido", no "sin texto": el nombre sigue siendo el canónico, y su
  // idioma viaja con él para que quien lo pinte pueda marcarlo.
  it('un campo sin traducir se queda en el idioma del canónico', () => {
    expect(resolveOteText(event, 'name', 'en')).toEqual({ value: 'DevFest Levante', lang: 'es' });
  });

  it('una traducción vacía no pisa el canónico', () => {
    const blank = { ...event, translations: { en: { description: '   ' } } };
    expect(resolveOteText(blank, 'description', 'en').value).toBe('Dos días, tres tracks.');
  });

  it('una traducción al propio idioma del canónico es redundante', () => {
    const same = { ...event, translations: { 'es-MX': { description: 'Otra cosa' } } };
    expect(resolveOteText(same, 'description', 'es').value).toBe('Dos días, tres tracks.');
  });

  // `translations` sin `textLanguage` incumple la spec, pero la traducción que publica el
  // feed sigue siendo útil: lo que no se sabe es el idioma del canónico.
  it('acepta la traducción aunque falte textLanguage', () => {
    expect(resolveOteText({ name: 'Quedada', translations: { en: { name: 'Meetup' } } }, 'name', 'en'))
      .toEqual({ value: 'Meetup', lang: 'en' });
  });

  it('un campo que no existe es null, no undefined', () => {
    expect(resolveOteText({ name: 'Quedada' }, 'description', 'en')).toEqual({ value: null, lang: null });
    expect(resolveOteTextValue(null, 'name', 'en')).toBeNull();
  });
});
