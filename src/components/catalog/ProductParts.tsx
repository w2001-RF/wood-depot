import { Box, Check, Image as ImageIcon, Maximize, Minus, Plus, RotateCw, ScanLine, Share2 } from 'lucide-react';
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n';
import { shareUrl } from '../../services/routes';
import { track } from '../../services/track';
import { MAX_QTY, selectQtyOf, useCartStore } from '../../stores/cartStore';
import { useUiStore } from '../../stores/uiStore';
import type { Product } from '../../types';
import { formatCm, formatLen } from '../../utils/format';
import { isTouchDevice, isWebGLAvailable } from '../../utils/webgl';
import type { ViewerMode } from '../3d/viewer/ProductViewer3D';
import { WhatsAppIcon } from '../ui/WhatsAppIcon';
import { Price } from './Price';
import { ProductIllustration } from './ProductIllustration';

/** Pieces shared by the product page and the product sheet of the 3D depot. */

const ProductViewer3D = lazy(() => import('../3d/viewer/ProductViewer3D'));

export function AvailabilityBadge({ value }: { value: string }) {
  const { t } = useT();
  const color = value === 'in_stock' ? '#2f7a4f' : value === 'limited' ? '#b7791f' : value === 'seasonal' ? '#6b4428' : '#6b6b6b';
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color }}>
      <span className="h-2 w-2 rounded-full" style={{ background: color }} />
      {t(`avail.${value}` as 'avail.in_stock')}
    </span>
  );
}

export function QtyStepper({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  const { t } = useT();
  return (
    <div className="flex h-12 items-stretch border border-[#3a2618]/25 bg-white" role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(Math.max(1, value - 1))} className="grid w-12 place-items-center hover:bg-[#ecdfc8]" aria-label={t('product.decrease')}>
        <Minus size={16} />
      </button>
      <input
        inputMode="numeric"
        value={value}
        onChange={(e) => {
          const n = Number.parseInt(e.target.value.replace(/\D/g, ''), 10);
          onChange(Number.isFinite(n) ? Math.min(MAX_QTY, Math.max(1, n)) : 1);
        }}
        className="w-16 border-x border-[#3a2618]/15 text-center font-display text-xl font-bold outline-none"
        aria-label={label}
      />
      <button type="button" onClick={() => onChange(Math.min(MAX_QTY, value + 1))} className="grid w-12 place-items-center hover:bg-[#ecdfc8]" aria-label={t('product.increase')}>
        <Plus size={16} />
      </button>
    </div>
  );
}

