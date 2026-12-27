/** Build-time values for the link preview tags of index.html (see vite.config.ts). */
const DEFAULT_SITE_URL = 'https://w2001-rf.github.io/wood-depot/';

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function fillSiteMeta(html: string, env: { VITE_SITE_URL?: string; VITE_BUSINESS_NAME?: string }): string {
  // WhatsApp only loads preview images from an absolute address
  const url = `${(env.VITE_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, '')}/`;
  const name = env.VITE_BUSINESS_NAME || 'Wood Depot';
  return html.replaceAll('%SITE_URL%', () => escapeHtml(url)).replaceAll('%BUSINESS_NAME%', () => escapeHtml(name));
}
