import { appConfig } from '../config/env';
import { categories as defaultCategories } from '../data/categories';
import { products as mockProducts } from '../data/products';
import { mockSettings } from '../data/settings';
import type { Availability, BusinessSettings, Category, LocalizedText, OpeningHoursEntry, PriceType, Product, ProductShape, ProductUnit, WoodTone } from '../types';

/**
 * Data access boundary. UI never imports data files directly for live data;
 * swapping mock → Supabase is a configuration change (VITE_DATA_SOURCE=supabase).
 */
export interface CatalogRepository {
  kind: 'mock' | 'supabase';
  getProducts(): Promise<Product[]>;
  getCategories(): Promise<Category[]>;
  getSettings(): Promise<BusinessSettings | null>;
}

const mockRepository: CatalogRepository = {
  kind: 'mock',
  getProducts: async () => mockProducts,
  getCategories: async () => defaultCategories,
  getSettings: async () => mockSettings,
};

type Row = Record<string, unknown>;

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);
const number = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);
const localized = (fr: unknown, ar: unknown, fallback: LocalizedText = { fr: '', ar: '' }): LocalizedText => {
  const f = text(fr);
  return f ? { fr: f, ar: text(ar) ?? f } : fallback;
};

const PRICE_TYPES: readonly PriceType[] = ['fixed', 'indicative', 'on_quote'];
const UNITS: readonly ProductUnit[] = ['piece', 'bag', 'kg'];
const AVAILABILITIES: readonly Availability[] = ['in_stock', 'limited', 'on_order', 'seasonal'];
const SHAPES: readonly ProductShape[] = ['board', 'round', 'bag', 'bulk'];
const TONES: readonly WoodTone[] = ['pine', 'fir', 'eucalyptus', 'charcoal'];

function toProduct(r: Row): Product {
  const price = number(r.price);
  const images = Array.isArray(r.images) ? r.images.filter((x): x is string => !!text(x)) : [];
  return {
    id: String(r.id),
    slug: String(r.slug),
    reference: text(r.reference),
    name: localized(r.name_fr, r.name_ar, { fr: String(r.id), ar: String(r.id) }),
    description: localized(r.description_fr, r.description_ar),
    category: r.category as Product['category'],
    dimensions: (r.dimensions as Product['dimensions']) ?? {},
    unit: oneOf(r.unit, UNITS, 'piece'),
    price,
    // a price without an explicit decision to publish it stays "Sur devis"
    priceType: price === null ? 'on_quote' : oneOf(r.price_type, PRICE_TYPES, 'on_quote'),
    stock: number(r.stock),
    availability: oneOf(r.availability, AVAILABILITIES, 'on_order'),
    image: images[0] ?? null,
    images,
    model3d: text(r.model3d_url),
    usage: (r.usage as Product['usage']) ?? [],
    featured: !!r.featured,
    seasonal: !!r.seasonal,
    shape: oneOf(r.shape, SHAPES, 'board'),
    woodTone: oneOf(r.wood_tone, TONES, 'pine'),
    isDemo: false,
  };
}

/** Names and order come from the database; the four ids are fixed because each one is a zone of the depot. */
function toCategories(rows: Row[]): Category[] {
  return rows.flatMap((r) => {
    const base = defaultCategories.find((c) => c.id === r.id);
    return base ? [{ ...base, name: localized(r.name_fr, r.name_ar, base.name) }] : [];
  });
}

function toOpeningHours(v: unknown): OpeningHoursEntry[] | null {
  if (!Array.isArray(v)) return null;
  const list = v.flatMap((h: Row) => {
    const days = h?.days as Partial<LocalizedText> | undefined;
    return text(days?.fr) ? [{ days: localized(days?.fr, days?.ar), hours: text(h.hours) }] : [];
  });
  return list.length ? list : null;
}

function toSettings(r: Row): BusinessSettings {
  return {
    businessName: text(r.business_name) ?? mockSettings.businessName,
    phone: text(r.phone),
    whatsapp: text(r.whatsapp) ?? mockSettings.whatsapp,
    address: localized(r.address_fr, r.address_ar, mockSettings.address),
    latitude: number(r.latitude),
    longitude: number(r.longitude),
    openingHours: toOpeningHours(r.opening_hours) ?? mockSettings.openingHours,
    logo: text(r.logo_url),
    coverImage: text(r.cover_image_url),
    seasonalMode: !!r.seasonal_mode,
    isDemo: false,
  };
}

const TIMEOUT_MS = 12_000;

/** Minimal PostgREST client (no SDK needed). Table shapes: see supabase/migrations. */
function supabaseRepository(url: string | null, key: string | null): CatalogRepository {
  const get = async (path: string): Promise<Row[]> => {
    if (!url || !key) throw new Error('VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY is missing');
    const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/${path}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Supabase ${res.status}`);
    return res.json() as Promise<Row[]>;
  };
  return {
    kind: 'supabase',
    getProducts: async () => (await get('products?select=*&active=eq.true&order=sort_order,id')).map(toProduct),
    getCategories: async () => toCategories(await get('categories?select=*&order=sort_order,id')),
    async getSettings() {
      const [row] = await get('business_settings?select=*&limit=1');
      return row ? toSettings(row) : null;
    },
  };
}

/** Asking for Supabase never falls back to the demo catalogue, even when it is badly configured. */
export function getCatalogRepository(): CatalogRepository {
  return appConfig.dataSource === 'supabase' ? supabaseRepository(appConfig.supabaseUrl, appConfig.supabaseAnonKey) : mockRepository;
}
