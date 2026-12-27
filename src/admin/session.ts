import { appConfig } from '../config/env';
import { safeLocal } from '../utils/safeStorage';

/** Sign-in against Supabase Auth, by plain `fetch` like the rest of the site. */
export interface Session {
  accessToken: string;
  refreshToken: string;
  /** ms since epoch */
  expiresAt: number;
  email: string;
}

export type AdminErrorCode = 'config' | 'credentials' | 'network' | 'signed_out' | 'forbidden' | 'duplicate' | 'invalid' | 'too_large' | 'server';

export class AdminError extends Error {
  constructor(
    public code: AdminErrorCode,
    detail = '',
  ) {
    super(detail || code);
  }
}

const KEY = 'wd-admin';
const TIMEOUT_MS = 20_000;

export const adminConfigured = () => appConfig.dataSource === 'supabase' && !!appConfig.supabaseUrl && !!appConfig.supabaseAnonKey;
export const baseUrl = () => {
  if (!adminConfigured()) throw new AdminError('config');
  return appConfig.supabaseUrl!.replace(/\/$/, '');
};
export const anonKey = () => appConfig.supabaseAnonKey!;

/** fetch() with a time limit, whose failures are all AdminError('network'). */
export async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (e) {
    throw new AdminError('network', e instanceof Error ? e.message : '');
  }
}

export function readSession(): Session | null {
  try {
    const s = JSON.parse((safeLocal?.getItem(KEY) as string | null) ?? 'null') as Session | null;
    return s?.accessToken && s.refreshToken ? s : null;
  } catch {
    return null;
  }
}

function keep(s: Session | null) {
  if (s) safeLocal?.setItem(KEY, JSON.stringify(s));
  else safeLocal?.removeItem(KEY);
}

async function requestToken(grant: 'password' | 'refresh_token', body: Record<string, string>): Promise<Session> {
  const res = await send(`${baseUrl()}/auth/v1/token?grant_type=${grant}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anonKey() },
    body: JSON.stringify(body),
  });
  if (res.status === 429 || res.status >= 500) throw new AdminError('server', `auth ${res.status}`);
  if (!res.ok) throw new AdminError(grant === 'password' ? 'credentials' : 'signed_out');
  const t = (await res.json()) as { access_token: string; refresh_token: string; expires_in: number; user?: { email?: string } };
  const session = { accessToken: t.access_token, refreshToken: t.refresh_token, expiresAt: Date.now() + t.expires_in * 1000, email: t.user?.email ?? '' };
  keep(session);
  return session;
}

export const signIn = (email: string, password: string) => requestToken('password', { email: email.trim(), password });

export async function signOut() {
  const s = readSession();
  keep(null);
  if (s) await send(`${baseUrl()}/auth/v1/logout?scope=local`, { method: 'POST', headers: { apikey: anonKey(), Authorization: `Bearer ${s.accessToken}` } }).catch(() => {});
}

let refreshing: Promise<Session> | null = null;

/** A valid access token, renewed when it is about to expire. `stale` is a token the server just refused. */
export async function accessToken(stale?: string): Promise<string> {
  // read every time: another tab may have renewed it
  const s = readSession();
  if (!s) throw new AdminError('signed_out');
  if (s.expiresAt - Date.now() > 60_000 && s.accessToken !== stale) return s.accessToken;
  refreshing ??= requestToken('refresh_token', { refresh_token: s.refreshToken }).finally(() => {
    refreshing = null;
  });
  try {
    return (await refreshing).accessToken;
  } catch (e) {
    if (e instanceof AdminError && e.code === 'signed_out') keep(null);
    throw e;
  }
}
