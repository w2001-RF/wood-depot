import { translate } from '../i18n';
import type { Lang, Product } from '../types';

const num = (n: number, lang: Lang, digits = 0) =>
  n.toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-US', { minimumFractionDigits: digits, maximumFractionDigits: Math.max(digits, 1) });

/** "4,00 m × 10 cm × 5 cm" · "2,50 m · Ø 10 cm" · "15 kg" */
export function formatDims(p: Product, lang: Lang): string {
  const d = p.dimensions;
  const m = lang === 'ar' ? 'م' : 'm';
  const cm = lang === 'ar' ? 'سم' : 'cm';
  if (p.shape === 'bag') return `${num(d.weightKg ?? 0, lang)} ${lang === 'ar' ? 'كلغ' : 'kg'}`;
  if (p.shape === 'bulk') return translate(lang, 'product.soldPerKg');
  const len = `${num(d.lengthM ?? 0, lang, 2)} ${m}`;
  if (p.shape === 'round') return `${len} · Ø ${num(d.diameterCm ?? 0, lang)} ${cm}`;
  return `${len} × ${num(d.widthCm ?? 0, lang)} ${cm} × ${num(d.thicknessCm ?? 0, lang)} ${cm}`;
}

/** "45,00 MAD / pièce", "Indicatif : 45,00 MAD / pièce" or "Sur devis". */
export function formatPrice(p: Product, lang: Lang): string {
  if (p.priceType === 'on_quote' || p.price === null || p.price <= 0) return translate(lang, 'price.onQuote');
  const price = translate(lang, 'price.perUnit', { price: num(p.price, lang, 2), unit: translate(lang, `unit.${p.unit}` as 'unit.piece') });
  return p.priceType === 'indicative' ? translate(lang, 'price.indicative', { price }) : price;
}

export function formatNumber(n: number, lang: Lang) {
  return num(n, lang);
}

/** Dimensions worth repeating in a quote; undefined when unknown or already in the name. */
export function quoteDims(p: Product, lang: Lang): string | undefined {
  if (p.shape === 'bulk') return undefined;
  const d = p.dimensions;
  const known = p.shape === 'bag' ? d.weightKg : p.shape === 'round' ? d.lengthM && d.diameterCm : d.lengthM && d.widthCm && d.thicknessCm;
  if (!known) return undefined;
  const dims = formatDims(p, lang);
  return p.name[lang].includes(dims) ? undefined : dims;
}

export function formatLen(m: number, lang: Lang) {
  return `${num(m, lang, 2)} ${lang === 'ar' ? 'م' : 'm'}`;
}
export function formatCm(cm: number, lang: Lang) {
  return `${num(cm, lang)} ${lang === 'ar' ? 'سم' : 'cm'}`;
}
