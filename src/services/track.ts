import { appConfig } from '../config/env';

export type TrackedEvent = 'product_view' | 'cart_add' | 'quote_start' | 'quote_sent' | 'whatsapp_click';

const seen = new Set<string>();

/**
 * Adds one to a daily counter: event and product only, nothing about the visitor.
 * Never delays or breaks the page; does nothing without a database.
 */
export function track(event: TrackedEvent, productId?: string): void {
  if (appConfig.dataSource !== 'supabase' || !appConfig.supabaseUrl || !appConfig.supabaseAnonKey || typeof window === 'undefined') return;
  if (event === 'product_view') {
    // looking at the same product again in one visit is still one view
    if (seen.has(productId!)) return;
    seen.add(productId!);
  }
  const key = appConfig.supabaseAnonKey;
  void fetch(`${appConfig.supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/track_event`, {
    method: 'POST',
    keepalive: true, // a click on WhatsApp leaves the page
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_event: event, p_product: productId ?? null }),
  }).catch(() => {});
}
