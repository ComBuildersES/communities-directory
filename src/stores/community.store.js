import { useMemo } from "react";
import { create } from "zustand";
import { getAllCommunities } from "../data/API";
import { bajaString, URL } from "../constants";
import { buildInverseIndex } from "../data/invertedindex";
import { devtools } from "zustand/middleware";
import { searchFaceted } from "../data/searchFaceted";
import { parseDirectoryFilters } from "../lib/communitySubmission";
import { normalizeCommunityLangs } from "../lib/communityLanguages.js";
import { buildCoverage } from "../lib/dataCoverage.js";
import { buildMergedFromMap } from "../lib/mergedCommunities.js";
import { buildOrganizedByMap } from "../lib/organizedCommunities.js";
import { buildCbMemberIndex, memberHandlesForCommunity } from "../lib/cbMembers.js";
import { getNameSearchRecovery } from "../lib/nameSearchRecovery.js";
import { DEFAULT_DIRECTORY_FILTERS } from "../lib/directoryActiveFilters.js";
import { deriveStatsFields } from "../lib/directoryStats.js";

const TAGS_URL = `${import.meta.env.BASE_URL}data/tags.json`;
const AUDIENCE_URL = `${import.meta.env.BASE_URL}data/audience.json`;

function tagsUrl(locale) {
  return locale && locale !== 'es'
    ? `${import.meta.env.BASE_URL}data/tags.${locale}.json`
    : TAGS_URL;
}
function audienceUrl(locale) {
  return locale && locale !== 'es'
    ? `${import.meta.env.BASE_URL}data/audience.${locale}.json`
    : AUDIENCE_URL;
}
const CB_MEMBERS_URL = `${import.meta.env.BASE_URL}data/community-builders-members.json`;

export const filtros = {
  Estado: ["Activa"],
  Tipo_de_comunidad: [],
  "Localización habitual": ["Albacete", "Alicante"],
  Tipo_de_eventos: ["Híbridos", "Presencial"],
};

// El indice inverso solo se realiza cuando se carga la pagina
const initialState = {
  allCommunities: [], // Estado Inicial, Datos originales
  allTags: [], // Catálogo de etiquetas temáticas
  allAudience: [], // Catálogo de perfiles de público objetivo
  invertedIndex: {}, // Indice inverso de los datos
  communitiesFiltered: [], // Comunidades filtradas
  isLoading: false, // Estado para mostrar carga
  error: null, // Estado para manejar errores
  filters: {}, // Estado para los filtros
  numberOFCommunities: 0, // Estado para el numero de comunidades
  numberOFOnSiteCommunities: 0, // Estado para el numero de com. presenciales
  cbMemberIds: new Set(), // IDs de comunidades con miembro en Community Builders
  cbMembersMap: new Map(), // communityId -> [github handles]
  cbMemberHandles: [], // [{ handle, label, count }] para el desplegable de "@" (src/lib/cbMembers.js)
  childrenByParentId: new Map(), // parentId -> count of child communities
  mergedFromById: new Map(), // id -> comunidades fusionadas en ella (src/lib/mergedCommunities.js)
  organizedById: new Map(), // id -> encuentros que organiza (src/lib/organizedCommunities.js)
  coverage: null, // Cuánto del dataset ha revisado una persona (src/lib/dataCoverage.js)
  hasFreshData: false, // Datos confirmados desde red cuando hay conexión
  isRefreshingFreshData: false, // Revalidación online en curso
  lastFreshAt: null, // Cuándo se confirmó la última versión (throttle de src/lib/freshness.js)
};

