import { useEffect } from 'react';
import { siteUrlOf } from '../config/siteMeta';
import { jsonLdText, pageMeta } from '../services/seo';
import { useCatalogStore } from '../stores/catalogStore';
import { useUiStore } from '../stores/uiStore';

function headTag<K extends 'meta' | 'link' | 'script'>(tag: K, selector: string, init: Record<string, string>): HTMLElementTagNameMap[K] {
  let el = document.head.querySelector<HTMLElementTagNameMap[K]>(`${tag}${selector}`);
  if (!el) {
    el = document.createElement(tag);
    for (const [k, v] of Object.entries(init)) el.setAttribute(k, v);
    document.head.appendChild(el);
  }
  return el;
}

/** Keeps the head of the page in step with what is on screen (see services/seo.ts). */
export function useSeo() {
  const route = useUiStore((s) => s.route);
  const slug = useUiStore((s) => s.slug);
  const lang = useUiStore((s) => s.lang);
  const products = useCatalogStore((s) => s.products);
  const categories = useCatalogStore((s) => s.categories);
  const settings = useCatalogStore((s) => s.settings);

  useEffect(() => {
    const meta = pageMeta({ route, slug, lang, products, categories, settings, siteUrl: siteUrlOf(import.meta.env.VITE_SITE_URL) });
    document.title = meta.title;
    headTag('meta', '[name="description"]', { name: 'description' }).setAttribute('content', meta.description);
    headTag('meta', '[name="robots"]', { name: 'robots' }).setAttribute('content', meta.index ? 'index' : 'noindex');
    headTag('link', '[rel="canonical"]', { rel: 'canonical' }).setAttribute('href', meta.canonical);
    headTag('script', '#wd-ld', { id: 'wd-ld', type: 'application/ld+json' }).textContent = meta.jsonLd ? jsonLdText(meta.jsonLd) : '{}';
  }, [route, slug, lang, products, categories, settings]);
}
