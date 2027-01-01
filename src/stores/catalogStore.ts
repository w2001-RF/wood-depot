import { create } from 'zustand';
import { categories as defaultCategories } from '../data/categories';
import { products as mockProducts } from '../data/products';
import { mockSettings } from '../data/settings';
import { getCatalogRepository } from '../services/catalogRepository';
import type { BusinessSettings, Category, Product } from '../types';

/** `empty` = the database answered but holds no active product; `error` = it could not be read. */
export type CatalogStatus = 'loading' | 'ready' | 'empty' | 'error';

/** What the pre-rendered page was built from (see src/prerender.tsx). */
export type CatalogSnapshot = Pick<CatalogState, 'products' | 'categories' | 'settings'>;

interface CatalogState {
  products: Product[];
  byId: Record<string, Product>;
  categories: Category[];
  settings: BusinessSettings;
  status: CatalogStatus;
  /** `done` once the list is the live one, not the snapshot stored in the page */
  refresh: 'pending' | 'done' | 'failed';
  source: 'mock' | 'supabase';
  load: () => Promise<void>;
}

export const indexProducts = (list: Product[]) => Object.fromEntries(list.map((p) => [p.id, p]));

const repo = getCatalogRepository();

function readSnapshot(): CatalogSnapshot | null {
  try {
    return JSON.parse(document.getElementById('wd-data')!.textContent!) as CatalogSnapshot;
  } catch {
    return null;
  }
}

const snapshot = repo.kind === 'mock' ? null : readSnapshot();
const initial = repo.kind === 'mock' ? mockProducts : (snapshot?.products ?? []);
let pending: Promise<void> | null = null;

/**
 * Single product source for 3D depot, catalog, search, cart and quotes.
 * The demo catalogue is only ever used by the mock repository: with a database,
 * the list stays empty until real products arrive.
 */
export const useCatalogStore = create<CatalogState>()((set, get) => ({
  products: initial,
  byId: indexProducts(initial),
  categories: snapshot?.categories ?? defaultCategories,
  settings: snapshot?.settings ?? mockSettings,
  status: initial.length ? 'ready' : 'loading',
  refresh: repo.kind === 'mock' ? 'done' : 'pending',
  source: repo.kind,
  load: () => {
    if (repo.kind === 'mock') return Promise.resolve();
    pending ??= (async () => {
      set(get().products.length ? { refresh: 'pending' } : { refresh: 'pending', status: 'loading' });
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
          byId: indexProducts(products),
          categories: categories?.length ? categories : get().categories,
          settings: settings ?? get().settings,
          status: products.length ? 'ready' : 'empty',
          refresh: 'done',
        });
      } catch (e) {
        console.warn('[catalog] products could not be read', e);
        // a failed refresh keeps the real products already on screen
        set(get().products.length ? { refresh: 'failed' } : { refresh: 'failed', status: 'error' });
      }
    })().finally(() => {
      pending = null;
    });
    return pending;
  },
}));

export const selectHasDemoProducts = (s: CatalogState) => s.products.some((p) => p.isDemo);
