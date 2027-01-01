import { renderToString } from 'react-dom/server';
import App from './App';
import { escapeHtml } from './config/siteMeta';
import { mockSettings } from './data/settings';
import { getCatalogRepository } from './services/catalogRepository';
import { pathOf } from './services/routes';
import { jsonLdText, pageMeta, type PageMeta } from './services/seo';
import { indexProducts, useCatalogStore, type CatalogSnapshot } from './stores/catalogStore';
import { useUiStore } from './stores/uiStore';
import type { Route } from './types';

/**
 * Turns the built index.html into one readable page per address (run by
 * scripts/prerender.mjs after `vite build`). The browser then replaces the
 * content with the live application.
 */

const PAGES: Route[] = ['home', 'catalog', 'solutions', 'configurator', 'about', 'contact', 'privacy'];
/** Their content only exists once JavaScript runs. */
const SHELLS: Route[] = ['depot', 'admin', 'notFound'];

/** React renders from the initial state on a server, so that is what each page sets. */
const prepare = <T extends object>(store: { getInitialState: () => T }, state: Partial<T>) => Object.assign(store.getInitialState(), state);

function headOf(meta: PageMeta, siteUrl: string, name: string): string {
  const e = escapeHtml;
  const image = meta.image ?? `${siteUrl}og.jpg`;
  return [
    `<title>${e(meta.title)}</title>`,
    `<meta name="description" content="${e(meta.description)}" />`,
    `<meta name="robots" content="${meta.index ? 'index' : 'noindex'}" />`,
    `<link rel="canonical" href="${e(meta.canonical)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:locale" content="fr_FR" />`,
    `<meta property="og:site_name" content="${e(name)}" />`,
    `<meta property="og:title" content="${e(meta.title)}" />`,
    `<meta property="og:description" content="${e(meta.description)}" />`,
    `<meta property="og:url" content="${e(meta.canonical)}" />`,
    `<meta property="og:image" content="${e(image)}" />`,
    ...(meta.image ? [] : [`<meta property="og:image:width" content="1200" />`, `<meta property="og:image:height" content="630" />`]),
    `<meta name="twitter:card" content="summary_large_image" />`,
    ...(meta.jsonLd ? [`<script type="application/ld+json" id="wd-ld">${jsonLdText(meta.jsonLd)}</script>`] : []),
  ].join('\n    ');
}

/** File name → content, for the whole site. Fails when the catalogue cannot be read: the pages online stay as they are. */
export async function renderSite(template: string, siteUrl: string): Promise<Record<string, string>> {
  const repo = getCatalogRepository();
  const [products, categories, settings] = await Promise.all([repo.getProducts(), repo.getCategories(), repo.getSettings()]);
  const data: CatalogSnapshot = { products, categories, settings: settings ?? mockSettings };
  prepare(useCatalogStore, { ...data, byId: indexProducts(products), status: products.length ? 'ready' : 'empty', refresh: 'done' });
  const snapshot = repo.kind === 'supabase' ? `<script type="application/json" id="wd-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>\n    ` : '';

  const files: Record<string, string> = {};
  const indexed: string[] = [];
  const page = (route: Route, slug: string | null, file: string) => {
    prepare(useUiStore, { route, slug, lang: 'fr' });
    const meta = pageMeta({ route, slug, lang: 'fr', siteUrl, ...data });
    const shell = SHELLS.includes(route);
    if (meta.index) indexed.push(meta.canonical);
    files[file] = template
      .replace(/<!--head:.*?<!--\/head-->/s, () => headOf(meta, siteUrl, data.settings.businessName))
      .replace('<div id="root"></div>', () => `<div id="root">${shell ? '' : renderToString(<App />)}</div>\n    ${snapshot}`)
      .replace('<html ', shell ? '<html ' : '<html data-prerendered ');
  };
  for (const route of PAGES) page(route, null, route === 'home' ? 'index.html' : `${pathOf(route)}.html`);
  for (const route of SHELLS) page(route, null, `${pathOf(route)}.html`);
  for (const p of products) page('product', p.slug, `${pathOf('product', p.slug)}.html`);
  // some hosts look inside the folder of the products before looking for catalogue.html
  files[`${pathOf('catalog')}/index.html`] = files[`${pathOf('catalog')}.html`];

  files['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${indexed.map((u) => `  <url><loc>${escapeHtml(u)}</loc></url>`).join('\n')}\n</urlset>\n`;
  files['robots.txt'] = `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}sitemap.xml\n`;
  return files;
}
