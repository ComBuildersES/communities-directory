/*
  Un único sistema de secciones para la ficha.

  Antes convivían dos: cajas-acordeón con borde (`details.community-modal-disclosure`) para los
  datos y los enlaces, y secciones planas (`.community-modal-section`) para la descripción, las
  temáticas y las relaciones. Lo importante iba desnudo y lo secundario iba en caja con cromo,
  así que el peso visual decía lo contrario de la jerarquía — y con todas las cajas pesando lo
  mismo, la ficha se leía como un panel de administración. El borde queda reservado para los
  avisos (fusión, ficha pendiente): cuando todo lleva borde, el borde no avisa de nada.

  **Todas las secciones se pliegan, en los dos tamaños.** La primera versión plegaba sólo las de
  abajo y sólo en móvil, y eso dejaba dos mecanismos en la misma tira: unas secciones eran `<h3>`
  y otras `<summary>` con chevron, con la misma letra y el mismo peso. Obligaba a aprender cuáles
  se abren, que es el mismo fallo que la ficha tenía antes de todo esto, a menor escala. Un solo
  control en todas, y lo que cambia es el estado inicial.

  `defaultOpen` lo decide quien monta la ficha: descripción y "de qué va" nacen abiertas —son lo
  que se viene a leer, y hay 165 fichas activas sin ninguna de las dos, donde arrancar con todo
  cerrado deja un índice que al abrirlo está vacío—; el resto nace cerrado.
*/
export function ModalSection({
  title,
  icon,
  meta,
  children,
  defaultOpen = false,
  headRef,
  className = "",
  id,
}) {
  return (
    <details id={id} open={defaultOpen} className={["community-modal-sec", className].filter(Boolean).join(" ")}>
      <summary ref={headRef} className="community-modal-sec-head">
        <span className="community-modal-sec-label">
          {icon && <i className={icon} aria-hidden="true" />}
          {title}
        </span>
        {meta && <span className="community-modal-sec-meta">{meta}</span>}
      </summary>
      <div className="community-modal-sec-body">{children}</div>
    </details>
  );
}
