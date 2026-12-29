import { create } from "zustand";

/*
  Datos de la vista de Novedades (#605): `feeds/events.json` (lo que cambia en el directorio) y
  `feeds/agenda.json` (la agenda agregada de los feeds OTE). Los genera el build; en local sólo
  existen tras `npm run generate-feeds`.

  Se piden **una vez** y cuando hacen falta (la cabecera muestra la actividad, la vista la
  detalla): son ficheros del propio sitio, no de terceros. Cada uno puede faltar por su cuenta
  —sin red en el build no se publica agenda— y la vista pinta lo que haya.
*/
const EVENTS_URL = `${import.meta.env.BASE_URL}feeds/events.json`;
const AGENDA_URL = `${import.meta.env.BASE_URL}feeds/agenda.json`;

async function readJson(url) {
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

export const useNewsStore = create((set, get) => ({
  status: "idle", // idle | loading | ready
  directory: null,
  agenda: null,
  directoryFailed: false,
  agendaFailed: false,
  fetchNews: async () => {
    if (get().status !== "idle") return;
    set({ status: "loading" });
    const [directory, agenda] = await Promise.allSettled([readJson(EVENTS_URL), readJson(AGENDA_URL)]);
    set({
      status: "ready",
      directory: directory.status === "fulfilled" ? directory.value : null,
      agenda: agenda.status === "fulfilled" ? agenda.value : null,
      directoryFailed: directory.status !== "fulfilled",
      agendaFailed: agenda.status !== "fulfilled",
    });
  },
}));
