import { useMemo, useRef, useState } from 'react';
import { appConfig } from '../config/env';
import { createTokenBox } from '../services/humanCheck';
import { newRequestKey, QuoteError, quoteRepository, type QuoteDraft } from '../services/quoteService';
import { track } from '../services/track';
import { buildQuoteMessage, buildWhatsAppUrl, isValidMoroccanPhone, toQuoteItem } from '../services/whatsapp';
import { useCartStore } from '../stores/cartStore';
import { useCatalogStore } from '../stores/catalogStore';
import { useUiStore } from '../stores/uiStore';
import type { ContactMethod, ProjectType, QuoteRequest } from '../types';

export interface QuoteForm {
  customerName: string;
  phone: string;
  city: string;
  deliveryRequired: boolean;
  deliveryZone: string;
  contactMethod: ContactMethod;
  projectType: ProjectType;
  message: string;
  consent: boolean;
}

export type QuoteErrors = Partial<Record<keyof QuoteForm | 'items', string>>;

/** `local` = no database configured, WhatsApp is the only hand-off. */
export type QuoteStorage = 'saved' | 'failed' | 'local';

const EMPTY: QuoteForm = {
  customerName: '',
  phone: '',
  city: '',
  deliveryRequired: true,
  deliveryZone: '',
  contactMethod: 'whatsapp',
  projectType: 'construction',
  message: '',
  consent: false,
};

/** Form state, validation, storage and WhatsApp hand-off for a quote request. */
export function useQuotation() {
  const lang = useUiStore((s) => s.lang);
  const items = useCartStore((s) => s.items);
  const byId = useCatalogStore((s) => s.byId);
  const settings = useCatalogStore((s) => s.settings);
  const [form, setForm] = useState<QuoteForm>(EMPTY);
  const [submitted, setSubmitted] = useState<QuoteRequest | null>(null);
  const [storage, setStorage] = useState<QuoteStorage>('local');
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  // correcting a request and sending it again must keep its reference
  const requestKey = useRef<string | null>(null);
  const [tokens] = useState(createTokenBox);

  const quoteItems = useMemo(
    () =>
      items
        .map((i) => {
          const p = byId[i.productId];
          return p ? toQuoteItem(p, i.quantity, lang) : null;
        })
        .filter((x): x is NonNullable<typeof x> => !!x),
    [items, byId, lang],
  );

  const validate = (f: QuoteForm): QuoteErrors => {
    const e: QuoteErrors = {};
    if (f.customerName.trim().length < 2) e.customerName = 'quote.err.name';
    if (!isValidMoroccanPhone(f.phone)) e.phone = 'quote.err.phone';
    if (f.city.trim().length < 2) e.city = 'quote.err.city';
    if (!quoteItems.length && f.message.trim().length < 5) e.items = 'quote.err.items';
    if (!f.consent) e.consent = 'quote.err.consent';
    return e;
  };

  const number = settings.whatsapp ?? appConfig.whatsappNumber;

  const send = async (draft: QuoteDraft): Promise<string> => {
    requestKey.current ??= newRequestKey();
    const token = async () => (quoteRepository.kind === 'supabase' ? tokens.take() : null);
    try {
      return await quoteRepository.send(draft, requestKey.current, await token());
    } catch (e) {
      // the depot already started on the first version: this one becomes a new request
      if (!(e instanceof QuoteError) || e.message !== 'quote_locked') throw e;
      requestKey.current = newRequestKey();
      return quoteRepository.send(draft, requestKey.current, await token());
    }
  };

  /** Returns the errors to show, or null once the request was handled (or is already being sent). */
  const submit = async (): Promise<QuoteErrors | null> => {
    if (busy.current) return null;
    const errors = validate(form);
    if (Object.keys(errors).length) return errors;
    const { consent: _consent, ...fields } = form;
    const draft: QuoteDraft = {
      ...fields,
      customerName: form.customerName.trim(),
      phone: form.phone.trim(),
      city: form.city.trim(),
      deliveryZone: form.deliveryRequired ? form.deliveryZone.trim() : '',
      items: quoteItems,
      createdAt: new Date().toISOString(),
      language: lang,
    };
    busy.current = true;
    setSending(true);
    try {
      const id = await send(draft);
      track('quote_sent');
      setStorage(quoteRepository.kind === 'supabase' ? 'saved' : 'local');
      setSubmitted({ ...draft, id });
    } catch (e) {
      console.warn('[quote] could not be stored, WhatsApp hand-off still works', e);
      setStorage('failed');
      // no reference: the depot would look for it in vain
      setSubmitted({ ...draft, id: null });
    } finally {
      busy.current = false;
      setSending(false);
    }
    return null;
  };

  /** A newly opened form is a new request. */
  const startNew = () => {
    if (busy.current) return;
    requestKey.current = null;
    setSubmitted(null);
  };

  const message = submitted ? buildQuoteMessage(submitted) : '';
  const url = submitted ? buildWhatsAppUrl(number, message) : '';

  return {
    form,
    setForm,
    quoteItems,
    submit,
    sending,
    submitted,
    storage,
    edit: () => setSubmitted(null),
    startNew,
    message,
    url,
    hasNumber: !!number,
    stored: quoteRepository.kind === 'supabase',
    tokens,
  };
}
