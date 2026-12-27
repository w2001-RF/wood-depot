import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { products as demo } from '../src/data/products';
import type { Product } from '../src/types';
import { formatPrice } from '../src/utils/format';

type Tables = Partial<Record<'products' | 'categories' | 'business_settings', unknown[] | Error>>;
let tables: Tables;

const row = (over: Record<string, unknown> = {}) => ({
  id: 'latte', slug: 'latte', reference: 'LT-01', name_fr: 'Latte', name_ar: null, description_fr: null, category: 'construction',
  dimensions: { lengthM: 3 }, unit: 'piece', price: 45, price_type: 'fixed', stock: 12, availability: 'in_stock', images: ['a.webp', 'b.webp'],
  usage: [], shape: 'board', wood_tone: 'fir', ...over,
});

const load = async () => {
  const { useCatalogStore } = await import('../src/stores/catalogStore');
  return useCatalogStore;
};

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('VITE_DATA_SOURCE', 'supabase');
  vi.stubEnv('VITE_SUPABASE_URL', 'https://db.test');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  tables = { products: [row()], categories: [], business_settings: [] };
  vi.stubGlobal('fetch', async (url: string) => {
    const name = /rest\/v1\/(\w+)/.exec(url)![1] as keyof Tables;
    const t = tables[name];
    return t instanceof Error ? new Response('', { status: 503 }) : new Response(JSON.stringify(t));
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('catalogue from the database', () => {
  it('never shows a demo product: loading, full, empty or unreachable', async () => {
    const seen: string[] = [];
    const run = async (t: Tables) => {
      vi.resetModules();
      tables = t;
      const store = await load();
      const check = () => {
        seen.push(store.getState().status);
        expect(store.getState().products.some((p) => p.isDemo)).toBe(false);
      };
      check();
      await store.getState().load();
      check();
    };
    await run({ products: [row()], categories: [], business_settings: [] });
    await run({ products: [], categories: [], business_settings: [] });
    await run({ products: new Error(), categories: [], business_settings: [] });
    expect(seen).toEqual(['loading', 'ready', 'loading', 'empty', 'loading', 'error']);
  });

  it('reports a missing configuration instead of falling back to the demo', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    const store = await load();
    await store.getState().load();
    expect(store.getState().status).toBe('error');
    expect(store.getState().products).toEqual([]);
  });

  it('recovers on retry, and keeps real products when a later refresh fails', async () => {
    const store = await load();
    tables.products = new Error();
    await store.getState().load();
    tables.products = [row()];
    await store.getState().load();
    expect(store.getState().status).toBe('ready');
    tables.products = new Error();
    await store.getState().load();
    expect(store.getState().status).toBe('ready');
    expect(store.getState().products).toHaveLength(1);
  });

  it('still shows products when settings and categories cannot be read', async () => {
    tables.categories = new Error();
    tables.business_settings = new Error();
    const store = await load();
    await store.getState().load();
    expect(store.getState().status).toBe('ready');
    expect(store.getState().categories).toHaveLength(4);
  });

  it('reads every product field', async () => {
    tables.products = [row(), row({ id: 'x', price_type: 'on_quote' }), row({ id: 'y', price: null }), row({ id: 'z', price_type: 'demo', availability: '?' })];
    const store = await load();
    await store.getState().load();
    const [p, onQuote, noPrice, unknown] = store.getState().products;
    expect(p).toMatchObject({ reference: 'LT-01', price: 45, priceType: 'fixed', image: 'a.webp', images: ['a.webp', 'b.webp'], name: { fr: 'Latte', ar: 'Latte' }, isDemo: false });
    expect([onQuote.priceType, noPrice.priceType, unknown.priceType]).toEqual(['on_quote', 'on_quote', 'on_quote']);
    expect(unknown.availability).toBe('on_order');
  });

  it('reads settings and category names, in the order set by the owner', async () => {
    tables.categories = [{ id: 'seasonal', name_fr: 'Charbon', name_ar: null }, { id: 'construction', name_fr: 'Bâtiment', name_ar: 'بناء' }, { id: 'unknown', name_fr: '?' }];
    tables.business_settings = [{ business_name: 'Bois X', address_fr: 'Route 1', address_ar: 'طريق', opening_hours: [{ days: { fr: 'Lundi', ar: 'الإثنين' }, hours: '8h – 18h' }], logo_url: 'logo.webp', cover_image_url: 'c.webp' }];
    const store = await load();
    await store.getState().load();
    const s = store.getState();
    expect(s.categories.map((c) => [c.id, c.name.fr, c.zoneId])).toEqual([['seasonal', 'Charbon', 'charcoal'], ['construction', 'Bâtiment', 'construction']]);
    expect(s.settings).toMatchObject({ businessName: 'Bois X', address: { fr: 'Route 1', ar: 'طريق' }, logo: 'logo.webp', coverImage: 'c.webp', phone: null, isDemo: false });
    expect(s.settings.openingHours).toEqual([{ days: { fr: 'Lundi', ar: 'الإثنين' }, hours: '8h – 18h' }]);
  });
});

describe('prices', () => {
  const p = (over: Partial<Product>): Product => ({ ...demo[0], ...over });
  it('shows a price only when the owner published it', () => {
    expect(formatPrice(p({ price: 45, priceType: 'fixed' }), 'fr')).toBe('45,00 MAD / pièce');
    expect(formatPrice(p({ price: 45, priceType: 'indicative', unit: 'kg' }), 'fr')).toBe('Indicatif : 45,00 MAD / kg');
    expect(formatPrice(p({ price: 45, priceType: 'fixed' }), 'ar')).toBe('45.00 درهم / قطعة');
    for (const over of [{ price: 45, priceType: 'on_quote' }, { price: null, priceType: 'fixed' }, { price: 0, priceType: 'fixed' }] as const) expect(formatPrice(p(over), 'fr')).toBe('Sur devis');
  });
});

describe('cart', () => {
  it('drops products that left the catalogue and keeps the others', async () => {
    const { useCartStore } = await import('../src/stores/cartStore');
    useCartStore.getState().addMany([{ productId: 'latte', quantity: 2 }, { productId: 'gone', quantity: 1 }]);
    expect(useCartStore.getState().keepOnly({ latte: {} })).toBe(1);
    expect(useCartStore.getState().items).toEqual([{ productId: 'latte', quantity: 2 }]);
    expect(useCartStore.getState().keepOnly({ latte: {} })).toBe(0);
  });
});
