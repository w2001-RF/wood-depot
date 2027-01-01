import { translate } from '../i18n';
import type { Lang, Product } from '../types';

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\u064b-\u0655]/g, '') // arabic diacritics, including the hamza split off by NFD
    .replace(/ة/g, 'ه')
    .trim();
}

/** Everyday spellings (darija in Latin or Arabic letters, broken plurals) → a word found in the catalogue. */
const SYNONYMS = new Map<string, string>([
  ...alias('لوح', 'lou7', 'lo7', 'louh', 'loh', 'lou7a', 'louha', 'lwa7', 'lwah', 'alwah', 'الواح', 'لواح', 'لوحات'),
  ...alias('madrier', 'madriya', 'madriyat', 'madriyate', 'مادريي', 'مادريات'),
  ...alias('chevron', 'chifron', 'chefron', 'chivron', 'chifroun', 'شيفرون'),
  ...alias('coffrage', 'cofrage', 'kofraj', 'koffraj', 'coffraj', 'kofrage', 'قالب'),
  ...alias('charbon', 'fahm', 'fa7m', 'f7am', 'fhem', 'f7em', 'fakher', 'fa5er', 'فاخر'),
  ...alias('خشب', 'khchab', 'khcheb', 'khachab', '5chab', 'اخشاب'),
  ...alias('poteau', 'poto', 'potau'),
  ...alias('عمود', 'اعمده', 'عواميد'),
  ...alias('عارضه', 'عوارض', 'عارضات'),
  ...alias('دعامه', 'دعامات', 'دعائم'),
  ...alias('كيس', 'اكياس'),
]);

function alias(word: string, ...spellings: string[]): [string, string][] {
  return spellings.map((s) => [normalize(s), normalize(word)]);
}

const STOPWORDS = new Set(['x', 'de', 'du', 'des', 'd', 'la', 'le', 'les', 'l', 'en', 'pour', 'a', 'et', 'un', 'une', 'dyal', 'ديال', 'من']);

const UNITS: Record<string, 'm' | 'cm' | 'kg'> = { m: 'm', metre: 'm', metres: 'm', 'م': 'm', cm: 'cm', 'سم': 'cm', kg: 'kg', kilo: 'kg', kilos: 'kg', 'كلغ': 'kg', 'كيلو': 'kg' };
const UNIT = Object.keys(UNITS)
  .sort((a, b) => b.length - a.length)
  .join('|');
const MEASURE = new RegExp(`^(\\d+(?:\\.\\d+)?)(${UNIT})$`);
const SECTION = new RegExp(`^\\d+(?:\\.\\d+)?(?:x\\d+(?:\\.\\d+)?){1,2}(?:${UNIT})?$`);

/** "Madriers 10 × 5, 4 m" → ["madriers", "10x5", "4m"] */
function tokenize(query: string): string[] {
  return normalize(query)
    .replace(/(\d),(?=\d)/g, '$1.')
    .replace(/[øØ⌀]\s*(\d+(?:\.\d+)?)(?:\s*cm)?/g, '$1cm')
    .replace(new RegExp(`(\\d)\\s*(?:${UNIT})?\\s*[x×*]\\s*(?=\\d)`, 'g'), '$1x')
    .replace(new RegExp(`(\\d)\\s+(${UNIT})(?=[\\s,;)]|$)`, 'g'), '$1$2')
    .split(/[\s,;:()'’/]+/)
    .filter(Boolean);
}

const same = (a: number | undefined, b: number) => a !== undefined && Math.abs(a - b) < 1e-6;

function hasMeasure({ dimensions: d }: Product, n: number, unit: 'm' | 'cm' | 'kg'): boolean {
  if (unit === 'kg') return same(d.weightKg, n);
  if (unit === 'm') return same(d.lengthM, n);
  return [d.widthCm, d.thicknessCm, d.diameterCm, d.lengthM && d.lengthM * 100].some((x) => same(x, n));
}

/** "10x5" is a section (width and thickness, any order); "4x10x5" adds the length, in m or cm. */
function hasSection({ dimensions: d }: Product, section: string): boolean {
  const numbers = (section.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  const left = [d.widthCm, d.thicknessCm, numbers.length === 3 ? d.lengthM : undefined];
  return numbers.every((n) => {
    const i = left.findIndex((x, k) => same(x, n) || (k === 2 && x !== undefined && same(x * 100, n)));
    if (i < 0) return false;
    left[i] = undefined;
    return true;
  });
}

/** A word plus its singular, its form without the Arabic article, and their catalogue equivalents. */
function variants(word: string): string[] {
  const forms = [word];
  if (word.length > 3 && /[sx]$/.test(word)) forms.push(word.slice(0, -1));
  if (word.length > 4 && word.startsWith('ال')) forms.push(word.slice(2));
  return [...new Set(forms.flatMap((f) => (SYNONYMS.has(f) ? [f, SYNONYMS.get(f)!] : [f])))];
}

/**
 * Accent-insensitive search over names (fr+ar), slug, reference, category and usages.
 * Understands plurals, common darija spellings and dimensions ("10x5", "4 m", "15 kg").
 * A bare number next to words may be a quantity ("20 madriers"): it only ranks results.
 */
export function searchProducts(products: Product[], query: string, lang: Lang): Product[] {
  const all = tokenize(query);
  const useful = all.filter((t) => !STOPWORDS.has(t));
  const terms = useful.length ? useful : all;
  if (!terms.length) return [];
  const isNumber = (t: string) => /^\d+(?:\.\d+)?$/.test(t);
  const onlyNumbers = terms.every(isNumber);
  const scored: { p: Product; score: number }[] = [];
  for (const p of products) {
    const name = normalize(`${p.name.fr} ${p.name.ar}`);
    const hay = normalize(
      [
        p.name.fr,
        p.name.ar,
        p.slug,
        p.reference ?? '',
        translate(lang, `cat.${p.category}` as 'cat.construction'),
        ...p.usage.map((u) => `${translate('fr', `usage.${u}` as 'usage.formwork')} ${translate('ar', `usage.${u}` as 'usage.formwork')}`),
      ].join(' '),
    );
    /** 0 = no match */
    const scoreOf = (term: string): number => {
      const m = MEASURE.exec(term);
      if (m) return hasMeasure(p, Number(m[1]), UNITS[m[2]]) ? 2 : 0;
      if (SECTION.test(term)) return hasSection(p, term) ? 2 : 0;
      return Math.max(...variants(term).map((v) => (name.startsWith(v) ? 3 : name.includes(v) ? 2 : hay.includes(v) ? 1 : 0)));
    };
    let score = 0;
    let match = true;
    for (const term of terms) {
      if (isNumber(term)) {
        const hit = (['m', 'cm', 'kg'] as const).some((u) => hasMeasure(p, Number(term), u));
        if (hit) score += 1;
        else if (onlyNumbers) match = false;
        continue;
      }
      const s = scoreOf(term);
      if (!s) match = false;
      score += s;
    }
    if (match) scored.push({ p, score });
  }
  return scored.sort((a, b) => b.score - a.score).map((x) => x.p);
}
