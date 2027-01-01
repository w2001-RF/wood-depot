import { create } from 'zustand';
import { NO_FILTERS, type Filters, type SortKey } from '../services/catalogView';

interface CatalogViewState {
  filters: Filters;
  sort: SortKey;
  toggle: <K extends keyof Filters>(key: K, value: Filters[K][number]) => void;
  setSort: (sort: SortKey) => void;
  reset: () => void;
}

/** Filters and order stay as they were when coming back from a product page. */
export const useCatalogViewStore = create<CatalogViewState>()((set) => ({
  filters: NO_FILTERS,
  sort: 'featured',
  toggle: (key, value) =>
    set(({ filters }) => {
      const list = filters[key] as (typeof value)[];
      return { filters: { ...filters, [key]: list.includes(value) ? list.filter((v) => v !== value) : [...list, value] } };
    }),
  setSort: (sort) => set({ sort }),
  reset: () => set({ filters: NO_FILTERS }),
}));
