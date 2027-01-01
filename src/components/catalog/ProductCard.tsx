import { Eye, Plus } from 'lucide-react';
import { useCategoryName } from '../../hooks/useCategoryName';
import { useQuickAdd } from '../../hooks/useQuickAdd';
import { useT } from '../../i18n';
import type { Product } from '../../types';
import { formatDims } from '../../utils/format';
import { Link } from '../navigation/Link';
import { Price } from './Price';
import { ProductIllustration } from './ProductIllustration';
import { AvailabilityBadge } from './ProductParts';

export function ProductCard({ product }: { product: Product }) {
  const { t, l, lang } = useT();
  const categoryName = useCategoryName();
  const quickAdd = useQuickAdd();
  return (
    <article className="group flex flex-col border border-[#3a2618]/12 bg-[#fbf8f2] transition hover:border-[#3a2618]/35">
      <Link to="product" slug={product.slug} tabIndex={-1} aria-hidden className="relative block aspect-[3/2] overflow-hidden">
        <div className="h-full w-full transition duration-500 group-hover:scale-[1.03]">
          <ProductIllustration product={product} />
        </div>
        <span className="absolute start-2 top-2 bg-[#1c130d]/80 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#ecdfc8]">{categoryName(product.category)}</span>
        {product.isDemo && <span className="absolute end-2 top-2 border border-[#6b4428]/30 bg-[#f6f1e7]/90 px-1.5 text-[9px] font-bold uppercase tracking-[0.18em] text-[#6b4428]">{t('demo.badge')}</span>}
      </Link>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="font-display text-xl font-extrabold uppercase leading-tight">
          <Link to="product" slug={product.slug} className="hover:underline">
            {l(product.name)}
          </Link>
        </h3>
        <p className="mt-0.5 text-sm text-[#6b4428]">{formatDims(product, lang)}</p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <AvailabilityBadge value={product.availability} />
          <Price product={product} className="text-sm font-semibold" />
        </div>
        <div className="mt-auto grid grid-cols-2 gap-2 pt-4">
          <Link to="product" slug={product.slug} aria-label={`${t('cta.view')} ${l(product.name)}`} className="flex h-10 items-center justify-center gap-1.5 border border-[#3a2618]/25 text-xs font-bold uppercase tracking-wider hover:bg-[#ecdfc8]">
            <Eye size={15} /> {t('cta.view')}
          </Link>
          <button type="button" onClick={() => quickAdd(product)} aria-label={`${t('cta.add')} ${l(product.name)}`} className="flex h-10 items-center justify-center gap-1.5 bg-[#1c130d] text-xs font-bold uppercase tracking-wider text-[#f6f1e7] hover:bg-[#3a2618]">
            <Plus size={15} /> {t('cta.add')}
          </button>
        </div>
      </div>
    </article>
  );
}
