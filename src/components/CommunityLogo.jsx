import { useState } from "react";
import { communityInitials } from "../lib/communityInitials.js";

/*
  Logo de una comunidad o, si no tiene o no carga, sus iniciales. Lo usan la tarjeta de la
  cuadrícula y la vista de Novedades (#605).

  - Una imagen que no carga (fichero renombrado o borrado) salía como icono roto: el sustituto
    sólo se pintaba cuando `thumbnailUrl` venía vacío, no cuando daba 404.
  - `src` llega ya resuelto contra `BASE_URL` (lo normaliza el store al cargar).
  - `decorative`: cuando el nombre ya está escrito al lado, el logo no se anuncia otra vez.
*/
export function CommunityLogo({ name = "", src, className = "", placeholderClassName = "", decorative = false, loading }) {
  const [failedSrc, setFailedSrc] = useState(null);
  const label = decorative ? undefined : name;

  if (!src || failedSrc === src) {
    return (
      <div className={placeholderClassName || className} role={decorative ? undefined : "img"} aria-label={label} aria-hidden={decorative || undefined}>
        <span>{communityInitials(name)}</span>
      </div>
    );
  }

  return (
    <img className={className || undefined} src={src} alt={decorative ? "" : name} loading={loading} onError={() => setFailedSrc(src)} />
  );
}
