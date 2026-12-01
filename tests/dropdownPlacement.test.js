import { describe, expect, it } from 'vitest';
import { shouldDropUp } from '../src/lib/dropdownPlacement.js';

const scroller = { scrollerTop: 100, scrollerBottom: 700 };

describe('shouldDropUp', () => {
  it('no vuelca lo que cabe debajo', () => {
    expect(shouldDropUp({ ...scroller, anchorTop: 200, anchorBottom: 230, panelBottom: 400 })).toBe(false);
  });

  // El caso que lo motivó: el panel asomaba 11 px y aparecía una barra de scroll al pulsar.
  it('vuelca cuando asoma por abajo y arriba hay más sitio', () => {
    expect(shouldDropUp({ ...scroller, anchorTop: 600, anchorBottom: 630, panelBottom: 760 })).toBe(true);
  });

  // Volcar a un hueco aún más pequeño cambia un panel recortado por otro, y tapa el botón.
  it('no vuelca si arriba hay menos sitio todavía', () => {
    expect(shouldDropUp({ ...scroller, anchorTop: 130, anchorBottom: 160, panelBottom: 900 })).toBe(false);
  });

  it('el borde exacto no cuenta como desbordar', () => {
    expect(shouldDropUp({ ...scroller, anchorTop: 600, anchorBottom: 630, panelBottom: 700 })).toBe(false);
  });

  it('no revienta sin medidas', () => {
    expect(shouldDropUp()).toBe(false);
    expect(shouldDropUp({})).toBe(false);
  });
});
