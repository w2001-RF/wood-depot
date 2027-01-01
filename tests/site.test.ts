import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import template from '../index.html?raw';
import { products } from '../src/data/products';
import { mockSettings } from '../src/data/settings';
import { categories } from '../src/data/categories';
import { choicesOf, filterProducts, NO_FILTERS, similarProducts, sortProducts } from '../src/services/catalogView';
import { modernAddress, parsePath, placeOf, qaSearch } from '../src/services/routes';
import { pageMeta } from '../src/services/seo';
import type { Product } from '../src/types';

const product = (id: string, over: Partial<Product> = {}): Product => ({ ...products.find((p) => p.id === 'madrier')!, id, slug: id, isDemo: false, ...over });

describe('addresses', () => {
  it('reads every page, with or without the host adding .html or a slash', () => {
    expect(parsePath('')).toEqual({ route: 'home', slug: null });
    for (const p of ['catalogue', 'catalogue/', 'catalogue.html', 'catalogue/index.html']) expect(parsePath(p), p).toEqual({ route: 'catalog', slug: null });
    for (const p of ['catalogue/madrier', 'catalogue/madrier/', 'catalogue/madrier.html']) expect(parsePath(p), p).toEqual({ route: 'product', slug: 'madrier' });
    for (const p of ['rien', 'catalogue/a/b', 'catalogue/<x>', 'contact/x']) expect(parsePath(p).route, p).toBe('notFound');
  });
  it('works below a sub-folder and ignores anchors', () => {
    expect(placeOf({ pathname: '/wood-depot/catalogue/madrier', hash: '#main' }, false, '/wood-depot/')).toEqual({ route: 'product', slug: 'madrier' });
    expect(placeOf({ pathname: '/x.html', hash: '#main' }, true)).toBeNull();
    expect(placeOf({ pathname: '/x.html', hash: '#/catalogue/madrier' }, true)).toEqual({ route: 'product', slug: 'madrier' });
  });
  it('sends old links to their new address', () => {
    expect(modernAddress({ hash: '#/catalogue' })).toBe('/catalogue');
    expect(modernAddress({ hash: '#/' })).toBe('/');
    expect(modernAddress({ hash: '#/inconnu' })).toBe('/');
    expect(modernAddress({ hash: '#/admin/produits' })).toBe('/admin#produits');
    expect(modernAddress({ hash: '#main' })).toBeNull();
  });
  it('keeps the QA switches only', () => {
    expect(qaSearch('?debug&utm_source=x&quality=low')).toBe('?debug=&quality=low');
    expect(qaSearch('?utm_source=x')).toBe('');
  });
});

describe('catalogue view', () => {
  const list = [
    product('a', { name: { fr: 'Été', ar: 'ا' }, price: 50, priceType: 'fixed', featured: false, availability: 'on_order', woodTone: 'fir', dimensions: { thicknessCm: 5 } }),
    product('b', { name: { fr: 'Bois', ar: 'ب' }, price: 10, priceType: 'on_quote', featured: true, availability: 'in_stock', dimensions: { thicknessCm: 2.7 } }),
    product('c', { name: { fr: 'Zinc', ar: 'ج' }, price: 20, priceType: 'indicative', featured: false, availability: 'limited', shape: 'round', dimensions: { diameterCm: 10 } }),
  ];
  const ids = (l: Product[]) => l.map((p) => p.id).join('');
  it('sorts, and never treats "Sur devis" as the cheapest', () => {
    expect(ids(sortProducts(list, 'price', 'fr'))).toBe('cab');
    expect(ids(sortProducts(list, 'name', 'fr'))).toBe('bac');
    expect(ids(sortProducts(list, 'featured', 'fr'))).toBe('bac');
    expect(ids(sortProducts(list, 'availability', 'fr'))).toBe('bca');
  });
  it('filters by wood, thickness and diameter', () => {
    expect(ids(filterProducts(list, { ...NO_FILTERS, tones: ['fir'] }))).toBe('a');
    expect(ids(filterProducts(list, { ...NO_FILTERS, thick: [5] }))).toBe('a');
    expect(ids(filterProducts(list, { ...NO_FILTERS, thick: [5], diam: [10] }))).toBe('ac');
    expect(choicesOf(list)).toMatchObject({ thick: [2.7, 5], diam: [10] });
    expect(choicesOf(products).tones).not.toContain('charcoal');
  });
  it('suggests other products of the same category', () => {
    const near = similarProducts(products, products.find((p) => p.id === 'madrier')!);
    expect(near).toHaveLength(4);
    expect(near.every((p) => p.category === 'construction' && p.id !== 'madrier')).toBe(true);
  });
});

