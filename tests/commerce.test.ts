import { describe, expect, it } from 'vitest';
import { products } from '../src/data/products';
import { estimate } from '../src/services/configurator';
import { searchProducts } from '../src/services/search';
import { buildQuoteMessage, buildWhatsAppUrl, isValidMoroccanPhone, toQuoteItem } from '../src/services/whatsapp';
import type { Product, QuoteRequest } from '../src/types';

const q: QuoteRequest = {
  id: 'DV-1',
  customerName: 'Youssef',
  phone: '0612345678',
  city: 'Sidi Slimane',
  deliveryRequired: true,
  deliveryZone: '',
  contactMethod: 'whatsapp',
  projectType: 'construction',
  items: [
    { productId: 'madrier', name: 'Madrier bois', quantity: 20, unit: 'piece' },
    { productId: 'poteau-agricole', name: 'Poteau agricole', quantity: 1, unit: 'piece' },
  ],
  message: '',
  createdAt: '2026-10-07T00:00:00Z',
  language: 'fr',
};

describe('WhatsApp quote', () => {
  it('lists items with plural-aware units and the spec structure', () => {
    const m = buildQuoteMessage(q);
    expect(m).toContain('Je souhaite demander un devis pour :');
    expect(m).toContain('- Madrier bois — 20 pièces');
    expect(m).toContain('- Poteau agricole — 1 pièce');
    expect(m).toContain('Ville :\nSidi Slimane');
    expect(m).toContain('Livraison :\nOui');
    expect(m.trim().endsWith("Merci de m'indiquer le prix et la disponibilité.")).toBe(true);
  });
  it('gives the dimensions and the quote reference, in both languages', () => {
    const madrier = products.find((p) => p.id === 'madrier')!;
    const fr = buildQuoteMessage({ ...q, id: 'DV-261227-AB12C', items: [toQuoteItem(madrier, 20, 'fr')] });
    expect(fr).toContain('- Madrier bois (4,00 m × 10 cm × 5 cm) — 20 pièces');
    expect(fr).toContain('Référence : DV-261227-AB12C');
    const ar = buildQuoteMessage({ ...q, id: 'DV-261227-AB12C', language: 'ar', items: [toQuoteItem(madrier, 20, 'ar')] });
    expect(ar).toContain('(4.00 م × 10 سم × 5 سم)');
    expect(ar).toContain('المرجع: DV-261227-AB12C');
  });
  it('adds the delivery area and never quotes a reference that does not exist', () => {
    const m = buildQuoteMessage({ ...q, id: null, deliveryZone: 'Douar Oulad Ali', contactMethod: 'phone' });
    expect(m).toContain('Livraison :\nOui — Douar Oulad Ali');
    expect(m).toContain('Me répondre par : Téléphone');
    expect(m).not.toContain('Référence');
  });
  it('leaves dimensions out when unknown or already in the name', () => {
    const of = (id: string) => products.find((p) => p.id === id)!;
    expect(toQuoteItem(of('poteau-agricole'), 1, 'fr').dims).toBe('2,50 m · Ø 10 cm');
    expect(toQuoteItem(of('sac-charbon-15'), 1, 'fr').dims).toBeUndefined();
    expect(toQuoteItem(of('charbon-vrac'), 25, 'fr').dims).toBeUndefined();
    const incomplete: Product = { ...of('madrier'), dimensions: {} };
    expect(toQuoteItem(incomplete, 1, 'fr').dims).toBeUndefined();
  });
  it('writes the message in Arabic when the visitor browses in Arabic', () => {
    expect(buildQuoteMessage({ ...q, language: 'ar' })).toContain('أرغب في طلب عرض سعر');
  });
  it('encodes the message and falls back to the contact picker without a number', () => {
    expect(buildWhatsAppUrl('212600000000', 'a b')).toBe('https://wa.me/212600000000?text=a%20b');
    expect(buildWhatsAppUrl(null, 'x')).toBe('https://wa.me/?text=x');
  });
  it('validates Moroccan numbers', () => {
    for (const ok of ['06 12 34 56 78', '0712345678', '+212 6 12 34 56 78', '00212512345678']) expect(isValidMoroccanPhone(ok), ok).toBe(true);
    for (const bad of ['12345', '0812345678', '06123', '']) expect(isValidMoroccanPhone(bad), bad).toBe(false);
  });
});

