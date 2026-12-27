import { Eye, EyeOff, Pencil, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useCategoryName } from '../hooks/useCategoryName';
import { useT } from '../i18n';
import { useCatalogStore } from '../stores/catalogStore';
import { useUiStore } from '../stores/uiStore';
import { isInDepot } from '../utils/depotWorld';
import { formatNumber } from '../utils/format';
import { useAdminT } from './i18n';
import type { ProductRow } from './productDraft';
import { ProductForm } from './ProductForm';
import { adminRepository } from './repository';
import { CARD, INPUT, Pending, PRIMARY, SECONDARY, useLoad, useReport } from './ui';

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function ProductsPanel() {
  const { a, lang } = useAdminT();
  const { t } = useT();
  const categoryName = useCategoryName();
  const report = useReport();
  const toast = useUiStore((s) => s.toast);
  const { data, setData, failure, reload } = useLoad(adminRepository.products);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<ProductRow | 'new' | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const shown = useMemo(() => (data ?? []).filter((p) => plain(`${p.name_fr} ${p.name_ar ?? ''} ${p.reference ?? ''} ${p.id}`).includes(plain(query.trim()))), [data, query]);

  if (!data || failure) return <Pending failure={failure} retry={() => void reload()} />;

  const replace = (p: ProductRow) => {
    setData((list) => {
      const others = (list ?? []).filter((x) => x.id !== p.id);
      return [...others, p].sort((x, y) => x.sort_order - y.sort_order || x.id.localeCompare(y.id));
    });
    void useCatalogStore.getState().load(); // the site open behind shows the change
  };

  if (editing)
    return (
      <ProductForm
        product={editing === 'new' ? null : editing}
        existing={data}
        onClose={() => setEditing(null)}
        onSaved={(p) => {
          replace(p);
          setEditing(null);
        }}
      />
    );

  const toggleActive = async (p: ProductRow) => {
    setBusy(p.id);
    try {
      replace(await adminRepository.updateProduct(p.id, { active: !p.active }));
      toast(a('saved'));
    } catch (e) {
      report(e);
    }
    setBusy(null);
  };

  return (
    <section>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={a('products.search')} aria-label={a('products.search')} className={INPUT} />
        <button type="button" onClick={() => setEditing('new')} className={`${PRIMARY} shrink-0`}>
          <Plus size={16} /> {a('products.new')}
        </button>
      </div>
      <p className="mt-3 text-sm text-[#6b4428]">{a('products.count', { n: shown.length })}</p>
      <ul className="mt-2 space-y-2">
        {shown.map((p) => (
          <li key={p.id} className={`${CARD} flex flex-wrap items-center gap-3 p-3 ${p.active ? '' : 'opacity-70'}`}>
            {p.images[0] ? <img src={p.images[0]} alt="" loading="lazy" className="h-14 w-20 object-cover" /> : <span className="h-14 w-20 bg-[#ecdfc8]" aria-hidden />}
            <div className="min-w-0 flex-1 basis-40">
              <p className="font-semibold">
                {(lang === 'ar' && p.name_ar) || p.name_fr}
                {p.reference && <span className="ms-2 text-xs font-normal text-[#6b4428]"><bdi>{p.reference}</bdi></span>}
              </p>
              <p className="text-xs text-[#6b4428]">
                {[
                  categoryName(p.category),
                  p.price !== null && p.price_type !== 'on_quote' ? `${formatNumber(p.price, lang)} MAD` : t('price.onQuote'),
                  t(`avail.${p.availability}`),
                  p.stock !== null && a('products.stock', { n: p.stock }),
                  !isInDepot(p.id) && a('products.noPile'),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {!p.active && <p className="text-xs font-bold text-[#a3392b]">{a('products.inactive')}</p>}
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setEditing(p)} className={SECONDARY}>
                <Pencil size={16} /> {a('products.edit')}
              </button>
              <button type="button" onClick={() => void toggleActive(p)} disabled={busy === p.id} className={SECONDARY} aria-label={`${a(p.active ? 'products.withdraw' : 'products.publish')} : ${p.name_fr}`}>
                {p.active ? <EyeOff size={16} /> : <Eye size={16} />} {a(p.active ? 'products.withdraw' : 'products.publish')}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {!shown.length && <p className="py-8 text-[#6b4428]">{a('products.none')}</p>}
    </section>
  );
}
