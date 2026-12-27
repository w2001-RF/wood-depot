/**
 * Public entry point for quote requests. Free of Deno APIs so that the project's
 * own tests can run it; `index.ts` provides the environment.
 */
export interface QuoteDeps {
  allowedOrigins: string[];
  verifyHuman(token: string, ip: string): Promise<boolean>;
  hashIp(ip: string): Promise<string>;
  /** Calls submit_quote(); rejects with the message raised by the database. */
  store(payload: QuotePayload, ipHash: string): Promise<string>;
}

export interface QuotePayload {
  requestKey: string;
  customerName: string;
  phone: string;
  city: string;
  deliveryRequired: boolean;
  deliveryZone: string | null;
  contactMethod: 'whatsapp' | 'phone';
  projectType: string;
  message: string | null;
  language: 'fr' | 'ar';
  items: { productId: string; quantity: number }[];
}

const MAX_BODY = 20_000;
const MAX_LINES = 100;
const MAX_QTY = 9999;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROJECTS = ['construction', 'greenhouse', 'formwork', 'agriculture', 'charcoal', 'other'];

/** Returns the cleaned request, or the name of the first invalid field. */
export function parseQuote(body: unknown): { ok: true; payload: QuotePayload } | { ok: false; field: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const bad = (field: string) => ({ ok: false as const, field });

  const requestKey = str(b.requestKey);
  if (!UUID.test(requestKey)) return bad('requestKey');
  const customerName = str(b.customerName);
  if (customerName.length < 2 || customerName.length > 120) return bad('customerName');
  const phone = str(b.phone).replace(/[\s.\-()]/g, '');
  if (!/^(?:\+212|00212|0)[5-7]\d{8}$/.test(phone)) return bad('phone');
  const city = str(b.city);
  if (city.length < 2 || city.length > 120) return bad('city');
  if (typeof b.deliveryRequired !== 'boolean') return bad('deliveryRequired');
  const deliveryZone = str(b.deliveryZone);
  if (deliveryZone.length > 200) return bad('deliveryZone');
  if (b.contactMethod !== 'whatsapp' && b.contactMethod !== 'phone') return bad('contactMethod');
  const projectType = str(b.projectType);
  if (!PROJECTS.includes(projectType)) return bad('projectType');
  const message = str(b.message);
  if (message.length > 2000) return bad('message');
  if (b.language !== 'fr' && b.language !== 'ar') return bad('language');
  if (b.consent !== true) return bad('consent');

  if (!Array.isArray(b.items) || b.items.length > MAX_LINES) return bad('items');
  const quantities = new Map<string, number>();
  for (const raw of b.items as unknown[]) {
    const item = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const id = str(item.productId);
    const n = item.quantity;
    if (!id || id.length > 80 || typeof n !== 'number' || !Number.isInteger(n) || n < 1) return bad('items');
    const total = (quantities.get(id) ?? 0) + n;
    if (total > MAX_QTY) return bad('items');
    quantities.set(id, total);
  }
  if (!quantities.size && message.length < 5) return bad('items');

  return {
    ok: true,
    payload: {
      requestKey,
      customerName,
      phone,
      city,
      deliveryRequired: b.deliveryRequired,
      deliveryZone: (b.deliveryRequired && deliveryZone) || null,
      contactMethod: b.contactMethod,
      projectType,
      message: message || null,
      language: b.language,
      items: [...quantities].map(([productId, quantity]) => ({ productId, quantity })),
    },
  };
}

/** Errors raised by submit_quote() that the site knows how to handle. */
const KNOWN: Record<string, number> = { rate_limited: 429, unknown_product: 422, quote_locked: 409 };

export async function handleQuote(req: Request, deps: QuoteDeps): Promise<Response> {
  const origin = req.headers.get('origin') ?? '';
  const allowed = deps.allowedOrigins.includes(origin);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Vary: 'Origin',
    ...(allowed
      ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'content-type, apikey, authorization' }
      : {}),
  };
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });

  if (!allowed) return reply(403, { error: 'origin' });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return reply(405, { error: 'method' });

  const raw = await req.text();
  if (raw.length > MAX_BODY) return reply(413, { error: 'too_large' });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply(400, { error: 'json' });
  }
  const parsed = parseQuote(body);
  if (!parsed.ok) return reply(400, { error: 'invalid', field: parsed.field });

  const ip = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown';
  const token = (body as { turnstileToken?: unknown }).turnstileToken;
  try {
    if (typeof token !== 'string' || !token || !(await deps.verifyHuman(token, ip))) return reply(403, { error: 'human' });
    return reply(200, { reference: await deps.store(parsed.payload, await deps.hashIp(ip)) });
  } catch (e) {
    const message = e instanceof Error ? e.message : '';
    if (KNOWN[message]) return reply(KNOWN[message], { error: message });
    console.error('[submit-quote]', message);
    return reply(500, { error: 'server' });
  }
}