/** Photos and 3D view. `start="3d"` opens on the 3D view; otherwise 3D is only downloaded when asked for. */
export function ProductMedia({ product, start, className = '' }: { product: Product; start: '3d' | 'photo'; className?: string }) {
  const { t, l, lang } = useT();
  const [webgl] = useState(isWebGLAvailable);
  const [view, setView] = useState<number | '3d'>(start === '3d' && webgl ? '3d' : 0);
  const [mode, setMode] = useState<ViewerMode>('overview');
  const [spin, setSpin] = useState(true);
  const photos = product.images;
  const thumb = (on: boolean) => `h-14 w-[72px] shrink-0 overflow-hidden border-2 ${on ? 'border-[#c99a2e]' : 'border-transparent opacity-75 hover:opacity-100'}`;
  return (
    <div className={`flex flex-col ${className}`}>
      <div className={`relative min-h-0 flex-1 ${view === '3d' ? 'wd-viewer-bg' : 'bg-[#e6d9c0]'}`}>
        {view === '3d' ? (
          <Suspense fallback={<div className="grid h-full place-items-center text-xs text-[#d9c3a0]">…</div>}>
            <ProductViewer3D product={product} lang={lang} mode={mode} spin={spin} />
          </Suspense>
        ) : (
          <ProductIllustration key={view} product={photos.length ? { ...product, image: photos[view] } : product} alt={photos.length ? l(product.name) : ''} eager />
        )}
        {view === '3d' && (
          <div className="absolute inset-x-3 bottom-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1">
              <button type="button" onClick={() => setMode('overview')} aria-pressed={mode === 'overview'} className={`wd-chip ${mode === 'overview' ? 'wd-chip-on' : ''}`}>
                <Maximize size={13} /> {t('viewer.overview')}
              </button>
              {(product.shape === 'board' || product.shape === 'round') && (
                <button type="button" onClick={() => setMode('section')} aria-pressed={mode === 'section'} className={`wd-chip ${mode === 'section' ? 'wd-chip-on' : ''}`}>
                  <ScanLine size={13} /> {t('viewer.section')}
                </button>
              )}
              <button type="button" onClick={() => setSpin((v) => !v)} aria-pressed={spin} className={`wd-chip ${spin ? 'wd-chip-on' : ''}`}>
                <RotateCw size={13} /> {t('viewer.spin')}
              </button>
            </div>
            <p className="hidden text-[11px] text-[#ecdfc8]/70 lg:block">{t('viewer.drag')}</p>
          </div>
        )}
        {start === 'photo' && webgl && (
          <button type="button" onClick={() => setView(view === '3d' ? 0 : '3d')} className="wd-chip absolute end-3 top-3">
            {view === '3d' ? <ImageIcon size={13} /> : <Box size={13} />} {t(view === '3d' ? 'viewer.photo' : 'viewer.open3d')}
          </button>
        )}
        {start === '3d' && !webgl && <p className="absolute inset-x-0 bottom-2 px-4 text-center text-xs text-[#6b4428]">{t('viewer.unavailable')}</p>}
        {product.isDemo && <span className="absolute start-3 top-3 bg-[#1c130d]/70 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-[#ecdfc8]">{t('demo.badge')}</span>}
      </div>
      {(photos.length > 1 || (photos.length > 0 && start === '3d')) && (
        <div className="flex shrink-0 gap-1.5 overflow-x-auto bg-[#1c130d] p-1.5" role="group" aria-label={t('product.photos')}>
          {start === '3d' && webgl && (
            <button type="button" onClick={() => setView('3d')} aria-pressed={view === '3d'} className={`${thumb(view === '3d')} grid place-items-center text-[#ecdfc8]`} aria-label={t('viewer.open3d')}>
              <Box size={20} />
            </button>
          )}
          {photos.map((src, i) => (
            <button key={src} type="button" onClick={() => setView(i)} aria-pressed={view === i} className={thumb(view === i)} aria-label={t('product.photoN', { n: i + 1, total: photos.length })}>
              <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Description, dimensions, price and uses. */
export function ProductFacts({ product }: { product: Product }) {
  const { t, l, lang } = useT();
  const d = product.dimensions;
  const rows: [string, string][] = [];
  if (product.reference) rows.push([t('product.reference'), product.reference]);
  if (d.lengthM) rows.push([t('product.length'), formatLen(d.lengthM, lang)]);
  if (d.widthCm) rows.push([t('product.width'), formatCm(d.widthCm, lang)]);
  if (d.thicknessCm) rows.push([t('product.thickness'), formatCm(d.thicknessCm, lang)]);
  if (d.diameterCm) rows.push([t('product.diameter'), `Ø ${formatCm(d.diameterCm, lang)}`]);
  if (d.weightKg) rows.push([t('product.weight'), `${d.weightKg} kg`]);
  if (product.unit === 'kg') rows.push([t('product.dimensions'), t('product.soldPerKg')]);

  return (
    <>
      <p className="text-sm leading-relaxed text-[#3a2618]">{l(product.description)}</p>
      <dl className="mt-4 grid grid-cols-2 gap-px border border-[#3a2618]/10 bg-[#3a2618]/10 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="bg-[#f6f1e7] px-3 py-2">
            <dt className="text-[11px] uppercase tracking-wider text-[#6b4428]">{k}</dt>
            <dd className="font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
        <div className="bg-[#f6f1e7] px-3 py-2">
          <dt className="text-[11px] uppercase tracking-wider text-[#6b4428]">{t('product.availability')}</dt>
          <dd>
            <AvailabilityBadge value={product.availability} />
          </dd>
        </div>
        <div className="bg-[#f6f1e7] px-3 py-2">
          <dt className="text-[11px] uppercase tracking-wider text-[#6b4428]">{t('product.price')}</dt>
          <dd className="font-semibold">
            <Price product={product} />
          </dd>
        </div>
      </dl>
      <p className="mt-4 text-[11px] uppercase tracking-wider text-[#6b4428]">{t('product.uses')}</p>
      <ul className="mt-1.5 flex flex-wrap gap-1.5">
        {product.usage.map((u) => (
          <li key={u} className="border border-[#3a2618]/20 px-2 py-0.5 text-xs">
            {t(`usage.${u}` as 'usage.formwork')}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Quantity, cart and quote. */
export function ProductActions({ product, onAdded, onQuote }: { product: Product; onAdded?: (qty: number) => void; onQuote?: () => void }) {
  const { t, l } = useT();
  const toast = useUiStore((s) => s.toast);
  const setQuoteOpen = useUiStore((s) => s.setQuoteOpen);
  const add = useCartStore((s) => s.add);
  const inCart = useCartStore(selectQtyOf(product.id));
  const [qty, setQty] = useState(product.unit === 'kg' ? 25 : product.shape === 'bag' ? 5 : 10);
  const [justAdded, setJustAdded] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => track('product_view', product.id), [product.id]);

  const doAdd = () => {
    add(product.id, qty);
    toast(t('product.added', { qty, name: l(product.name) }));
    setJustAdded(true);
    timer.current = window.setTimeout(() => {
      setJustAdded(false);
      onAdded?.(qty);
    }, 650);
  };
  const quote = () => {
    if (!inCart) add(product.id, qty);
    onQuote?.();
    setQuoteOpen(true);
  };
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-bold uppercase tracking-wider text-[#6b4428]">{t('product.quantity')}</span>
        {inCart > 0 && <span className="text-xs text-[#2f5a45]">{t('product.inCart', { qty: inCart })}</span>}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <QtyStepper value={qty} onChange={setQty} label={t('product.quantity')} />
        <div className="flex gap-1">
          {(product.unit === 'kg' ? [10, 50, 100] : [5, 20, 50]).map((n) => (
            <button key={n} type="button" onClick={() => setQty(n)} className={`h-12 min-w-11 border px-2 text-sm font-semibold ${qty === n ? 'border-[#1c130d] bg-[#1c130d] text-[#f6f1e7]' : 'border-[#3a2618]/20 hover:bg-[#ecdfc8]'}`}>
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
        <button
          type="button"
          onClick={doAdd}
          disabled={justAdded}
          className={`flex h-12 items-center justify-center gap-2 px-5 text-sm font-bold uppercase tracking-wider text-[#f6f1e7] transition ${justAdded ? 'bg-[#2f7a4f]' : 'bg-[#1c130d] hover:bg-[#3a2618]'}`}
        >
          {justAdded ? <Check size={18} /> : <Plus size={18} />}
          {t('cta.addToCart')}
        </button>
        <button type="button" onClick={quote} className="flex h-12 items-center justify-center gap-2 border border-[#1f3a2e] px-4 text-sm font-bold uppercase tracking-wider text-[#1f3a2e] hover:bg-[#1f3a2e] hover:text-[#f6f1e7]">
          <WhatsAppIcon className="h-4 w-4" />
          {t('cta.quote')}
        </button>
      </div>
    </>
  );
}

/** The phone's share menu, or a copied link. */
export function ShareButton({ product }: { product: Product }) {
  const { t, l } = useT();
  const toast = useUiStore((s) => s.toast);
  const share = async () => {
    const url = shareUrl('product', product.slug);
    if (navigator.share && isTouchDevice()) {
      try {
        await navigator.share({ title: l(product.name), url });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast(t('product.linkCopied'));
    } catch {
      window.prompt(t('product.copyLink'), url);
    }
  };
  return (
    <button type="button" onClick={() => void share()} className="flex h-11 items-center gap-2 border border-[#3a2618]/25 px-4 text-xs font-bold uppercase tracking-wider hover:bg-[#ecdfc8]">
      <Share2 size={15} /> {t('product.share')}
    </button>
  );
}
