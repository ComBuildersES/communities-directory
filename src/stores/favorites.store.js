import { create } from "zustand";
import {
  FAVORITES_STORAGE_KEY,
  parseFavorites,
  serializeFavorites,
  toggleFavorite,
} from "../lib/favoriteCommunities.js";

function readStoredFavorites(storageKey) {
  try { return parseFavorites(window.localStorage.getItem(storageKey)); }
  catch { return []; /* Almacenamiento bloqueado: los favoritos duran lo que la sesión. */ }
}

export function createFavoritesStore(storageKey = FAVORITES_STORAGE_KEY) {
  const store = create((set, get) => ({
    favoriteIds: readStoredFavorites(storageKey),
    toggleFavorite: (id) => {
      const favoriteIds = toggleFavorite(get().favoriteIds, id);
      try {
        if (favoriteIds.length > 0) window.localStorage.setItem(storageKey, serializeFavorites(favoriteIds));
        else window.localStorage.removeItem(storageKey);
      } catch { /* Mantener la interacción durante la sesión. */ }
      set({ favoriteIds });
    },
  }));

  // Con el directorio abierto en dos pestañas, guardar en una no puede quedar pisado por
  // lo que la otra escriba después con su copia vieja.
  try {
    window.addEventListener?.("storage", (event) => {
      if (event.key === storageKey) store.setState({ favoriteIds: parseFavorites(event.newValue) });
    });
  } catch { /* Sin window (tests, SSR). */ }

  return store;
}

export const useFavoritesStore = createFavoritesStore();
