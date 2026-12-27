import { ar } from '../i18n/ar';
import { fr } from '../i18n/fr';
import type { Availability, CategoryId, PriceType, ProductDimensions, ProductShape, ProductUnit, UsageId, WoodTone } from '../types';

/** A row of the `products` table. */
export interface ProductRow {
  id: string;
  slug: string;
  reference: string | null;
  name_fr: string;
  name_ar: string | null;
  description_fr: string | null;
  description_ar: string | null;
  category: CategoryId;
  dimensions: ProductDimensions;
  unit: ProductUnit;
  price: number | null;
  price_type: PriceType;
  stock: number | null;
  availability: Availability;
  images: string[];
  usage: UsageId[];
  featured: boolean;
  seasonal: boolean;
  shape: ProductShape;
  wood_tone: WoodTone;
  active: boolean;
  sort_order: number;
}

/** What the form and the CSV file have in common: every value as typed by a person. */
export const FIELDS = [
  'id', 'reference', 'name_fr', 'name_ar', 'description_fr', 'description_ar', 'category', 'shape', 'wood_tone', 'lengthM', 'widthCm', 'thicknessCm', 'diameterCm', 'weightKg',
  'unit', 'price', 'price_type', 'stock', 'availability', 'usage', 'featured', 'seasonal', 'active', 'sort_order',
] as const;
export type Field = (typeof FIELDS)[number];
export type Draft = Record<Field, string>;
export type DraftError = 'required' | 'number' | 'choice' | 'range' | 'id' | 'price_needed' | 'stock_empty' | 'too_long';
export type DraftErrors = Partial<Record<Field, DraftError>>;

type Choices = Record<string, readonly string[]>;
const labels = (prefix: string, codes: readonly string[]): Choices =>
  Object.fromEntries(codes.map((c) => [c, [(fr as Record<string, string>)[`${prefix}.${c}`], (ar as Record<string, string>)[`${prefix}.${c}`]]]));

/** Accepted values per field. The first label is the one written in an exported file. */
export const CHOICES = {
  category: labels('cat', ['construction', 'agriculture', 'greenhouse', 'seasonal']),
  shape: { board: ['Planche'], round: ['Rond'], bag: ['Sac'], bulk: ['Vrac'] },
  wood_tone: { pine: ['Pin'], fir: ['Sapin'], eucalyptus: ['Eucalyptus'], charcoal: ['Charbon'] },
  unit: labels('unit', ['piece', 'bag', 'kg']),
  price_type: { on_quote: ['Sur devis'], fixed: ['Fixe'], indicative: ['Indicatif'] },
  availability: labels('avail', ['in_stock', 'limited', 'on_order', 'seasonal']),
  usage: labels('usage', ['construction', 'formwork', 'structure', 'framing', 'roofing', 'agriculture', 'trellis', 'fencing', 'greenhouse', 'bracing', 'barbecue', 'catering']),
} satisfies Record<string, Choices>;

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

function code(field: keyof typeof CHOICES, value: string): string | null {
  const v = plain(value);
  for (const [c, names] of Object.entries(CHOICES[field] as Choices)) if (plain(c) === v || names.some((n) => plain(n) === v)) return c;
  return null;
}

export const splitUsage = (v: string) => v.split(/[|,]/).map((x) => x.trim()).filter(Boolean);

export const EMPTY_DRAFT: Draft = {
  ...(Object.fromEntries(FIELDS.map((f) => [f, ''])) as Draft),
  category: 'construction', shape: 'board', wood_tone: 'pine', unit: 'piece', price_type: 'on_quote', availability: 'in_stock', active: 'oui', featured: 'non', seasonal: 'non', sort_order: '0',
};

const show = (n: number | null | undefined) => (n == null ? '' : String(n).replace('.', ','));
const yesNo = (b: boolean) => (b ? 'oui' : 'non');

export function toDraft(p: ProductRow): Draft {
  const d = p.dimensions ?? {};
  return {
    id: p.id, reference: p.reference ?? '', name_fr: p.name_fr, name_ar: p.name_ar ?? '', description_fr: p.description_fr ?? '', description_ar: p.description_ar ?? '',
    category: p.category, shape: p.shape, wood_tone: p.wood_tone, lengthM: show(d.lengthM), widthCm: show(d.widthCm), thicknessCm: show(d.thicknessCm), diameterCm: show(d.diameterCm), weightKg: show(d.weightKg),
    unit: p.unit, price: show(p.price), price_type: p.price_type, stock: show(p.stock), availability: p.availability, usage: p.usage.join(' | '),
    featured: yesNo(p.featured), seasonal: yesNo(p.seasonal), active: yesNo(p.active), sort_order: String(p.sort_order),
  };
}