describe('configurator', () => {
  it('estimates a 10×5 m vegetable greenhouse with every greenhouse product', () => {
    const lines = estimate({ type: 'greenhouse', lengthM: 10, widthM: 5, heightM: 3, usage: 'vegetables' });
    const ids = lines.map((l) => l.productId).sort();
    expect(ids).toEqual(['piece-structure-serre', 'poteau-serre', 'renfort-serre', 'support-serre', 'traverse-serre']);
    expect(lines.find((l) => l.productId === 'poteau-serre')!.quantity).toBe(12); // 6 frames × 2 sides
    expect(lines.every((l) => Number.isInteger(l.quantity) && l.quantity > 0)).toBe(true);
  });
  it('takes the height and width of a greenhouse into account', () => {
    const qty = (id: string, heightM: number, widthM: number) =>
      estimate({ type: 'greenhouse', lengthM: 20, widthM, heightM, usage: 'vegetables' }).find((l) => l.productId === id)!.quantity;
    // 11 frames: a 3.5 m post covers 3 m above ground, beyond that posts are joined
    expect(qty('poteau-serre', 3, 5)).toBe(22);
    expect(qty('poteau-serre', 5, 5)).toBe(44);
    expect(qty('renfort-serre', 5, 5)).toBeGreaterThan(qty('renfort-serre', 3, 5));
    // 22 slopes from 4 m pieces: two per piece when narrow, two pieces per slope when wide
    expect(qty('piece-structure-serre', 3, 3)).toBe(11);
    expect(qty('piece-structure-serre', 3, 6)).toBe(22);
    expect(qty('piece-structure-serre', 3, 12)).toBe(44);
  });
  it('never needs less wood for a bigger greenhouse', () => {
    const total = (heightM: number, widthM: number) =>
      estimate({ type: 'greenhouse', lengthM: 20, widthM, heightM, usage: 'vegetables' }).map((l) => l.quantity);
    const atLeast = (a: number[], b: number[]) => a.every((n, i) => n >= b[i]);
    for (let h = 2; h <= 5; h += 0.5)
      for (let w = 3; w <= 12; w += 0.5) {
        if (h < 5) expect(atLeast(total(h + 0.5, w), total(h, w)), `h=${h} w=${w}`).toBe(true);
        if (w < 12) expect(atLeast(total(h, w + 0.5), total(h, w)), `h=${h} w=${w}`).toBe(true);
      }
  });
  it('only references products that exist', () => {
    const ids = new Set(products.map((p) => p.id));
    const inputs = [
      { type: 'formwork', areaM2: 40, element: 'wall' },
      { type: 'construction', lengthM: 8, widthM: 6, roof: 'pitched' },
      { type: 'agriculture', rowLengthM: 50, rows: 4, spacingM: 3, system: 'fence' },
    ] as const;
    for (const i of inputs) for (const l of estimate(i)) expect(ids.has(l.productId), l.productId).toBe(true);
  });
});

describe('search', () => {
  it('is accent-insensitive and finds Arabic names', () => {
    expect(searchProducts(products, 'MADRIER', 'fr')[0].id).toBe('madrier');
    expect(searchProducts(products, 'poteau agri', 'fr')[0].id).toBe('poteau-agricole');
    expect(searchProducts(products, 'فحم', 'ar').length).toBeGreaterThan(0);
    expect(searchProducts(products, 'serre', 'fr').every((p) => p.category === 'greenhouse' || p.usage.includes('greenhouse'))).toBe(true);
  });
  const ids = (query: string) => searchProducts(products, query, 'fr').map((p) => p.id);
  it('finds plurals', () => {
    for (const [plural, singular] of [['madriers', 'madrier'], ['planches', 'planche'], ['poteaux agricoles', 'poteau agricole'], ['sacs de charbon', 'sac charbon']])
      expect(ids(plural), plural).toEqual(ids(singular));
    expect(ids('الواح')).toEqual(ids('لوح'));
    expect(ids('ألواح')).toEqual(ids('لوح'));
    expect(ids('madriers')[0]).toBe('madrier');
  });
  it('understands darija spellings', () => {
    expect(ids('lou7')).toEqual(expect.arrayContaining(['madrier', 'planche']));
    expect(ids('chifron')).toEqual(['chevron']);
    expect(ids('kofraj')[0]).toBe('bois-coffrage');
    for (const word of ['fahm', 'fa7m', 'الفحم', 'فاخر']) expect(ids(word).sort(), word).toEqual(['charbon-vrac', 'sac-charbon-15', 'sac-charbon-5']);
  });
  it('filters by dimensions, in any order and notation', () => {
    for (const query of ['10x5', '5 × 10', '10*5 cm', '4x10x5', '400x10x5']) expect(ids(query), query).toEqual(['madrier']);
    expect(ids('10x10')).toEqual(['bois-structure-agricole']);
    expect(ids('planche 20x2,7')).toEqual(['planche']);
    expect(ids('poteau ø12')).toEqual(['poteau-serre']);
    expect(ids('sac 15 kg')).toEqual(['sac-charbon-15']);
    const fourMetres = ids('bois 4 m');
    expect(fourMetres).toContain('madrier');
    expect(fourMetres.every((id) => products.find((p) => p.id === id)!.dimensions.lengthM === 4)).toBe(true);
    expect(ids('99x99')).toEqual([]);
  });
  it('does not let a quantity hide the product', () => {
    expect(ids('20 madriers')).toEqual(['madrier']);
    expect(ids('4 madriers')).toEqual(['madrier']);
    expect(ids('sac 15')[0]).toBe('sac-charbon-15');
  });
  it('still returns nothing for unknown words or an empty query', () => {
    for (const query of ['', '   ', 'ciment', 'madrier ciment', 'constructor']) expect(ids(query), query).toEqual([]);
  });
});

describe('demo data honesty', () => {
  it('never ships an invented price', () => {
    for (const p of products) {
      expect(p.price, p.id).toBeNull();
      expect(p.priceType).toBe('on_quote');
      expect(p.isDemo).toBe(true);
    }
  });
});
