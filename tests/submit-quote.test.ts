import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleQuote, parseQuote, type QuoteDeps } from '../supabase/functions/submit-quote/handler';

const SITE = 'https://site.test';
const body = {
  requestKey: '11111111-1111-4111-8111-111111111111', customerName: ' Youssef ', phone: '06 12 34 56 78', city: 'Sidi Slimane', deliveryRequired: false, deliveryZone: 'ignored',
  contactMethod: 'phone', projectType: 'other', message: '', language: 'fr', consent: true, items: [{ productId: 'madrier', quantity: 2 }, { productId: 'madrier', quantity: 3 }], turnstileToken: 'ok',
};
const deps = (over: Partial<QuoteDeps> = {}): QuoteDeps => ({ allowedOrigins: [SITE], verifyHuman: async (t) => t === 'ok', hashIp: async (ip) => `h(${ip})`, store: vi.fn(async () => 'DV-1'), ...over });
const call = (b: unknown, d = deps(), init: RequestInit = {}) =>
  handleQuote(new Request('https://f.test', { method: 'POST', headers: { origin: SITE, 'x-forwarded-for': '1.2.3.4, 5.6.7.8' }, body: typeof b === 'string' ? b : JSON.stringify(b), ...init }), d);

afterEach(() => vi.restoreAllMocks());

describe('submit-quote function', () => {
  it('stores a cleaned request and answers with its reference', async () => {
    const d = deps();
    const res = await call(body, d);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ reference: 'DV-1' });
    expect(res.headers.get('access-control-allow-origin')).toBe(SITE);
    expect(d.store).toHaveBeenCalledWith(expect.objectContaining({ customerName: 'Youssef', phone: '0612345678', deliveryZone: null, message: null, items: [{ productId: 'madrier', quantity: 5 }] }), 'h(1.2.3.4)');
  });

  it('names the invalid field', () => {
    const cases: [string, unknown][] = [
      ['requestKey', 'x'], ['customerName', 'Y'], ['phone', '123'], ['city', ''], ['deliveryRequired', 'yes'], ['contactMethod', 'fax'], ['projectType', 'x'], ['language', 'en'], ['consent', false],
      ['message', 'x'.repeat(2001)], ['items', []], ['items', 'x'], ['items', [{ productId: 'a', quantity: 0 }]], ['items', [{ productId: 'a', quantity: 1.5 }]], ['items', [{ productId: 'a', quantity: 9999 }, { productId: 'a', quantity: 1 }]], ['items', [null]],
    ];
    for (const [field, value] of cases) expect(parseQuote({ ...body, [field]: value }), `${field}=${JSON.stringify(value)?.slice(0, 40)}`).toEqual({ ok: false, field });
    for (const junk of [null, 'x', 3, []]) expect(parseQuote(junk).ok).toBe(false);
  });

  it('refuses robots, other sites, bad JSON and oversized bodies without storing anything', async () => {
    const d = deps();
    expect((await call({ ...body, turnstileToken: 'bad' }, d)).status).toBe(403);
    expect((await call({ ...body, turnstileToken: undefined }, d)).status).toBe(403);
    expect((await call(body, d, { headers: { origin: 'https://evil.test' } })).status).toBe(403);
    expect((await call('{', d)).status).toBe(400);
    expect((await call('x'.repeat(20_001), d)).status).toBe(413);
    expect(d.store).not.toHaveBeenCalled();
  });

  it('answers the browser preflight', async () => {
    const res = await handleQuote(new Request('https://f.test', { method: 'OPTIONS', headers: { origin: SITE } }), deps());
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-headers')).toContain('apikey');
  });

  it('passes known refusals on and hides internal errors', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const failing = (m: string) => call(body, deps({ store: async () => Promise.reject(new Error(m)) }));
    expect((await failing('rate_limited')).status).toBe(429);
    expect((await failing('unknown_product')).status).toBe(422);
    expect((await failing('quote_locked')).status).toBe(409);
    const res = await failing('password=secret');
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'server' });
  });
});