/** "Poteau Ø 12 cm" → "poteau-o-12-cm": the permanent id of a new product, also used in its address. */
export function slugify(name: string): string {
  return plain(name).replace(/ø/g, 'o').replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
}

export function freeId(name: string, taken: (id: string) => boolean): string {
  const base = slugify(name);
  if (!base || !taken(base)) return base;
  for (let i = 2; ; i++) if (!taken(`${base}-${i}`)) return `${base}-${i}`;
}

/** undefined = not a number */
function parseNumber(v: string): number | null | undefined {
  const s = v.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  if (!s) return null;
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : undefined;
}

const NEEDED: Record<ProductShape, Field[]> = { board: ['lengthM', 'widthCm', 'thicknessCm'], round: ['lengthM', 'diameterCm'], bag: ['weightKg'], bulk: [] };
/** Real-life limits: they catch a length typed in cm, and keep the 3D piles drawable. */
const LIMITS: Partial<Record<Field, [number, number]>> = { lengthM: [0.2, 20], widthCm: [1, 300], thicknessCm: [0.3, 60], diameterCm: [1, 100], weightKg: [0.5, 1000], price: [0.01, 1_000_000], stock: [0, 1_000_000], sort_order: [0, 100_000] };
export const DIMENSIONS = ['lengthM', 'widthCm', 'thicknessCm', 'diameterCm', 'weightKg'] as const satisfies readonly Field[];
export const dimensionsOf = (shape: string): readonly Field[] => NEEDED[shape as ProductShape] ?? [];

/** Same rules as the database, checked before sending so that each field can explain itself. */
export function parseDraft(draft: Draft, images: string[], slug = draft.id): { row: ProductRow | null; errors: DraftErrors } {
  const errors: DraftErrors = {};
  const text = (f: Field, max: number) => {
    const v = draft[f].trim();
    if (v.length > max) errors[f] = 'too_long';
    return v || null;
  };
  const choice = <T extends string>(f: keyof typeof CHOICES): T => {
    const c = code(f, draft[f]);
    if (!c) errors[f] = draft[f].trim() ? 'choice' : 'required';
    return c as T;
  };
  const number = (f: Field, whole = false): number | null => {
    const n = parseNumber(draft[f]);
    const limits = LIMITS[f];
    if (n === undefined || (whole && n !== null && !Number.isInteger(n))) errors[f] = 'number';
    else if (n !== null && limits && (n < limits[0] || n > limits[1])) errors[f] = 'range';
    return n ?? null;
  };
  const flag = (f: Field) => {
    const v = plain(draft[f]);
    if (['oui', 'yes', 'true', '1', 'نعم'].includes(v)) return true;
    if (!['', 'non', 'no', 'false', '0', 'لا'].includes(v)) errors[f] = 'choice';
    return false;
  };

  const id = draft.id.trim();
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) || id.length > 80) errors.id = id ? 'id' : 'required';
  const name_fr = text('name_fr', 120);
  if (!name_fr) errors.name_fr = 'required';

  const shape = choice<ProductShape>('shape');
  const dimensions: ProductDimensions = {};
  for (const f of dimensionsOf(shape)) {
    const n = number(f);
    if (n === null && !errors[f]) errors[f] = 'required';
    else if (n !== null) dimensions[f as (typeof DIMENSIONS)[number]] = n;
  }

  const price = number('price');
  const price_type = choice<PriceType>('price_type');
  if (price === null && price_type && price_type !== 'on_quote' && !errors.price) errors.price = 'price_needed';
  const stock = number('stock', true);
  const availability = choice<Availability>('availability');
  if (stock === 0 && (availability === 'in_stock' || availability === 'limited')) errors.availability = 'stock_empty';

  const usage = splitUsage(draft.usage).map((u) => code('usage', u));
  if (usage.includes(null)) errors.usage = 'choice';

  const row: ProductRow = {
    id, slug, name_fr: name_fr ?? '', dimensions, shape, price, price_type, stock, availability, images,
    reference: text('reference', 60), name_ar: text('name_ar', 120), description_fr: text('description_fr', 2000), description_ar: text('description_ar', 2000),
    category: choice<CategoryId>('category'), wood_tone: choice<WoodTone>('wood_tone'), unit: choice<ProductUnit>('unit'), usage: [...new Set(usage)] as UsageId[],
    featured: flag('featured'), seasonal: flag('seasonal'), active: flag('active'), sort_order: number('sort_order', true) ?? 0,
  };
  return { row: Object.keys(errors).length ? null : row, errors };
}
