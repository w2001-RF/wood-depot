import { create } from 'zustand';
import { categories as defaultCategories } from '../data/categories';
import { products as mockProducts } from '../data/products';
import { mockSettings } from '../data/settings';
import { getCatalogRepository } from '../services/catalogRepository';
import type { BusinessSettings, Category, Product } from '../types';

/** `empty` = the database answered but holds no active product; `error` = it could not be read. */
export type CatalogStatus = 'loading' | 'ready' | 'empty' | 'error';

interface CatalogState {
  products: Product[];
  byId: Record<string, Product>;
  categories: Category[];
  settings: BusinessSettings;
  status: CatalogStatus;
  source: 'mock' | 'supabase';
  load: () => Promise<void>;
}

const index = (list: Product[]) => Object.fromEntries(list.map((p) => [p.id, p]));

const repo = getCatalogRepository();
const initial = repo.kind === 'mock' ? mockProducts : [];
let pending: Promise<void> | null = null;

/**
 * Single product source for 3D depot, catalog, search, cart and quotes.
 * The demo catalogue is only ever used by the mock repository: with a database,
 * the list stays empty until real products arrive.
 */
export const useCatalogStore = create<CatalogState>()((set, get) => ({
  products: initial,
  byId: index(initial),
  categories: defaultCategories,
  settings: mockSettings,
  status: repo.kind === 'mock' ? 'ready' : 'loading',
  source: repo.kind,
  load: () => {
    if (repo.kind === 'mock') return Promise.resolve();
    pending ??= (async () => {
      if (!get().products.length) set({ status: 'loading' });
      // names and contact details have usable defaults: only the products are essential
      const optional = <T,>(p: Promise<T>) =>
        p.catch((e) => {
          console.warn('[catalog] optional data could not be read', e);
          return null;
        });
      try {
        const [products, categories, settings] = await Promise.all([repo.getProducts(), optional(repo.getCategories()), optional(repo.getSettings())]);
        set({
          products,
          byId: index(products),
          categories: categories?.length ? categories : get().categories,
          settings: settings ?? get().settings,
          status: products.length ? 'ready' : 'empty',
        });
      } catch (e) {
        console.warn('[catalog] products could not be read', e);
        // a failed refresh keeps the real products already on screen
        if (!get().products.length) set({ status: 'error' });
      }
    })().finally(() => {
      pending = null;
    });
    return pending;
  },
}));

export const selectHasDemoProducts = (s: CatalogState) => s.products.some((p) => p.isDemo);
