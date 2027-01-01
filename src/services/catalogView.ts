import type { Availability, CategoryId, Lang, Product, UsageId, WoodTone } from '../types';

export type LenBucket = 'short' | 'mid' | 'long' | 'none';
export type SortKey = 'featured' | 'name' | 'availability' | 'price';

export interface Filters {
  cats: CategoryId[];
  uses: UsageId[];
  lens: LenBucket[];
  avail: Availability[];
  tones: WoodTone[];
  /** cm */
  thick: number[];
  /** cm */
  diam: number[];
}

export const NO_FILTERS: Filters = { cats: [], uses: [], lens: [], avail: [], tones: [], thick: [], diam: [] };

const lenOf = (p: Product): LenBucket => {
  const L = p.dimensions.lengthM;
  if (!L) return 'none';
  return L < 3 ? 'short' : L <= 4.5 ? 'mid' : 'long';
};

const unique = <T>(list: T[]) => [...new Set(list)];
const ascending = (list: (number | undefined)[]) => unique(list.filter((n): n is number => !!n)).sort((a, b) => a - b);

/** Only choices that exist in the catalogue. */
export function choicesOf(products: Product[]) {
  return {
    uses: unique(products.flatMap((p) => p.usage)),
    avail: unique(products.map((p) => p.availability)),
    tones: unique(products.map((p) => p.woodTone)).filter((t) => t !== 'charcoal'),
    thick: ascending(products.map((p) => p.dimensions.thicknessCm)),
    diam: ascending(products.map((p) => p.dimensions.diameterCm)),
  };
}

export function filterProducts(products: Product[], f: Filters): Product[] {
  const one = <T>(chosen: T[], value: T) => !chosen.length || chosen.includes(value);
  return products.filter((p) => {
    const { thicknessCm, diameterCm } = p.dimensions;
    return (
      one(f.cats, p.category) &&
      (!f.uses.length || p.usage.some((u) => f.uses.includes(u))) &&
      one(f.lens, lenOf(p)) &&
      one(f.avail, p.availability) &&
      one(f.tones, p.woodTone) &&
      // a board has a thickness, a pole has a diameter: choosing both shows both
      ((!f.thick.length && !f.diam.length) || (!!thicknessCm && f.thick.includes(thicknessCm)) || (!!diameterCm && f.diam.includes(diameterCm)))
    );
  });
}

export const hasPublishedPrice = (p: Product) => p.priceType !== 'on_quote' && !!p.price && p.price > 0;

const AVAILABILITY_ORDER: Availability[] = ['in_stock', 'limited', 'seasonal', 'on_order'];

/** Equal products keep the order chosen by the depot. */
export function sortProducts(products: Product[], key: SortKey, lang: Lang): Product[] {
  const by: Record<SortKey, (a: Product, b: Product) => number> = {
    featured: (a, b) => Number(b.featured) - Number(a.featured),
    name: (a, b) => a.name[lang].localeCompare(b.name[lang], lang, { numeric: true }),
    availability: (a, b) => AVAILABILITY_ORDER.indexOf(a.availability) - AVAILABILITY_ORDER.indexOf(b.availability),
    // "Sur devis" goes last, never as 0
    price: (a, b) => (hasPublishedPrice(a) && hasPublishedPrice(b) ? a.price! - b.price! : Number(hasPublishedPrice(b)) - Number(hasPublishedPrice(a))),
  };
  return [...products].sort(by[key]);
}

/** Same category first of all, then shared uses and shape. */
export function similarProducts(products: Product[], to: Product, max = 4): Product[] {
  const score = (p: Product) => p.usage.filter((u) => to.usage.includes(u)).length * 2 + Number(p.shape === to.shape);
  return products
    .filter((p) => p.category === to.category && p.id !== to.id)
    .sort((a, b) => score(b) - score(a))
    .slice(0, max);
}
