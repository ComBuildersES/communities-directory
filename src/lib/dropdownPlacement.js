import { useLayoutEffect, useState } from "react";

/**
 * Hacia dónde abrir un desplegable que vive dentro de una zona con scroll.
 *
 * Los desplegables del modal van en `position: absolute` dentro del cuerpo, que tiene
 * `overflow-y: auto`. Uno que asoma por abajo **alarga el contenido**, así que pulsar el
 * botón hace aparecer una barra de scroll que no estaba. Lo que asoma por arriba no la crea:
 * esa dirección es la segura cuando cabe.
 *
 * Por eso no basta con "¿se sale?": hay que volcar **sólo si arriba hay más sitio**. Volcar a
 * un hueco aún más pequeño cambia un panel recortado por otro, y encima tapa el botón.
 */
export function shouldDropUp({
  panelBottom = 0,
  anchorTop = 0,
  anchorBottom = 0,
  scrollerTop = 0,
  scrollerBottom = 0,
} = {}) {
  if (panelBottom <= scrollerBottom) return false;
  const roomBelow = scrollerBottom - anchorBottom;
  const roomAbove = anchorTop - scrollerTop;
  return roomAbove > roomBelow;
}

/** La zona con scroll contra la que se mide; `null` si el desplegable no vive dentro de una. */
export function findScrollParent(node) {
  let current = node?.parentElement ?? null;
  while (current) {
    const { overflowY } = window.getComputedStyle(current);
    if (overflowY === "auto" || overflowY === "scroll") return current;
    current = current.parentElement;
  }
  return null;
}

/**
 * `true` si el desplegable abierto debe volcar hacia arriba.
 *
 * Mide **después** de pintar (`useLayoutEffect`) y antes de que el navegador componga: así la
 * corrección no se ve como un salto. Se recalcula sólo al abrir, que es cuando cambia el
 * hueco disponible; mientras está abierto, el contenido no se mueve.
 */
export function useDropUp(isOpen, anchorRef, panelSelector) {
  const [dropsUp, setDropsUp] = useState(false);

  useLayoutEffect(() => {
    if (!isOpen) {
      setDropsUp(false);
      return;
    }
    const anchor = anchorRef.current;
    const panel = anchor?.querySelector(panelSelector);
    const scroller = anchor ? findScrollParent(anchor) : null;
    if (!anchor || !panel || !scroller) return;

    const panelRect = panel.getBoundingClientRect();
    const anchorRect = anchor.getBoundingClientRect();
    const scrollerRect = scroller.getBoundingClientRect();

    setDropsUp(shouldDropUp({
      panelBottom: panelRect.bottom,
      anchorTop: anchorRect.top,
      anchorBottom: anchorRect.bottom,
      scrollerTop: scrollerRect.top,
      scrollerBottom: scrollerRect.bottom,
    }));
  }, [isOpen, anchorRef, panelSelector]);

  return dropsUp;
}