describe('what search engines read', () => {
  const meta = (p: Product) => pageMeta({ route: 'product', slug: p.slug, lang: 'fr', products: [p], categories, settings: mockSettings, siteUrl: 'https://x.ma/' });
  const data = (p: Product) => (meta(p).jsonLd as unknown as { '@graph': unknown[] })['@graph'][0] as { offers?: Record<string, unknown>; sku: string };
  it('announces an offer only for a published fixed price', () => {
    expect(data(product('a', { price: 45, priceType: 'fixed', availability: 'on_order', reference: 'MD-1' }))).toMatchObject({
      sku: 'MD-1', offers: { price: 45, priceCurrency: 'MAD', availability: 'https://schema.org/BackOrder', url: 'https://x.ma/catalogue/a' },
    });
    expect(data(product('a', { price: 45, priceType: 'indicative' })).offers).toBeUndefined();
    expect(data(product('a')).offers).toBeUndefined();
    expect(data(product('a', { price: 45, priceType: 'fixed', availability: 'seasonal' })).offers).not.toHaveProperty('availability');
  });
  it('keeps demo products and unknown pages out', () => {
    expect(meta(products[0])).toMatchObject({ index: false, jsonLd: null });
    expect(pageMeta({ route: 'product', slug: 'rien', lang: 'fr', products: [], categories, settings: mockSettings, siteUrl: 'https://x.ma/' }).index).toBe(false);
  });
});

describe('generated pages', () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  const render = async () => (await import('../src/prerender')).renderSite(template, 'https://x.ma/');
  const useDatabase = (answer: (table: string) => unknown) => {
    vi.stubEnv('VITE_DATA_SOURCE', 'supabase');
    vi.stubEnv('VITE_SUPABASE_URL', 'https://db.test');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'k');
    vi.stubGlobal('fetch', async (url: string) => {
      const body = answer(new URL(url).pathname.split('/').pop()!);
      return body ? Response.json(body) : new Response('', { status: 503 });
    });
  };
  const row = { id: 'latte', slug: 'latte', name_fr: 'Latte </script> rouge', category: 'construction', dimensions: { lengthM: 3, widthCm: 4, thicknessCm: 2 }, price: 12, price_type: 'fixed', availability: 'in_stock', images: ['https://x.ma/latte.webp'] };

  it('are readable without JavaScript, one per product', async () => {
    vi.stubEnv('VITE_DATA_SOURCE', '');
    const files = await render();
    expect(files['catalogue/madrier.html']).toMatch(/<h1[^>]*>Madrier bois<\/h1>/);
    expect(files['catalogue.html']).toContain('href="/catalogue/madrier"');
    expect(files['index.html']).toContain('href="/catalogue"');
    expect(files['sitemap.xml']).not.toContain('madrier'); // demo
    for (const [name, html] of Object.entries(files).filter(([n]) => n.endsWith('.html'))) {
      expect(html.match(/<title>/g), name).toHaveLength(1);
      expect(html.match(/rel="canonical"/g), name).toHaveLength(1);
      expect(html, name).not.toMatch(/%SITE_URL%|%BUSINESS_NAME%/);
    }
    expect(files['404.html']).toContain('<div id="root"></div>');
  });
  it('carry the real catalogue, safely', async () => {
    useDatabase((t) => ({ products: [row], categories: [{ id: 'construction', name_fr: 'Bâtiment' }], business_settings: [{ business_name: 'Bois & Fils' }] })[t]);
    const files = await render();
    const page = files['catalogue/latte.html'];
    expect(files['catalogue/madrier.html']).toBeUndefined();
    expect(page).toContain('<meta name="robots" content="index" />');
    expect(page).toContain('<meta property="og:image" content="https://x.ma/latte.webp" />');
    expect(page).toContain('Bois &amp; Fils');
    const snapshot = /<script type="application\/json" id="wd-data">(.*?)<\/script>/s.exec(page)![1];
    expect(JSON.parse(snapshot).products[0].name.fr).toBe(row.name_fr);
    expect(files['sitemap.xml']).toContain('<loc>https://x.ma/catalogue/latte</loc>');
  });
  it('are not generated from a database that does not answer', async () => {
    useDatabase((t) => (t === 'business_settings' ? null : [row]));
    await expect(render()).rejects.toThrow('503');
  });
});
