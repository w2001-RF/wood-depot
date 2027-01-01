import { SlidersHorizontal } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CatalogNotice } from '../components/catalog/CatalogNotice';
import { ProductCard } from '../components/catalog/ProductCard';
import { SearchBox } from '../components/navigation/SearchBox';
import { useCategoryName } from '../hooks/useCategoryName';
import { useT } from '../i18n';
import { choicesOf, filterProducts, hasPublishedPrice, sortProducts, type SortKey } from '../services/catalogView';
import { selectHasDemoProducts, useCatalogStore } from '../stores/catalogStore';
import { useCatalogViewStore } from '../stores/catalogViewStore';
import { formatCm } from '../utils/format';

function Chips<T extends string | number>({ label, values, selected, onToggle, render }: { label: string; values: T[]; selected: T[]; onToggle: (v: T) => void; render: (v: T) => string }) {
  // a single choice filters nothing
  if (values.length < 2) return null;
  return (
    <fieldset>
      <legend className="mb-2 text-[11px] font-bold uppercase tracking-[0.18em] text-[#6b4428]">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {values.map((v) => (
          <button key={v} type="button" aria-pressed={selected.includes(v)} onClick={() => onToggle(v)} className={`h-9 border px-3 text-xs font-semibold ${selected.includes(v) ? 'border-[#1c130d] bg-[#1c130d] text-[#f6f1e7]' : 'border-[#3a2618]/20 bg-white hover:bg-[#ecdfc8]'}`}>
            {render(v)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Fast, non-3D access to the exact same products as the depot. */
export function CatalogPage() {
  const { t, lang } = useT();
  const products = useCatalogStore((s) => s.products);
  const categories = useCatalogStore((s) => s.categories);
  const status = useCatalogStore((s) => s.status);
  const hasDemoProducts = useCatalogStore(selectHasDemoProducts);
  const categoryName = useCategoryName();
  const { filters, sort, toggle, setSort, reset } = useCatalogViewStore();
  const [showFilters, setShowFilters] = useState(false);

  const choices = useMemo(() => choicesOf(products), [products]);
  const shown = useMemo(() => sortProducts(filterProducts(products, filters), sort, lang), [products, filters, sort, lang]);
  const active = Object.values(filters).reduce((n, list) => n + list.length, 0);
  // sorting by price means nothing while prices are not published
  const sorts: SortKey[] = products.filter(hasPublishedPrice).length > 1 ? ['featured', 'name', 'availability', 'price'] : ['featured', 'name', 'availability'];

  return (
    <div className="mx-auto max-w-7xl px-4 pb-20 pt-28 sm:px-6">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <h1 className="font-display text-5xl sm:text-6xl font-black uppercase leading-none tracking-wide">{t('catalog.title')}</h1>
          <p className="mt-2 text-[#6b4428]">{t('catalog.subtitle')}</p>
        </div>
        <div className="w-full md:w-80">
          <SearchBox />
        </div>
      </div>
      {hasDemoProducts && <p className="mt-4 border-s-2 border-[#c99a2e] ps-3 text-xs text-[#6b4428]">{t('demo.data')}</p>}

      <div className="mt-8 grid gap-8 lg:grid-cols-[260px_1fr]">
        <aside>
          <button type="button" onClick={() => setShowFilters((v) => !v)} className="flex h-11 w-full items-center justify-between border border-[#3a2618]/20 px-4 text-sm font-bold uppercase tracking-wider lg:hidden" aria-expanded={showFilters}>
            <span className="flex items-center gap-2">
              <SlidersHorizontal size={16} /> {t('catalog.filters')}
              {active > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[#c99a2e] px-1 text-[11px] text-[#1c130d]">{active}</span>}
            </span>
          </button>
          <div className={`${showFilters ? 'mt-4 block' : 'hidden'} space-y-6 lg:sticky lg:top-24 lg:mt-0 lg:block`}>
            <Chips label={t('catalog.category')} values={categories.map((c) => c.id)} selected={filters.cats} onToggle={(v) => toggle('cats', v)} render={categoryName} />
            <Chips label={t('catalog.usage')} values={choices.uses} selected={filters.uses} onToggle={(v) => toggle('uses', v)} render={(v) => t(`usage.${v}`)} />
            <Chips label={t('catalog.tone')} values={choices.tones} selected={filters.tones} onToggle={(v) => toggle('tones', v)} render={(v) => t(`tone.${v as 'pine'}`)} />
            <Chips label={t('product.thickness')} values={choices.thick} selected={filters.thick} onToggle={(v) => toggle('thick', v)} render={(v) => formatCm(v, lang)} />
            <Chips label={t('product.diameter')} values={choices.diam} selected={filters.diam} onToggle={(v) => toggle('diam', v)} render={(v) => `Ø ${formatCm(v, lang)}`} />
            <Chips label={t('catalog.length')} values={['short', 'mid', 'long', 'none']} selected={filters.lens} onToggle={(v) => toggle('lens', v)} render={(v) => t(`catalog.len.${v}`)} />
            <Chips label={t('catalog.availability')} values={choices.avail} selected={filters.avail} onToggle={(v) => toggle('avail', v)} render={(v) => t(`avail.${v}`)} />
            {active > 0 && (
              <button type="button" onClick={reset} className="text-xs font-bold uppercase tracking-wider underline underline-offset-4">
                {t('catalog.reset')}
              </button>
            )}
          </div>
        </aside>
        <section>
          {status === 'ready' ? (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-[#6b4428]">
                <p aria-live="polite">{t(shown.length > 1 ? 'catalog.count' : 'catalog.countOne', { n: shown.length })}</p>
                <label className="flex items-center gap-2">
                  {t('catalog.sort')}
                  <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="h-10 border border-[#3a2618]/20 bg-white px-2 font-semibold text-[#1c130d]">
                    {sorts.map((k) => (
                      <option key={k} value={k}>
                        {t(`catalog.sort.${k}`)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {shown.length === 0 && (
                <div className="border border-[#3a2618]/12 bg-[#fbf8f2] p-6">
                  <p className="font-semibold">{t('catalog.noMatch')}</p>
                  <button type="button" onClick={reset} className="mt-3 text-sm font-bold underline underline-offset-4">
                    {t('catalog.reset')}
                  </button>
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {shown.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
            </>
          ) : (
            <CatalogNotice />
          )}
        </section>
      </div>
    </div>
  );
}
