/** Public address of the site: canonical links, link previews and the sitemap. Always ends with "/". */
const DEFAULT_SITE_URL = 'https://w2001-rf.github.io/wood-depot/';

export const siteUrlOf = (configured?: string) => `${(configured || DEFAULT_SITE_URL).replace(/\/+$/, '')}/`;

export const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** Build-time values for the link preview tags of index.html (see vite.config.ts). */
export function fillSiteMeta(html: string, env: { VITE_SITE_URL?: string; VITE_BUSINESS_NAME?: string }): string {
  // WhatsApp only loads preview images from an absolute address
  const url = siteUrlOf(env.VITE_SITE_URL);
  const name = env.VITE_BUSINESS_NAME || 'Wood Depot';
  return html.replaceAll('%SITE_URL%', () => escapeHtml(url)).replaceAll('%BUSINESS_NAME%', () => escapeHtml(name));
}
