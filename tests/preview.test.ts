import { describe, expect, it } from 'vitest';
import html from '../index.html?raw';
import { fillSiteMeta } from '../src/config/siteMeta';

const tag = (page: string, property: string) => new RegExp(`<meta property="${property}" content="([^"]*)"`).exec(page)?.[1];

describe('link preview', () => {
  it('has a title, description and an absolute image address', () => {
    const page = fillSiteMeta(html, {});
    expect(tag(page, 'og:title')).toBe('Bois de construction à Sidi Yahya El Gharb | Wood Depot');
    expect(tag(page, 'og:description')).toContain('devis sur WhatsApp');
    expect(tag(page, 'og:url')).toBe('https://w2001-rf.github.io/wood-depot/');
    expect(tag(page, 'og:image')).toBe('https://w2001-rf.github.io/wood-depot/og.jpg');
    expect(page).not.toMatch(/%(SITE_URL|BUSINESS_NAME)%.*content=|content="[^"]*%/);
  });
  it('uses the configured address and business name', () => {
    const page = fillSiteMeta(html, { VITE_SITE_URL: 'https://exemple.ma', VITE_BUSINESS_NAME: 'Bois "A" & Fils $&' });
    expect(tag(page, 'og:image')).toBe('https://exemple.ma/og.jpg');
    expect(tag(page, 'og:site_name')).toBe('Bois &quot;A&quot; &amp; Fils $&amp;');
  });
  it('ships the image', () => {
    expect(Object.keys(import.meta.glob('../public/og.jpg', { query: '?url' }))).toHaveLength(1);
  });
});
