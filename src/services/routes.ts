import type { Route } from '../types';

/** Where the visitor is. `slug` is only set on a product page. */
export interface Place {
  route: Route;
  slug: string | null;
}

/** The single-file build has no server behind it: it keeps `#/…` addresses. */
const HASH_MODE = import.meta.env.MODE === 'single';
const BASE = import.meta.env.BASE_URL;

export const PATHS: Record<Exclude<Route, 'product' | 'notFound'>, string> = {
  home: '',
  depot: 'depot',
  catalog: 'catalogue',
  solutions: 'solutions',
  configurator: 'configurateur',
  about: 'a-propos',
  contact: 'contact',
  privacy: 'confidentialite',
  admin: 'admin',
};
const ROUTES = new Map(Object.entries(PATHS).map(([r, p]) => [p, r as Route]));
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Address of a page below the site root: "catalogue/madrier". */
export const pathOf = (route: Route, slug?: string | null): string => (route === 'product' ? `${PATHS.catalog}/${slug}` : route === 'notFound' ? '404' : PATHS[route]);

export const hrefFor = (route: Route, slug?: string | null): string => `${HASH_MODE ? '#/' : BASE}${pathOf(route, slug)}`;

export function parsePath(path: string): Place {
  const parts = path
    .split(/[?#]/)[0]
    .replace(/(^|\/)index\.html$|\.html$/, '')
    .split('/')
    .filter(Boolean);
  if (parts[0] === PATHS.catalog && parts.length === 2 && SLUG.test(parts[1])) return { route: 'product', slug: parts[1] };
  const route = ROUTES.get(parts[0] ?? '');
  // `admin/produits` belongs to admin
  return { route: route && (parts.length < 2 || route === 'admin') ? route : 'notFound', slug: null };
}

type Address = Pick<Location, 'pathname' | 'hash'>;

/** null = an anchor inside the current page. */
export function placeOf({ pathname, hash }: Address, hashMode = HASH_MODE, base = BASE): Place | null {
  if (hash.startsWith('#/')) return parsePath(hash.slice(2));
  if (hashMode) return hash ? null : { route: 'home', slug: null };
  return parsePath(pathname.startsWith(base) ? pathname.slice(base.length) : pathname);
}

/** Links shared before the site had real addresses (`#/catalogue`) → their new address, or null. */
export function modernAddress({ hash }: Pick<Address, 'hash'>, hashMode = HASH_MODE): string | null {
  if (hashMode || !hash.startsWith('#/')) return null;
  const { route, slug } = parsePath(hash.slice(2));
  const tab = route === 'admin' ? hash.split('/')[2] : undefined;
  return hrefFor(route === 'notFound' ? 'home' : route, slug) + (tab ? `#${tab}` : '');
}

/** Admin tabs are anchors of the admin page. */
export const adminTabHref = (tab: string) => (HASH_MODE ? `#/admin/${tab}` : `#${tab}`);

/** Absolute link to hand to someone else. */
export const shareUrl = (route: Route, slug?: string | null) => new URL(hrefFor(route, slug), window.location.href).href;

/** QA switches (`?debug`, `?quality=`) survive navigation. */
export function qaSearch(search: string): string {
  const kept = [...new URLSearchParams(search)].filter(([k]) => k === 'debug' || k === 'quality');
  return kept.length ? `?${new URLSearchParams(kept)}` : '';
}
