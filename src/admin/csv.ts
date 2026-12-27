import { CHOICES, EMPTY_DRAFT, FIELDS, freeId, parseDraft, splitUsage, toDraft, type Draft, type DraftErrors, type Field, type ProductRow } from './productDraft';

/** Column titles of the file, in French like the spreadsheets of the depot. */
export const HEADERS: Record<Field, string> = {
  id: 'identifiant', reference: 'reference', name_fr: 'nom_fr', name_ar: 'nom_ar', description_fr: 'description_fr', description_ar: 'description_ar', category: 'categorie', shape: 'forme', wood_tone: 'essence',
  lengthM: 'longueur_m', widthCm: 'largeur_cm', thicknessCm: 'epaisseur_cm', diameterCm: 'diametre_cm', weightKg: 'poids_kg', unit: 'unite', price: 'prix_mad', price_type: 'type_prix', stock: 'stock',
  availability: 'disponibilite', usage: 'usages', featured: 'a_la_une', seasonal: 'saisonnier', active: 'actif', sort_order: 'ordre',
};
export const MAX_ROWS = 1000;

/** RFC 4180, with `;` or `,` or tab as separator (Excel uses `;` in French). */
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^\ufeff/, '');
  const first = s.split(/\r?\n/, 1)[0];
  const sep = [';', '\t', ','].reduce((a, b) => (first.split(b).length > first.split(a).length ? b : a));
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endCell = () => {
    row.push(cell);
    cell = '';
  };
  const endRow = () => {
    endCell();
    if (row.some((c) => c.trim())) rows.push(row);
    row = [];
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') cell += s[++i];
      else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === sep) endCell();
    else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) endRow();
  return rows;
}

/** Excel saves plain "CSV" in the Windows code page rather than UTF-8. */
export function decodeCsv(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export interface ImportLine {
  /** line in the spreadsheet, titles included */
  line: number;
  name: string;
  kind: 'new' | 'update' | 'same';
  row: ProductRow | null;
  errors: DraftErrors;
  duplicate: boolean;
}

export type ImportPlan = { ok: true; lines: ImportLine[]; unknownColumns: string[] } | { ok: false; reason: 'empty' | 'no_name' | 'too_many' };

/**
 * Compares the file with the catalogue without saving anything. A product is
 * recognised by its id, then its reference. Columns left out of the file keep
 * their current value, so a file with only `reference` and `prix_mad` updates prices.
 */
export function planImport(text: string, existing: ProductRow[]): ImportPlan {
  const [titles, ...rows] = parseCsv(text);
  if (!titles || !rows.length) return { ok: false, reason: 'empty' };
  if (rows.length > MAX_ROWS) return { ok: false, reason: 'too_many' };
  const columns = titles.map((t) => FIELDS.find((f) => HEADERS[f] === t.trim().toLowerCase()) ?? null);
  if (!columns.some((c) => c === 'name_fr' || c === 'id' || c === 'reference')) return { ok: false, reason: 'no_name' };

  const byId = new Map(existing.map((p) => [p.id, p]));
  const byReference = new Map(existing.filter((p) => p.reference).map((p) => [p.reference!, p]));
  const slugs = new Set(existing.map((p) => p.slug));
  const seenIds = new Set<string>();
  const seenReferences = new Set<string>();

  const lines = rows.map((cells, i): ImportLine => {
    const given: Partial<Draft> = {};
    columns.forEach((f, c) => {
      if (f) given[f] = (cells[c] ?? '').trim();
    });
    const current = given.id ? byId.get(given.id) : given.reference ? byReference.get(given.reference) : undefined;
    const base = current ? toDraft(current) : EMPTY_DRAFT;
    const draft: Draft = { ...base, ...given };
    // for a new product an empty cell means "usual value"
    if (!current) for (const f of FIELDS) if (!draft[f]) draft[f] = EMPTY_DRAFT[f];
    draft.id = current?.id ?? (given.id || freeId(draft.name_fr, (id) => byId.has(id) || slugs.has(id) || seenIds.has(id)));

    const { row, errors } = parseDraft(draft, current?.images ?? [], current?.slug);
    const reference = draft.reference.trim();
    const owner = reference ? byReference.get(reference) : undefined;
    const duplicate = (!!draft.id && seenIds.has(draft.id)) || (!!reference && (seenReferences.has(reference) || (!!owner && owner.id !== draft.id)));
    seenIds.add(draft.id);
    if (reference) seenReferences.add(reference);
    const same = !!current && !!row && JSON.stringify(toDraft(row)) === JSON.stringify(toDraft(current));
    return { line: i + 2, name: draft.name_fr || draft.id || reference, kind: current ? (same ? 'same' : 'update') : 'new', row: duplicate ? null : row, errors, duplicate };
  });
  return { ok: true, lines, unknownColumns: titles.filter((t, i) => !columns[i] && t.trim()) };
}

const cell = (v: string) => (/[";\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** The current catalogue as a file that Excel opens directly, and that can be imported back. */
export function toCsv(products: ProductRow[]): string {
  const label = (f: Field, v: string) => (f in CHOICES && v ? ((CHOICES as Record<string, Record<string, readonly string[]>>)[f][v]?.[0] ?? v) : v);
  const lines = products.map((p) => {
    const d = toDraft(p);
    return FIELDS.map((f) => cell(f === 'usage' ? splitUsage(d.usage).map((u) => label('usage', u)).join(' | ') : label(f, d[f]))).join(';');
  });
  return `\ufeff${[FIELDS.map((f) => HEADERS[f]).join(';'), ...lines].join('\r\n')}\r\n`;
}
