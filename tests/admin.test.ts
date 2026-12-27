import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeCsv, HEADERS, parseCsv, planImport, toCsv } from '../src/admin/csv';
import { adminText } from '../src/admin/i18n';
import { EMPTY_DRAFT, freeId, parseDraft, slugify, toDraft, type Draft, type ProductRow } from '../src/admin/productDraft';
import { internationalPhone } from '../src/admin/QuotesPanel';
import { whatsappDigits } from '../src/admin/SettingsPanel';

const row = (over: Partial<ProductRow> = {}): ProductRow => ({
  id: 'madrier', slug: 'madrier', reference: 'MD-1', name_fr: 'Madrier', name_ar: 'مادريي', description_fr: 'Bois "rouge"; sec', description_ar: null, category: 'construction',
  dimensions: { lengthM: 3.9, widthCm: 22.5, thicknessCm: 7.5 }, unit: 'piece', price: 45.5, price_type: 'fixed', stock: 12, availability: 'in_stock', images: ['https://x/a.webp'],
  usage: ['construction', 'formwork'], featured: true, seasonal: false, shape: 'board', wood_tone: 'pine', active: true, sort_order: 3, ...over,
});
const draft = (over: Partial<Draft>): Draft => ({ ...EMPTY_DRAFT, id: 'x', name_fr: 'X', lengthM: '3', widthCm: '10', thicknessCm: '2,5', ...over });
const errors = (over: Partial<Draft>) => parseDraft(draft(over), []).errors;

describe('product form', () => {
  it('gives back the product it was given', () => {
    expect(parseDraft(toDraft(row()), row().images, 'madrier')).toEqual({ row: row(), errors: {} });
  });
  it('explains each mistake next to its field', () => {
    expect(errors({})).toEqual({});
    expect(errors({ name_fr: ' ' })).toEqual({ name_fr: 'required' });
    expect(errors({ widthCm: '' })).toEqual({ widthCm: 'required' });
    expect(errors({ lengthM: '390' })).toEqual({ lengthM: 'range' });
    expect(errors({ price: 'abc' })).toEqual({ price: 'number' });
    expect(errors({ price_type: 'fixed' })).toEqual({ price: 'price_needed' });
    expect(errors({ stock: '1,5' })).toEqual({ stock: 'number' });
    expect(errors({ id: 'Été' })).toEqual({ id: 'id' });
  });
  it('never leaves an empty stock on sale', () => {
    expect(errors({ stock: '0' })).toEqual({ availability: 'stock_empty' });
    expect(errors({ stock: '0', availability: 'limited' })).toEqual({ availability: 'stock_empty' });
    expect(errors({ stock: '0', availability: 'on_order' })).toEqual({});
  });
  it('drops the dimensions of another shape', () => {
    expect(parseDraft(draft({ shape: 'round', diameterCm: '12' }), []).row?.dimensions).toEqual({ lengthM: 3, diameterCm: 12 });
  });
  it('makes readable and unique ids', () => {
    expect(slugify('Poteau Ø 12 cm – Été')).toBe('poteau-o-12-cm-ete');
    expect(freeId('Madrier', (id) => id === 'madrier' || id === 'madrier-2')).toBe('madrier-3');
  });
});

describe('CSV import', () => {
  const plan = (text: string, existing = [row()]) => {
    const p = planImport(text, existing);
    if (!p.ok) throw new Error(p.reason);
    return p;
  };
  it('reads quotes, separators and Windows files', () => {
    expect(parseCsv('a;b\r\n"x;""y""\nz";2\r\n;\r\n')).toEqual([['a', 'b'], ['x;"y"\nz', '2']]);
    expect(parseCsv('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']]);
    expect(decodeCsv(new Uint8Array([0xe9, 0x74, 0xe9]).buffer)).toBe('été');
  });
  it('exports a file that comes back unchanged', () => {
    const all = [row(), row({ id: 'sac', slug: 'sac', reference: null, shape: 'bag', dimensions: { weightKg: 15 }, stock: null, price: null, price_type: 'on_quote', category: 'seasonal', wood_tone: 'charcoal', unit: 'bag', usage: [] })];
    const p = plan(toCsv(all), all);
    expect(p.lines.map((l) => [l.kind, l.errors, l.duplicate])).toEqual([['same', {}, false], ['same', {}, false]]);
    expect(p.unknownColumns).toEqual([]);
  });
  it('updates only the columns present in the file', () => {
    const [l] = plan(`reference;prix_mad\nMD-1;1 250,50`).lines;
    expect(l.kind).toBe('update');
    expect(l.row).toEqual(row({ price: 1250.5 }));
  });
  it('reports errors line by line, and duplicates', () => {
    const p = plan(`${HEADERS.name_fr};${HEADERS.shape};${HEADERS.weightKg};${HEADERS.stock};${HEADERS.reference};couleur\nA;Sac;10;;R1;x\nB;Sac;10;0;R2;x\nC;Sac;10;;R1;x\nD;Cube;10;;;x`);
    expect(p.lines.map((l) => [l.line, !!l.row, l.duplicate, l.errors])).toEqual([
      [2, true, false, {}], [3, false, false, { availability: 'stock_empty' }], [4, false, true, {}], [5, false, false, { shape: 'choice' }],
    ]);
    expect(p.unknownColumns).toEqual(['couleur']);
  });
  it('refuses files that are not a catalogue', () => {
    expect(planImport('', [])).toEqual({ ok: false, reason: 'empty' });
    expect(planImport('foo;bar\n1;2', [])).toEqual({ ok: false, reason: 'no_name' });
  });
});

