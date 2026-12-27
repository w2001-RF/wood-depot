import { ChevronDown, Phone, RotateCcw } from 'lucide-react';
import { useCallback, useState } from 'react';
import { WhatsAppIcon } from '../components/ui/WhatsAppIcon';
import { useT } from '../i18n';
import { buildWhatsAppUrl, unitLabel } from '../services/whatsapp';
import { useUiStore } from '../stores/uiStore';
import { formatNumber } from '../utils/format';
import { adminText, useAdminT } from './i18n';
import { adminRepository, PAGE, QUOTE_STATUSES, type QuoteRow, type QuoteStatus } from './repository';
import { CARD, INPUT, Pending, PRIMARY, SECONDARY, useLoad, useReport } from './ui';

const COLORS: Record<QuoteStatus, string> = { new: '#a3392b', in_progress: '#b7791f', quoted: '#2b5f8a', accepted: '#2f7a4f', refused: '#6b6b6b' };

/** 0612345678 → 212612345678 */
export const internationalPhone = (phone: string) => phone.replace(/\D/g, '').replace(/^00/, '').replace(/^0/, '212');

function Quote({ quote, onStatus }: { quote: QuoteRow; onStatus: (s: QuoteStatus) => Promise<void> }) {
  const { a, lang } = useAdminT();
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const date = new Date(quote.created_at).toLocaleString(lang === 'ar' ? 'ar-MA' : 'fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
  const hello = adminText(quote.language, 'quotes.hello', { name: quote.customer_name, ref: quote.reference });
  const facts: [string, string][] = [
    [a('quotes.prefers'), t(`contactMethod.${quote.contact_method}`)],
    [a('quotes.delivery'), [quote.delivery_required ? a('yes') : a('no'), quote.delivery_zone].filter(Boolean).join(' — ')],
    [a('quotes.project'), t(`project.${quote.project_type}`)],
  ];
  return (
    <li className={CARD}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center gap-3 p-4 text-start hover:bg-[#efe6d4]">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">
            {quote.customer_name} · {quote.city}
          </span>
          <span className="block text-xs text-[#6b4428]">
            {date} · <bdi>{quote.reference}</bdi>
          </span>
        </span>
        <span className="shrink-0 text-xs font-bold" style={{ color: COLORS[quote.status] }}>
          {a(`status.${quote.status}`)}
        </span>
        <ChevronDown size={18} className={`shrink-0 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="space-y-4 border-t border-[#3a2618]/10 p-4">
          <ul className="divide-y divide-[#3a2618]/10 text-sm">
            {quote.items.map((i) => (
              <li key={i.product_id} className="flex justify-between gap-3 py-2">
                <span>
                  {i.name_fr}
                  {i.price !== null && i.price_type !== 'on_quote' && (
                    <span className="block text-xs text-[#6b4428]">
                      {a('quotes.priceThen')} : <bdi>{formatNumber(i.price, 'fr')} MAD</bdi>
                    </span>
                  )}
                </span>
                <span className="shrink-0 font-semibold">
                  {i.quantity} {unitLabel(lang, i.unit, i.quantity)}
                </span>
              </li>
            ))}
            {!quote.items.length && <li className="py-2 text-[#6b4428]">{a('quotes.noItems')}</li>}
          </ul>
          <dl className="grid gap-2 text-sm sm:grid-cols-3">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-[#6b4428]">{k}</dt>
                <dd className="font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          {quote.message && (
            <div className="text-sm">
              <p className="text-xs text-[#6b4428]">{a('quotes.message')}</p>
              <p dir="auto" className="whitespace-pre-wrap">
                {quote.message}
              </p>
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
            <select
              aria-label={a('quotes.status')}
              value={quote.status}
              disabled={busy}
              onChange={async (e) => {
                setBusy(true);
                await onStatus(e.target.value as QuoteStatus);
                setBusy(false);
              }}
              className={INPUT}
            >
              {QUOTE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {a(`status.${s}`)}
                </option>
              ))}
            </select>
            <a href={buildWhatsAppUrl(internationalPhone(quote.phone), hello)} target="_blank" rel="noopener noreferrer" className={PRIMARY}>
              <WhatsAppIcon className="h-4 w-4" /> {a('quotes.answer')}
            </a>
            <a href={`tel:+${internationalPhone(quote.phone)}`} className={SECONDARY}>
              <Phone size={16} /> {a('quotes.call')} <bdi>{quote.phone}</bdi>
            </a>
          </div>
        </div>
      )}
    </li>
  );
}

export function QuotesPanel() {
  const { a } = useAdminT();
  const report = useReport();
  const toast = useUiStore((s) => s.toast);
  const [filter, setFilter] = useState<QuoteStatus | 'all'>('all');
  const { data, setData, failure, loading, reload } = useLoad(useCallback(() => adminRepository.quotes(filter), [filter]));
  const [more, setMore] = useState(false);

  const setStatus = async (q: QuoteRow, status: QuoteStatus) => {
    try {
      await adminRepository.setQuoteStatus(q.id, status);
      setData((list) => list && list.map((x) => (x.id === q.id ? { ...x, status } : x)));
      toast(a('saved'));
    } catch (e) {
      report(e);
    }
  };
  const loadMore = async () => {
    if (!data) return;
    setMore(true);
    try {
      const next = await adminRepository.quotes(filter, data.length);
      setData((list) => [...(list ?? []), ...next.filter((n) => !list?.some((x) => x.id === n.id))]);
    } catch (e) {
      report(e);
    }
    setMore(false);
  };

  return (
    <section>
      <div className="flex items-center gap-2">
        <select aria-label={a('quotes.status')} value={filter} onChange={(e) => (setData(null), setFilter(e.target.value as typeof filter))} className={INPUT}>
          {(['all', ...QUOTE_STATUSES] as const).map((s) => (
            <option key={s} value={s}>
              {a(`status.${s}`)}
            </option>
          ))}
        </select>
        <button type="button" onClick={() => void reload()} disabled={loading} className={SECONDARY}>
          <RotateCcw size={16} className={loading ? 'animate-spin' : ''} /> {a('refresh')}
        </button>
      </div>
      {!data || failure ? (
        <div className="mt-4">
          <Pending failure={failure} retry={() => void reload()} />
        </div>
      ) : (
        <>
          <ul className="mt-4 space-y-2">
            {data.map((q) => (
              <Quote key={q.id} quote={q} onStatus={(s) => setStatus(q, s)} />
            ))}
          </ul>
          {!data.length && <p className="py-8 text-[#6b4428]">{a('quotes.none')}</p>}
          {data.length > 0 && data.length % PAGE === 0 && (
            <button type="button" onClick={() => void loadMore()} disabled={more} className={`${SECONDARY} mt-4 w-full`}>
              {a('more')}
            </button>
          )}
        </>
      )}
    </section>
  );
}
