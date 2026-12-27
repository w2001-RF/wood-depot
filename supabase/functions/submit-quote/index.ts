// Deno entry point. All the logic, and its tests, live around handler.ts.
import { handleQuote } from './handler.ts';

const need = (name: string): string => {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`${name} is not set`);
  return v;
};

// provided by Supabase
const url = need('SUPABASE_URL');
const serviceKey = need('SUPABASE_SERVICE_ROLE_KEY');
// set with `supabase secrets set`
const turnstileSecret = need('TURNSTILE_SECRET_KEY');
const ipSalt = need('IP_HASH_SALT');
const allowedOrigins = need('ALLOWED_ORIGINS').split(',').map((o) => o.trim());

Deno.serve((req) =>
  handleQuote(req, {
    allowedOrigins,
    async verifyHuman(token, ip) {
      const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secret: turnstileSecret, response: token, ...(ip === 'unknown' ? {} : { remoteip: ip }) }),
      });
      return (await res.json()).success === true;
    },
    async hashIp(ip) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${ipSalt}:${ip}`));
      return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    },
    async store(payload, ipHash) {
      const res = await fetch(`${url}/rest/v1/rpc/submit_quote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
        body: JSON.stringify({ payload, caller_hash: ipHash }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.message ?? `database ${res.status}`);
      return body as string;
    },
  }),
);