describe('phones and texts', () => {
  it('builds international numbers', () => {
    for (const p of ['06 12 34 56 78', '+212 612-345678', '00212612345678']) expect(internationalPhone(p)).toBe('212612345678');
    for (const p of ['0612345678', '+212 6 12 34 56 78', '212612345678']) expect(whatsappDigits(p)).toBe('212612345678');
    expect(whatsappDigits('')).toBeNull();
    expect(whatsappDigits('12')).toBeUndefined();
  });
  it('fills in the message to the customer', () => {
    expect(adminText('ar', 'quotes.hello', { name: 'Ali', ref: 'DV-1' })).toContain('Ali');
    expect(adminText('fr', 'quotes.hello', { name: 'Ali', ref: 'DV-1' })).toContain('demande DV-1');
  });
});

describe('session and requests', () => {
  type Call = { url: string; init: RequestInit & { headers: Record<string, string> } };
  let calls: Call[];
  let answer: (c: Call) => { status?: number; body?: unknown } | Promise<{ status?: number; body?: unknown }>;
  const store = new Map<string, string>();
  const token = (n: number) => ({ access_token: `t${n}`, refresh_token: `r${n}`, expires_in: 3600, user: { email: 'a@b.c' } });

  beforeEach(() => {
    vi.resetModules();
    calls = [];
    store.clear();
    vi.stubEnv('VITE_DATA_SOURCE', 'supabase');
    vi.stubEnv('VITE_SUPABASE_URL', 'https://db.test');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
    vi.stubGlobal('window', { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } });
    vi.stubGlobal('fetch', async (url: string, init: Call['init']) => {
      const c = { url, init };
      calls.push(c);
      const { status = 200, body = [] } = await answer(c);
      return new Response(JSON.stringify(body), { status });
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  const load = async () => ({ ...(await import('../src/admin/session')), repo: (await import('../src/admin/repository')).adminRepository });
  const bearer = (c: Call) => c.init.headers.Authorization;

  it('refuses a wrong password and keeps no session', async () => {
    const m = await load();
    answer = () => ({ status: 400, body: {} });
    await expect(m.signIn('a@b.c', 'x')).rejects.toMatchObject({ code: 'credentials' });
    expect(m.readSession()).toBeNull();
    await expect(m.repo.products()).rejects.toMatchObject({ code: 'signed_out' });
  });
  it('renews an expired token once for simultaneous requests, then retries', async () => {
    const m = await load();
    answer = (c) => (c.url.includes('grant_type=password') ? { body: token(1) } : c.url.includes('grant_type=refresh') ? { body: token(2) } : bearer(c) === 'Bearer t1' ? { status: 401 } : { body: [{ id: 'x' }] });
    await m.signIn(' a@b.c ', 'x');
    const [p, c] = await Promise.all([m.repo.products(), m.repo.categories()]);
    expect([p.length, c.length]).toEqual([1, 1]);
    expect(calls.filter((x) => x.url.includes('grant_type=refresh'))).toHaveLength(1);
    expect(m.readSession()?.accessToken).toBe('t2');
  });
  it('signs out when the renewal is refused, but not when the network is down', async () => {
    const m = await load();
    answer = (c) => (c.url.includes('grant_type=password') ? { body: { ...token(1), expires_in: 0 } } : Promise.reject(new Error('offline')));
    await m.signIn('a@b.c', 'x');
    await expect(m.repo.products()).rejects.toMatchObject({ code: 'network' });
    expect(m.readSession()).not.toBeNull();
    answer = () => ({ status: 400, body: {} });
    await expect(m.repo.products()).rejects.toMatchObject({ code: 'signed_out' });
    expect(m.readSession()).toBeNull();
  });
  it('reports a write that changed nothing, and database refusals', async () => {
    const m = await load();
    answer = () => ({ body: token(1) });
    await m.signIn('a@b.c', 'x');
    answer = () => ({ body: [] });
    await expect(m.repo.setQuoteStatus('q', 'quoted')).rejects.toMatchObject({ code: 'forbidden' });
    answer = () => ({ status: 409, body: { code: '23505' } });
    await expect(m.repo.createProduct(row())).rejects.toMatchObject({ code: 'duplicate' });
    answer = () => ({ status: 400, body: { code: '23514' } });
    await expect(m.repo.updateProduct('madrier', { stock: 0 })).rejects.toMatchObject({ code: 'invalid' });
  });
  it('deletes only photos stored by the site', async () => {
    const m = await load();
    answer = () => ({ body: token(1) });
    await m.signIn('a@b.c', 'x');
    await m.repo.deletePhotos(['https://elsewhere/a.jpg']);
    expect(calls).toHaveLength(1);
    await m.repo.deletePhotos(['https://db.test/storage/v1/object/public/product-photos/madrier/a.webp']);
    expect(JSON.parse(calls[1].init.body as string)).toEqual({ prefixes: ['madrier/a.webp'] });
  });
});
