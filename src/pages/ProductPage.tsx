import { ChevronRight, Navigation } from 'lucide-react';
import { useMemo } from 'react';
import { CatalogNotice } from '../components/catalog/CatalogNotice';
import { ProductCard } from '../components/catalog/ProductCard';
import { ProductActions, ProductFacts, ProductMedia, ShareButton } from '../components/catalog/ProductParts';
import { Link } from '../components/navigation/Link';
import { useCategoryName } from '../hooks/useCategoryName';
import { useT } from '../i18n';
import { similarProducts } from '../services/catalogView';
import { useCatalogStore } from '../stores/catalogStore';
import { useUiStore } from '../stores/uiStore';
import { isInDepot } from '../utils/depotWorld';
import { formatDims } from '../utils/format';
import { NotFoundPage } from './OtherPages';

/** One product, one address. Complete without the 3D view. */
export function ProductPage() {
  const { t, l, lang } = useT();
  const categoryName = useCategoryName();
  const slug = useUiStore((s) => s.slug);
  const products = useCatalogStore((s) => s.products);
  const refresh = useCatalogStore((s) => s.refresh);
  const status = useCatalogStore((s) => s.status);
  const product = products.find((p) => p.slug === slug);
  const similar = useMemo(() => (product ? similarProducts(products, product) : []), [products, product]);

  if (!product) {
    // a page generated before this product existed only knows it once the live catalogue is read
    if (refresh === 'done' && status === 'ready') return <NotFoundPage />;
    return (
      <div className="mx-auto max-w-7xl px-4 pb-20 pt-28 sm:px-6">
        <CatalogNotice as={refresh === 'pending' ? 'loading' : refresh === 'failed' ? 'error' : 'empty'} />
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-7xl px-4 pb-20 pt-24 sm:px-6">
      <nav aria-label={t('product.breadcrumb')} className="flex flex-wrap items-center gap-1 text-sm text-[#6b4428]">
        <Link to="catalog" className="py-2 underline underline-offset-4 hover:text-[#1c130d]">
          {t('catalog.title')}
        </Link>
        <ChevronRight size={14} className="rtl:rotate-180" aria-hidden />
        <span>{categoryName(product.category)}</span>
      </nav>
      <div className="mt-3 grid gap-6 lg:grid-cols-[1.15fr_1fr] lg:gap-10">
        <ProductMedia key={product.id} product={product} start="photo" className="aspect-[4/3] self-start border border-[#3a2618]/12" />
        <div>
          <h1 className="font-display text-4xl font-black uppercase leading-[0.95] tracking-wide sm:text-5xl">{l(product.name)}</h1>
          <p className="mb-4 mt-1 font-display text-xl font-bold text-[#6b4428]">{formatDims(product, lang)}</p>
          <ProductFacts product={product} />
          <div className="mt-5 border border-[#3a2618]/10 bg-[#efe6d4] p-4">
            <ProductActions key={product.id} product={product} />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {isInDepot(product.id) && (
              <Link to="depot" guideProductId={product.id} className="flex h-11 items-center gap-2 border border-[#3a2618]/25 px-4 text-xs font-bold uppercase tracking-wider hover:bg-[#ecdfc8]">
                <Navigation size={15} /> {t('cta.seeInDepot')}
              </Link>
            )}
            <ShareButton product={product} />
          </div>
          {product.isDemo && <p className="mt-4 border-s-2 border-[#c99a2e] ps-3 text-xs text-[#6b4428]">{t('demo.data')}</p>}
        </div>
      </div>
      {similar.length > 0 && (
        <section className="mt-16">
          <h2 className="font-display text-4xl font-black uppercase tracking-wide">{t('product.similar')}</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {similar.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
