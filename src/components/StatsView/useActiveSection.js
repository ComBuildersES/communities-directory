import { useCallback, useEffect, useState } from "react";

/**
 * Sección visible (scrollspy) y salto a una sección. El salto respeta "reducir movimiento".
 * La sección activa es la última cuyo título ya ha pasado bajo la cabecera fija.
 */
export function useActiveSection(ids) {
  const [active, setActive] = useState(ids[0]);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return undefined;
    const visible = new Map();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) visible.set(entry.target.id, entry.isIntersecting);
      const first = ids.find((id) => visible.get(`stats-section-${id}`));
      if (first) setActive(first);
    }, { rootMargin: "-120px 0px -55% 0px" });
    for (const id of ids) {
      const element = document.getElementById(`stats-section-${id}`);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [ids]);

  const goTo = useCallback((id) => {
    const element = document.getElementById(`stats-section-${id}`);
    if (!element) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    element.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    setActive(id);
  }, []);

  // Al cambiar de pestaña cambian las secciones: la activa vuelve a la primera de las nuevas.
  return [ids.includes(active) ? active : ids[0], goTo];
}
