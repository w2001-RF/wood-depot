// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Quotation = ReturnType<(typeof import('../src/hooks/useQuotation'))['useQuotation']>;
let root: Root;
let q: Quotation;
let sent: { requestKey: string; city: string; turnstileToken: string }[];
let answer: (n: number) => Response | Promise<Response>;

const ok = (reference: string) => new Response(JSON.stringify({ reference }));
const refused = (status: number, error: string) => new Response(JSON.stringify({ error }), { status });

async function mount(source: 'supabase' | 'mock') {
  vi.resetModules();
  vi.stubEnv('VITE_DATA_SOURCE', source);
  vi.stubEnv('VITE_SUPABASE_URL', 'https://db.test');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
  const { useQuotation } = await import('../src/hooks/useQuotation');
  root = createRoot(document.createElement('div'));
  const Probe = () => ((q = useQuotation()), null);
  act(() => root.render(createElement(Probe)));
  act(() => q.setForm((f) => ({ ...f, customerName: 'Youssef', phone: '0612345678', city: 'Kénitra', message: 'Bois pour étable', consent: true })));
}
const submit = () => {
  q.tokens.put(`token-${sent.length + 1}`);
  return act(async () => void (await q.submit()));
};

beforeEach(() => {
  sent = [];
  answer = () => ok('DV-1');
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.includes('/rpc/track_event')) return new Response(null, { status: 204 });
    sent.push(JSON.parse(init.body as string));
    return answer(sent.length);
  });
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('quote form with a database', () => {
  beforeEach(() => mount('supabase'));

  it('shows the reference given by the server', async () => {
    await submit();
    expect(q.storage).toBe('saved');
    expect(q.message).toContain('Référence : DV-1');
  });

  it('keeps WhatsApp available, without a reference, when the server fails', async () => {
    answer = () => Promise.reject(new TypeError('network'));
    await submit();
    expect(q.storage).toBe('failed');
    expect(q.url).toContain('https://wa.me/');
    expect(q.message).toContain('Bois pour étable');
    expect(q.message).not.toContain('Référence');
    expect(q.sending).toBe(false);
  });

  it('sends once on a double click', async () => {
    q.tokens.put('t');
    await act(async () => void (await Promise.all([q.submit(), q.submit()])));
    expect(sent).toHaveLength(1);
  });

  it('corrects the same request, and starts another one for a newly opened form', async () => {
    await submit();
    act(() => q.edit());
    act(() => q.setForm((f) => ({ ...f, city: 'Rabat' })));
    await submit();
    expect(sent.map((s) => s.city)).toEqual(['Kénitra', 'Rabat']);
    expect(sent[1].requestKey).toBe(sent[0].requestKey);
    expect(sent[1].turnstileToken).not.toBe(sent[0].turnstileToken);
    act(() => q.startNew());
    await submit();
    expect(sent[2].requestKey).not.toBe(sent[0].requestKey);
  });

  it('opens a new request when the depot already handles the first one', async () => {
    answer = (n) => (n === 1 ? refused(409, 'quote_locked') : ok('DV-2'));
    q.tokens.onReset(() => setTimeout(() => q.tokens.put('next'), 0));
    await submit();
    expect(q.storage).toBe('saved');
    expect(q.message).toContain('DV-2');
    expect(sent[1].requestKey).not.toBe(sent[0].requestKey);
  });

  it('does not send without consent', async () => {
    act(() => q.setForm((f) => ({ ...f, consent: false })));
    let errors: unknown;
    await act(async () => void (errors = await q.submit()));
    expect(errors).toEqual({ consent: 'quote.err.consent' });
    expect(sent).toHaveLength(0);
  });
});

describe('quote form without a database', () => {
  it('works through WhatsApp only and keeps its reference when corrected', async () => {
    await mount('mock');
    await submit();
    const first = q.submitted!.id;
    expect(q.storage).toBe('local');
    act(() => q.edit());
    await submit();
    expect(q.submitted!.id).toBe(first);
    expect(first).toMatch(/^DV-/);
    expect(sent).toHaveLength(0);
  });
});
