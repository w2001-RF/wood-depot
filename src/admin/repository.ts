import type { CategoryId, ContactMethod, Lang, LocalizedText, ProductDimensions, ProductUnit, ProjectType } from '../types';
import type { ProductRow } from './productDraft';
import { AdminError, accessToken, anonKey, baseUrl, send, type AdminErrorCode } from './session';

export const QUOTE_STATUSES = ['new', 'in_progress', 'quoted', 'accepted', 'refused'] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

export interface QuoteRow {
  id: string;
  reference: string;
  status: QuoteStatus;
  customer_name: string;
  phone: string;
  city: string;
  delivery_required: boolean;
  delivery_zone: string | null;
  contact_method: ContactMethod;
  project_type: ProjectType;
  message: string | null;
  language: Lang;
  created_at: string;
  updated_at: string;
  items: { product_id: string; name_fr: string; dimensions: ProductDimensions; unit: ProductUnit; quantity: number; price: number | null; price_type: string }[];
}

export interface CategoryRow {
  id: CategoryId;
  name_fr: string;
  name_ar: string | null;
  sort_order: number;
}

export interface SettingsRow {
  business_name: string;
  phone: string | null;
  whatsapp: string | null;
  address_fr: string | null;
  address_ar: string | null;
  latitude: number | null;
  longitude: number | null;
  opening_hours: { days: LocalizedText; hours: string | null }[] | null;
  seasonal_mode: boolean;
}

const BUCKET = 'product-photos';
export const PAGE = 50;

/** PostgreSQL and PostgREST error codes worth explaining. */
const CODES: Record<string, AdminErrorCode> = { '23505': 'duplicate', '23514': 'invalid', '23502': 'invalid', '22P02': 'invalid', '42501': 'forbidden' };

async function call(path: string, init: RequestInit & { headers?: Record<string, string> } = {}): Promise<Response> {
  const attempt = (token: string) => send(`${baseUrl()}${path}`, { ...init, headers: { apikey: anonKey(), Authorization: `Bearer ${token}`, ...init.headers } });
  const token = await accessToken();
  let res = await attempt(token);
  if (res.status === 401) res = await attempt(await accessToken(token));
  if (res.ok) return res;
  const body = (await res.json().catch(() => null)) as { code?: string; message?: string } | null;
  if (res.status === 401) throw new AdminError('signed_out');
  throw new AdminError(CODES[body?.code ?? ''] ?? (res.status === 403 ? 'forbidden' : res.status === 413 ? 'too_large' : 'server'), body?.message);
}

const read = async <T>(path: string) => (await call(`/rest/v1/${path}`)).json() as Promise<T>;

/** Writes and returns the saved rows. Row level security hides a refused update: no row means no right. */
async function write<T>(method: 'POST' | 'PATCH', path: string, body: unknown, prefer = ''): Promise<T[]> {
  const res = await call(`/rest/v1/${path}`, { method, headers: { 'Content-Type': 'application/json', Prefer: `return=representation${prefer}` }, body: JSON.stringify(body) });
  const rows = (await res.json()) as T[];
  if (!rows.length) throw new AdminError('forbidden');
  return rows;
}

const eq = (v: string) => `eq.${encodeURIComponent(v)}`;

export const adminRepository = {
  /** The database decides; this only tells the interface what to show. */
  isAdmin: async () => (await read<unknown[]>('admin_profiles?select=user_id&limit=1')).length > 0,

  quotes: (status: QuoteStatus | 'all', offset = 0) =>
    read<QuoteRow[]>(`quote_requests?select=*,items:quote_request_items(*)&order=created_at.desc,id&limit=${PAGE}&offset=${offset}${status === 'all' ? '' : `&status=eq.${status}`}`),
  setQuoteStatus: async (id: string, status: QuoteStatus) => void (await write('PATCH', `quote_requests?id=${eq(id)}&select=id`, { status })),

  products: () => read<ProductRow[]>('products?select=*&order=sort_order,id'),
  createProduct: async (row: ProductRow) => (await write<ProductRow>('POST', 'products', row))[0],
  updateProduct: async (id: string, changes: Partial<ProductRow>) => (await write<ProductRow>('PATCH', `products?id=${eq(id)}`, changes))[0],
  /** One statement: either every line is saved or none is. */
  importProducts: (rows: ProductRow[]) => write<ProductRow>('POST', 'products?on_conflict=id', rows, ',resolution=merge-duplicates'),

  async uploadPhoto(productId: string, photo: Blob): Promise<string> {
    const name = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const path = `${BUCKET}/${productId}/${name}.${photo.type === 'image/webp' ? 'webp' : 'jpg'}`;
    // the name is never reused, so browsers may keep the photo for a year
    await call(`/storage/v1/object/${path}`, { method: 'POST', headers: { 'Content-Type': photo.type, 'Cache-Control': 'max-age=31536000' }, body: photo });
    return `${baseUrl()}/storage/v1/object/public/${path}`;
  },
  /** Ignores photos hosted elsewhere. */
  async deletePhotos(urls: string[]) {
    const prefix = `${baseUrl()}/storage/v1/object/public/${BUCKET}/`;
    const prefixes = urls.filter((u) => u.startsWith(prefix)).map((u) => u.slice(prefix.length));
    if (prefixes.length) await call(`/storage/v1/object/${BUCKET}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes }) });
  },

  settings: async () => (await read<SettingsRow[]>('business_settings?select=*&limit=1'))[0] ?? null,
  saveSettings: async (s: SettingsRow) => void (await write('POST', 'business_settings?on_conflict=id', { id: 1, ...s }, ',resolution=merge-duplicates')),
  categories: () => read<CategoryRow[]>('categories?select=*&order=sort_order,id'),
  saveCategory: async ({ id, ...changes }: CategoryRow) => void (await write('PATCH', `categories?id=${eq(id)}`, changes)),
};
