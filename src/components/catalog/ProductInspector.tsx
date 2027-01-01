import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { ZONES } from '../../config/depotLayout';
import { useCategoryName } from '../../hooks/useCategoryName';
import { useT } from '../../i18n';
import { useCatalogStore } from '../../stores/catalogStore';
import { useDepotStore } from '../../stores/depotStore';
import { useUiStore } from '../../stores/uiStore';
import { formatDims } from '../../utils/format';
import { ProductActions, ProductFacts, ProductMedia, ShareButton } from './ProductParts';

/** Product sheet of the 3D depot: freezes movement while open and flashes the pile on add. */
export function ProductInspector() {
  const { t, l, lang } = useT();
  const categoryName = useCategoryName();
  const inspection = useUiStore((s) => s.inspection);
  const inspect = useUiStore((s) => s.inspect);
  const product = useCatalogStore((s) => (inspection ? s.byId[inspection.productId] : undefined));
  const categories = useCatalogStore((s) => s.categories);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (product) closeRef.current?.focus();
  }, [product]);

  const close = () => {
    inspect(null);
    useDepotStore.getState().setInspecting(null);
  };

  useEffect(() => {
    if (!inspection) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inspection]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!inspection || !product) return null;
  const zone = ZONES.find((z) => z.id === categories.find((c) => c.id === product.category)?.zoneId);

  const onAdded = (qty: number) => {
    close();
    if (inspection.placementId) useDepotStore.getState().flashAdded(inspection.placementId, qty);
  };

  return (
    <div key={product.id} className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="insp-title">
      <button type="button" className="wd-fade-in absolute inset-0 bg-[#120c08]/55 backdrop-blur-[2px]" onClick={close} aria-label={t('cta.close')} />
      <div className="wd-sheet-in relative flex max-h-[100dvh] w-full max-w-5xl flex-col overflow-hidden bg-[#f6f1e7] shadow-2xl sm:max-h-[88vh] sm:flex-row">
        <ProductMedia product={product} start="3d" className="h-[38vh] shrink-0 sm:h-auto sm:w-[56%]" />
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-start justify-between gap-3 border-b border-[#3a2618]/10 px-5 pb-3 pt-4 sm:px-7 sm:pt-6">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#6b4428]">
                {zone ? `${zone.code} · ` : ''}
                {categoryName(product.category)}
              </p>
              <h2 id="insp-title" className="mt-1 font-display text-3xl font-black uppercase leading-[0.95] tracking-wide text-[#1c130d] sm:text-4xl">
                {l(product.name)}
              </h2>
              <p className="mt-1 font-display text-lg font-bold text-[#6b4428]">{formatDims(product, lang)}</p>
            </div>
            <button ref={closeRef} type="button" onClick={close} className="grid h-10 w-10 shrink-0 place-items-center border border-[#3a2618]/15 hover:bg-[#ecdfc8]" aria-label={t('cta.close')}>
              <X size={18} />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-7">
            <ProductFacts product={product} />
            <div className="mt-4">
              <ShareButton product={product} />
            </div>
          </div>
          <div className="border-t border-[#3a2618]/10 bg-[#efe6d4] px-5 py-4 sm:px-7" style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
            <ProductActions product={product} onAdded={onAdded} onQuote={close} />
          </div>
        </div>
      </div>
    </div>
  );
}
