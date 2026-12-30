import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

/**
 * Bloques de la infografía en dos grupos: «En la imagen» (tarjetas en el orden en que salen, que
 * se arrastran por el asa) y «Añadir» (el resto, con un clic). Antes era una sola lista de
 * casillas con flechas ↑ ↓ en cada fila: las marcadas se perdían entre las que no, y el orden de
 * la lista no era el de la imagen.
 *
 * Arrastrar va con eventos de puntero (ratón y táctil; el drag and drop de HTML no funciona en
 * táctil) y el asa es un botón: con el foco, ↑ ↓ mueven el bloque. Así el teclado no pierde nada
 * de lo que hacían las flechas.
 */
export function StatsShareBlocks({ items, rest, nameOf, flagsOf, onAdd, onRemove, onReorder, renderSettings }) {
  const { t } = useTranslation();
  const listRef = useRef(null);
  const [dragging, setDragging] = useState(null);
  const [announce, setAnnounce] = useState("");

  const moveTo = (id, to) => {
    const from = items.indexOf(id);
    if (from < 0 || to < 0 || to >= items.length || to === from) return;
    const next = items.filter((entry) => entry !== id);
    next.splice(to, 0, id);
    onReorder(next);
    setAnnounce(t("stats.share.movedTo", { name: nameOf(id), position: to + 1, total: items.length }));
  };

  const onPointerDown = (event, id) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(id);
  };
  const onPointerMove = (event, id) => {
    if (dragging !== id || !listRef.current) return;
    // El hueco es el de la tarjeta cuyo centro queda por debajo del puntero.
    const cards = [...listRef.current.querySelectorAll(":scope > li")];
    let to = cards.length - 1;
    for (const [position, card] of cards.entries()) {
      const box = card.getBoundingClientRect();
      if (event.clientY < box.top + box.height / 2) { to = position; break; }
    }
    if (to !== items.indexOf(id)) moveTo(id, to);
  };
  const onPointerUp = () => setDragging(null);
  const onKeyDown = (event, id) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    moveTo(id, items.indexOf(id) + (event.key === "ArrowUp" ? -1 : 1));
    // El asa sigue con el foco tras el cambio de orden (React mantiene el nodo por `key`).
  };

  return (
    <div className="stats-share-blocks">
      <p className="stats-share-help">{t("stats.share.blocksHelp")}</p>
      {items.length > 0 ? (
        <ol ref={listRef} className="stats-share-cards" aria-label={t("stats.share.inImage")}>
          {items.map((id, position) => {
            const name = nameOf(id);
            return (
              <li key={id} className={`stats-share-card${dragging === id ? " stats-share-card--dragging" : ""}`}>
                <div className="stats-share-card-head">
                  <button type="button" className="stats-share-handle"
                    aria-label={t("stats.share.dragHandle", { name, position: position + 1, total: items.length })}
                    title={t("stats.share.dragTitle")}
                    onPointerDown={(event) => onPointerDown(event, id)} onPointerMove={(event) => onPointerMove(event, id)}
                    onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onKeyDown={(event) => onKeyDown(event, id)}>
                    <i className="fas fa-grip-vertical" aria-hidden="true" />
                  </button>
                  <span className="stats-share-card-name">{name}</span>
                  {flagsOf(id)}
                  <button type="button" className="stats-share-card-remove" onClick={() => onRemove(id)}
                    aria-label={t("stats.share.removeBlock", { name })} title={t("stats.share.removeBlock", { name })}>
                    <i className="fas fa-times" aria-hidden="true" />
                  </button>
                </div>
                {renderSettings(id)}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="stats-share-cards-empty">{t("stats.share.noBlocks")}</p>
      )}
      <span className="is-sr-only" aria-live="polite">{announce}</span>

      {rest.length > 0 && (
        <>
          <h3 className="stats-share-subhead">{t("stats.share.addBlock")}</h3>
          <ul className="stats-share-add">
            {rest.map((id) => (
              <li key={id}>
                <button type="button" className="stats-share-add-item" onClick={() => onAdd(id)}>
                  <i className="fas fa-plus" aria-hidden="true" />
                  <span>{nameOf(id)}</span>
                  {flagsOf(id, { available: true })}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
