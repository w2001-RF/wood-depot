import { LoaderCircle, RotateCcw } from 'lucide-react';
import { useT } from '../../i18n';
import { useCatalogStore, type CatalogStatus } from '../../stores/catalogStore';

/** What to show instead of the product list while there is none: loading, empty or unreachable. */
export function CatalogNotice({ as }: { as?: CatalogStatus }) {
  const { t } = useT();
  const current = useCatalogStore((s) => s.status);
  const status = as ?? current;
  const load = useCatalogStore((s) => s.load);
  if (status === 'ready') return null;
  if (status === 'loading')
    return (
      <p role="status" className="flex items-center gap-3 border border-[#3a2618]/12 bg-[#fbf8f2] p-6 text-[#6b4428]">
        <LoaderCircle size={20} className="animate-spin" aria-hidden /> {t('catalog.loading')}
      </p>
    );
  return (
    <div role={status === 'error' ? 'alert' : 'status'} className="border border-[#3a2618]/12 bg-[#fbf8f2] p-6">
      <p className="font-display text-2xl font-extrabold uppercase">{t(status === 'error' ? 'catalog.error' : 'catalog.empty')}</p>
      <p className="mt-1 text-sm text-[#6b4428]">{t('catalog.askWhatsapp')}</p>
      {status === 'error' && (
        <button type="button" onClick={() => void load()} className="mt-4 flex h-11 items-center gap-2 bg-[#1c130d] px-5 text-sm font-bold uppercase tracking-wider text-[#f6f1e7] hover:bg-[#3a2618]">
          <RotateCcw size={16} /> {t('catalog.retry')}
        </button>
      )}
    </div>
  );
}
