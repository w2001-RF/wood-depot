import { appConfig } from '../config/env';
import type { QuoteRequest } from '../types';

/** A quote request before anyone gave it a reference. */
export type QuoteDraft = Omit<QuoteRequest, 'id'>;

/**
 * Persistence boundary for quote requests. `requestKey` identifies one request:
 * sending it again, corrected or not, updates it instead of creating a second one.
 */
export interface QuoteRepository {
  /** `local` keeps nothing after the visit: WhatsApp is the only hand-off. */
  kind: 'local' | 'supabase';
  /** Resolves with the reference; rejects with a QuoteError when the request was not stored. */
  send(draft: QuoteDraft, requestKey: string, humanToken: string | null): Promise<string>;
}

export class QuoteError extends Error {}

export function newQuoteId(): string {
  const r = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `DV-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${r}`;
}

/** UUID v4. crypto.randomUUID() only exists over HTTPS, not when testing from a phone on the local network. */
export function newRequestKey(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function localRepository(): QuoteRepository {
  const references = new Map<string, string>();
  return {
    kind: 'local',
    async send(_draft, requestKey) {
      const known = references.get(requestKey) ?? newQuoteId();
      references.set(requestKey, known);
      return known;
    },
  };
}

const TIMEOUT_MS = 12_000;

/** Calls supabase/functions/submit-quote. The browser never writes to the database itself. */
function supabaseRepository(url: string | null, key: string | null): QuoteRepository {
  return {
    kind: 'supabase',
    async send(d, requestKey, humanToken) {
      if (!url || !key) throw new QuoteError('config');
      if (!humanToken) throw new QuoteError('human');
      const res = await fetch(`${url.replace(/\/$/, '')}/functions/v1/submit-quote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: key },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        body: JSON.stringify({
          requestKey,
          customerName: d.customerName,
          phone: d.phone,
          city: d.city,
          deliveryRequired: d.deliveryRequired,
          deliveryZone: d.deliveryZone,
          contactMethod: d.contactMethod,
          projectType: d.projectType,
          message: d.message,
          language: d.language,
          consent: true, // the form cannot be sent without it
          items: d.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
          turnstileToken: humanToken,
        }),
      });
      const body = (await res.json().catch(() => null)) as { reference?: unknown; error?: unknown } | null;
      if (!res.ok || typeof body?.reference !== 'string') throw new QuoteError(typeof body?.error === 'string' ? body.error : `http ${res.status}`);
      return body.reference;
    },
  };
}

export const quoteRepository: QuoteRepository =
  appConfig.dataSource === 'supabase' ? supabaseRepository(appConfig.supabaseUrl, appConfig.supabaseAnonKey) : localRepository();
