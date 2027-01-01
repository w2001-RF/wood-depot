import { translate } from '../i18n';
import type { Availability, BusinessSettings, Category, Lang, Product } from '../types';
import { formatPrice, quoteDims } from '../utils/format';
import { pathOf, type Place } from './routes';

export interface PageMeta {
  title: string;
  description: string;
  canonical: string;
  /** false = kept out of search engines */
  index: boolean;
  image: string | null;
  jsonLd: Record<string, unknown> | null;
}

interface Context extends Place {
  lang: Lang;
  products: Product[];
  categories: Category[];
  settings: BusinessSettings;
  /** ends with "/" */
  siteUrl: string;
}

const MAX_DESCRIPTION = 160;
const shorten = (s: string) => (s.length <= MAX_DESCRIPTION ? s : `${s.slice(0, s.lastIndexOf(' ', MAX_DESCRIPTION - 1)).replace(/[\s,.;:]+$/, '')}…`);

/** "seasonal" says when it is sold, not whether it is there today: nothing is announced for it. */
const SCHEMA_AVAILABILITY: Partial<Record<Availability, string>> = {
  in_stock: 'https://schema.org/InStock',
  limited: 'https://schema.org/LimitedAvailability',
  on_order: 'https://schema.org/BackOrder',
};

function business(s: BusinessSettings, siteUrl: string) {
  return {
    '@type': 'LocalBusiness',
    '@id': `${siteUrl}#depot`,
    name: s.businessName,
    url: siteUrl,
    image: `${siteUrl}og.jpg`,
    address: { '@type': 'PostalAddress', ...(/^Sidi Yahya/i.test(s.address.fr) ? {} : { streetAddress: s.address.fr }), addressLocality: 'Sidi Yahya El Gharb', addressRegion: 'Rabat-Salé-Kénitra', addressCountry: 'MA' },
    ...(s.phone ? { telephone: s.phone } : {}),
    ...(s.latitude != null && s.longitude != null ? { geo: { '@type': 'GeoCoordinates', latitude: s.latitude, longitude: s.longitude } } : {}),
  };
}

function productData(p: Product, url: string, siteUrl: string) {
  const availability = SCHEMA_AVAILABILITY[p.availability];
  return {
    '@type': 'Product',
    '@id': `${url}#product`,
    name: p.name.fr,
    url,
    sku: p.reference ?? p.id,
    ...(p.description.fr ? { description: p.description.fr } : {}),
    ...(p.images.length ? { image: p.images } : {}),
    // an offer needs a real price: "Sur devis" and indicative prices are not announced as one
    ...(p.priceType === 'fixed' && p.price
      ? { offers: { '@type': 'Offer', url, price: p.price, priceCurrency: 'MAD', ...(availability ? { availability } : {}), seller: { '@id': `${siteUrl}#depot` } } }
      : {}),
  };
}

/** Everything search engines and link previews read about a page. */
export function pageMeta({ route, slug, lang, products, categories, settings, siteUrl }: Context): PageMeta {
  const name = settings.businessName;
  const t = (k: Parameters<typeof translate>[1]) => translate(lang, k);
  const demo = products.some((p) => p.isDemo);
  const page = (title: string, description: string, over: Partial<PageMeta> = {}): PageMeta => ({
    title: `${title} | ${name}`, description, canonical: siteUrl + pathOf(route, slug), index: true, image: null, jsonLd: null, ...over,
  });
  switch (route) {
    case 'home':
      return page(t('seo.home.t'), t('seo.home.d'), { jsonLd: business(settings, siteUrl) });
    case 'depot':
      return page(t('nav.depot'), t('seo.depot.d'));
    case 'catalog':
      return page(t('seo.catalog.t'), t('seo.catalog.d'), { index: !demo });
    case 'solutions':
      return page(t('solutions.title'), t('seo.solutions.d'));
    case 'configurator':
      return page(t('config.title'), t('config.subtitle'));
    case 'about':
      return page(t('about.title'), t('about.lead'));
    case 'contact':
      return page(t('contact.title'), t('seo.contact.d'), { jsonLd: business(settings, siteUrl) });
    case 'privacy':
      return page(t('privacy.title'), translate(lang, 'privacy.lead', { name }));
    case 'admin':
      return page('Administration', '', { index: false });
    case 'product': {
      const p = products.find((x) => x.slug === slug);
      if (!p) break;
      const url = siteUrl + pathOf(route, slug);
      const dims = quoteDims(p, lang);
      const label = dims ? `${p.name[lang]} ${dims}` : p.name[lang];
      const category = categories.find((c) => c.id === p.category)?.name[lang];
      const crumbs = [[t('catalog.title'), siteUrl + pathOf('catalog')], [p.name[lang], url]];
      return page(label, shorten([`${label}.`, p.description[lang], `${formatPrice(p, lang)}.`, category && `${category}, Sidi Yahya El Gharb.`].filter(Boolean).join(' ')), {
        // demo products are never announced as real ones
        index: !p.isDemo,
        image: p.images[0] ?? null,
        jsonLd: p.isDemo
          ? null
          : { '@graph': [productData(p, url, siteUrl), business(settings, siteUrl), { '@type': 'BreadcrumbList', itemListElement: crumbs.map(([n, item], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item })) }] },
      });
    }
  }
  return page(t('notFound.title'), t('notFound.text'), { index: false });
}

export const jsonLdText = (data: Record<string, unknown>) => JSON.stringify({ '@context': 'https://schema.org', ...data }).replace(/</g, '\\u003c');