// Define el store Zustand
const useCommunityStore = create(
  devtools((set, get) => ({
    ...initialState,
    actions: {
      fetchCommunities: async ({ preserveData = false, locale = 'es' } = {}) => {
        const currentState = get();

        if (currentState.isLoading || currentState.isRefreshingFreshData) {
          return;
        }

        const shouldRequireFreshData = typeof navigator === "undefined" ? true : navigator.onLine;
        const loadAllResources = (requestInit) => Promise.all([
          getAllCommunities(URL, requestInit),
          getAllCommunities(tagsUrl(locale), requestInit),
          getAllCommunities(audienceUrl(locale), requestInit),
          getAllCommunities(CB_MEMBERS_URL, requestInit),
        ]);

        set((state) => ({
          isLoading: preserveData && state.allCommunities.length > 0 ? false : true,
          error: null,
          hasFreshData: shouldRequireFreshData ? false : true,
          isRefreshingFreshData: shouldRequireFreshData,
        }));

        try {
          let resources;
          let hasFreshData = !shouldRequireFreshData;

          if (shouldRequireFreshData) {
            try {
              resources = await loadAllResources({ cache: "no-store" });
              hasFreshData = true;
            } catch {
              resources = await loadAllResources();
            }
          } else {
            resources = await loadAllResources();
          }

          const [rawData, tags, audience, cbMembers] = resources;
          // Resolve relative thumbnailUrl values to absolute paths.
          // Components receive ready-to-use URLs; no BASE_URL handling needed per-component.
          const baseUrl = import.meta.env.BASE_URL;
          const visibleData = rawData.filter((c) => c.hidden !== true);
          const { cbMemberIds, cbMembersMap, cbMemberHandles } = buildCbMemberIndex(
            cbMembers,
            visibleData
          );
          const data = visibleData.map((c) => {
            const { thumbnailUrl } = c;
            const normalizedThumbnailUrl =
              !thumbnailUrl || thumbnailUrl.startsWith("http") || thumbnailUrl.startsWith("//") || thumbnailUrl.startsWith("/")
                ? thumbnailUrl
                : `${baseUrl}${thumbnailUrl}`;

            return {
              ...c,
              langs: normalizeCommunityLangs(c.langs),
              // Las fichas antiguas no traen la clave: sin este default el filtro de
              // ámbito geográfico no podría ofrecer "Desconocido".
              geographicScope: c.geographicScope || "unknown",
              // Quién del programa mantiene la ficha vive fuera del registro: se deriva aquí
              // para que el índice invertido lo indexe como un array más (src/lib/cbMembers.js).
              cbMembers: memberHandlesForCommunity(cbMembersMap, c.id),
              // Provincia, canales, dónde vive el feed…: derivados para que cada barra del
              // panel de estadísticas sea un filtro del directorio (src/lib/directoryStats.js).
              ...deriveStatsFields(c),
              thumbnailUrl: normalizedThumbnailUrl,
            };
          });
          const childrenByParentId = data.reduce((map, c) => {
            if (c.parentId != null) {
              map.set(c.parentId, (map.get(c.parentId) ?? 0) + 1);
            }
            return map;
          }, new Map());
          // Cara inversa de la fusión: solo se guarda en la comunidad fusionada, así que la
          // ficha del destino necesita derivarla al cargar los datos.
          const mergedFromById = buildMergedFromMap(data);
          // Cara inversa de la autoría (issue #475): `organizedBy` vive solo en la ficha del
          // encuentro, así que la ficha de la comunidad organizadora la deriva aquí.
          const organizedById = buildOrganizedByMap(data);
          const inverseIndex = buildInverseIndex(data);
          const urlFilters = parseDirectoryFilters();
          const initialFilters = Object.keys(urlFilters).length > 0
            ? {
              // Una lista de comunidades (`ids`) se abre con todos los estados: una favorita
              // que ha pasado a inactiva es justo lo que quien la guardó querría ver.
              ...(urlFilters.status || urlFilters.id ? {} : DEFAULT_DIRECTORY_FILTERS),
              ...urlFilters,
            }
            : DEFAULT_DIRECTORY_FILTERS;
          const communitiesFiltered = searchFaceted(data, inverseIndex, initialFilters);
          set({
            allCommunities: data,
            allTags: tags,
            allAudience: audience,
            invertedIndex: inverseIndex,
            communitiesFiltered,
            filters: initialFilters,
            cbMemberIds,
            cbMembersMap,
            cbMemberHandles,
            childrenByParentId,
            mergedFromById,
            organizedById,
            coverage: buildCoverage(data),
            hasFreshData,
            isRefreshingFreshData: false,
            lastFreshAt: hasFreshData ? Date.now() : null,
            isLoading: false,
            numberOFCommunities: communitiesFiltered.length,
            numberOFOnSiteCommunities: communitiesFiltered.filter(e => e.displayOnMap == true).length
          });
        } catch (error) {
          set({
            error: error.message,
            isLoading: false,
            hasFreshData: false,
            isRefreshingFreshData: false,
          });
        }
      },
      reloadTaxonomy: async (locale) => {
        const fetchWithFallback = async (url, fallbackUrl) => {
          try {
            const res = await fetch(url, { cache: 'no-store' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json();
          } catch {
            const res = await fetch(fallbackUrl);
            return res.json();
          }
        };

        const [tags, audience] = await Promise.all([
          fetchWithFallback(tagsUrl(locale), TAGS_URL),
          fetchWithFallback(audienceUrl(locale), AUDIENCE_URL),
        ]);

        set({ allTags: tags, allAudience: audience });
      },
      /**
       * Sustituye el conjunto de filtros de golpe. Lo necesita el CTA de revisión: promete
       * "quedan N comunidades activas por repasar", así que tiene que dejar al usuario en
       * exactamente ese listado (`status=active` + `hv=false`), no en lo que hubiera antes
       * combinado con uno más. Con `filterComunities` haría falta una tanda de toggles y el
       * resultado dependería del estado previo.
       */
      setFilters: (nextFilters) => {
        const { allCommunities, invertedIndex } = get();
        const effectiveFilters = { ...nextFilters };
        if (!effectiveFilters.tags?.length) delete effectiveFilters.tagMatch;
        if (!effectiveFilters.targetAudience?.length) delete effectiveFilters.audienceMatch;
        const communitiesWithNewFilters = searchFaceted(
          allCommunities,
          invertedIndex,
          effectiveFilters
        );

        set({
          communitiesFiltered: communitiesWithNewFilters,
          filters: effectiveFilters,
          numberOFCommunities: communitiesWithNewFilters.length,
          numberOFOnSiteCommunities: communitiesWithNewFilters.filter((e) => e.displayOnMap == true).length,
        });
      },
      filterComunities: (key, value) => {
        const { allCommunities, filters, invertedIndex } = get();
        // Actualizar filtros
        const newFilters = updateFilter(filters, key, value);

        const communitiesWithNewFilters = searchFaceted(
          allCommunities,
          invertedIndex,
          newFilters
        );
        set({
          communitiesFiltered: communitiesWithNewFilters,
          filters: newFilters,
          numberOFCommunities: communitiesWithNewFilters.length,
          numberOFOnSiteCommunities: communitiesWithNewFilters.filter(e => e.displayOnMap == true).length
        });
      },
    },
  }))
);

const updateFilter = (filters, key, value) => {
  // Si el valor es null

  if (value.startsWith(bajaString)) {
    const valueToremove = value.slice(bajaString.length, value.length);

    const updatevaluesbyKey = filters[key].filter(
      (item) => item !== valueToremove
    );

    if (updatevaluesbyKey.length === 0) {
      // eliminamos la key
      // eslint-disable-next-line no-unused-vars
      const { [key]: _, ...updatedFilters } = filters;
      if (key === 'tags') delete updatedFilters.tagMatch;
      if (key === 'targetAudience') delete updatedFilters.audienceMatch;
      return updatedFilters;
    } else {
      // devolvemos los filtros con el array con el valor actualizado
      // console.log({
      //   ...filters,
      //   [key]: updatevaluesbyKey,
      // });
      return {
        ...filters,
        [key]: updatevaluesbyKey,
      };
    }
  }

  // Asegurar que value siempre sea un array
  const valueArray = Array.isArray(value) ? value : [value];

  // Combinar valores existentes con el nuevo valor, evitando duplicados
  const existingValue = filters[key];
  const existingArray = Array.isArray(existingValue)
    ? existingValue
    : existingValue ? [existingValue] : [];
  const combinedValues = [
    ...existingArray,
    ...valueArray.filter((v) => !existingArray.includes(v)),
  ];

  // devolvemos los filtros con el array con el valor actualizado

  // console.log({
  //   ...filters,
  //   [key]: combinedValues,
  // });
  return {
    ...filters,
    [key]: combinedValues,
  };
};

// Selectores del estado

export const useAllCommunities = () =>
  useCommunityStore((state) => state.allCommunities);

export const useCommunitiesFiltered = () =>
  useCommunityStore((state) => state.communitiesFiltered);

export const useIsLoading = () => useCommunityStore((state) => state.isLoading);

export const useIsError = () => useCommunityStore((state) => state.error);

export const useInvertedIndex = () =>
  useCommunityStore((state) => state.invertedIndex);

export const useFilters = () => useCommunityStore((state) => state.filters);

export const useNumberOfCommunities = () =>
  useCommunityStore((state) => state.numberOFCommunities);

export const useNumberOFOnSiteCommunities = () =>
  useCommunityStore((state) => state.numberOFOnSiteCommunities);

export const useTags = () => useCommunityStore((state) => state.allTags);

export const useAudience = () => useCommunityStore((state) => state.allAudience);

export const useCBMemberIds = () => useCommunityStore((state) => state.cbMemberIds);

export const useChildrenByParentId = () => useCommunityStore((state) => state.childrenByParentId);

export const useMergedFromById = () => useCommunityStore((state) => state.mergedFromById);

export const useOrganizedById = () => useCommunityStore((state) => state.organizedById);

export const useCBMembersMap = () => useCommunityStore((state) => state.cbMembersMap);

export const useCBMemberHandles = () => useCommunityStore((state) => state.cbMemberHandles);

export const useDataCoverage = () => useCommunityStore((state) => state.coverage);

/**
 * Cuántas comunidades revisadas y pendientes hay **dentro de los filtros activos**, ignorando
 * el propio filtro de revisión.
 *
 * Medirlo sobre el dataset entero da números que no cuadran con lo que la persona ve: con el
 * default `status=active`, un "(568) pendientes" no se corresponde con los 369 resultados que
 * salen al pulsarlo. Y un número que no cuadra con la pantalla es peor que no poner número.
 */
export const useReviewFacetCounts = () => {
  const allCommunities = useAllCommunities();
  const invertedIndex = useInvertedIndex();
  const filters = useFilters();

  return useMemo(() => {
    const otherFilters = Object.fromEntries(
      Object.entries(filters).filter(([key]) => key !== "humanValidated")
    );
    const baseline = searchFaceted(allCommunities, invertedIndex, otherFilters);
    const reviewed = baseline.filter((community) => community.humanValidated).length;

    return { reviewed, pending: baseline.length - reviewed, total: baseline.length };
  }, [allCommunities, invertedIndex, filters]);
};

export const useHasFreshData = () => useCommunityStore((state) => state.hasFreshData);

export const useNameSearchRecovery = () => {
  const data = useAllCommunities();
  const index = useInvertedIndex();
  const filters = useFilters();
  return useMemo(() => getNameSearchRecovery(data, index, filters), [data, index, filters]);
};

export const useIsRefreshingFreshData = () =>
  useCommunityStore((state) => state.isRefreshingFreshData);

export const useLastFreshAt = () => useCommunityStore((state) => state.lastFreshAt);

// Selector de las acciones

export const useCommunityActions = () =>
  useCommunityStore((state) => state.actions);

export const useReloadTaxonomy = () =>
  useCommunityStore((state) => state.actions.reloadTaxonomy);
