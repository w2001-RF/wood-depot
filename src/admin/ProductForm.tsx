import { ImagePlus, LoaderCircle, Star, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useCategoryName } from '../hooks/useCategoryName';
import { useT, type TKey } from '../i18n';
import type { CategoryId } from '../types';
import { useUiStore } from '../stores/uiStore';
import { useAdminT, type AdminKey } from './i18n';
import { preparePhoto } from './photo';
import { CHOICES, dimensionsOf, EMPTY_DRAFT, freeId, parseDraft, slugify, splitUsage, toDraft, type Draft, type DraftErrors, type Field as FieldName, type ProductRow } from './productDraft';
import { adminRepository } from './repository';
import { Field, INPUT, PRIMARY, SECONDARY, showField, Toggle, useReport, useUnsaved } from './ui';

const SITE_LABELS = { unit: 'unit', availability: 'avail' } as const;

export function ProductForm({ product, existing, onClose, onSaved }: { product: ProductRow | null; existing: ProductRow[]; onClose: () => void; onSaved: (p: ProductRow) => void }) {
  const { a } = useAdminT();
  const { t } = useT();
  const categoryName = useCategoryName();
  const report = useReport();
  const toast = useUiStore((s) => s.toast);
  const [draft, setDraft] = useState<Draft>(() => (product ? toDraft(product) : EMPTY_DRAFT));
  const [images, setImages] = useState<string[]>(product?.images ?? []);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [busy, setBusy] = useState<'photos' | 'save' | null>(null);
  const [dirty, setDirty] = useState(false);
  const uploaded = useRef<string[]>([]);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
    window.scrollTo({ top: 0 });
  }, []);
  useUnsaved(dirty);

  const id = product?.id ?? freeId(draft.name_fr, (x) => existing.some((p) => p.id === x || p.slug === x));
  const set = (f: FieldName, v: string) => {
    setDraft((d) => ({ ...d, [f]: v }));
    setErrors((e) => ({ ...e, [f]: undefined, ...(f === 'stock' ? { availability: undefined } : f === 'price_type' ? { price: undefined } : {}) }));
    setDirty(true);
  };

  /** Photos are a convenience: a failed clean-up must not hide that the product is saved. */
  const clean = (urls: string[]) => void adminRepository.deletePhotos(urls).catch((e) => console.warn('[admin] photos not deleted', e));

  const addPhotos = async (files: File[]) => {
    setBusy('photos');
    for (const file of files) {
      try {
        const url = await adminRepository.uploadPhoto(product?.id ?? (slugify(draft.name_fr) || 'nouveau'), await preparePhoto(file));
        uploaded.current.push(url);
        setImages((list) => [...list, url]);
        setDirty(true);
      } catch (e) {
        report(e);
      }
    }
    setBusy(null);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const parsed = parseDraft({ ...draft, id }, images, product?.slug);
    if (!parsed.row) {
      setErrors(parsed.errors);
      toast(a('err.fields'), 'warning');
      showField(`p-${Object.keys(parsed.errors)[0]}`);
      return;
    }
    setBusy('save');
    try {
      const saved = product ? await adminRepository.updateProduct(product.id, parsed.row) : await adminRepository.createProduct(parsed.row);
      clean([...(product?.images ?? []), ...uploaded.current].filter((u) => !images.includes(u)));
      toast(a('saved'));
      onSaved(saved);
    } catch (err) {
      report(err);
      setBusy(null);
    }
  };

  const close = () => {
    if (dirty && !window.confirm(a('discard'))) return;
    clean(uploaded.current);
    onClose();
  };

  const err = (f: FieldName) => (errors[f] ? a(`d.${errors[f]}`) : undefined);
  const aria = (f: FieldName) => ({ id: `p-${f}`, 'aria-invalid': !!errors[f], 'aria-describedby': errors[f] ? `p-${f}-note` : undefined });
  const input = (f: FieldName, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <Field key={f} id={`p-${f}`} label={a(`f.${f}`)} error={err(f)}>
      <input {...aria(f)} value={draft[f]} onChange={(e) => set(f, e.target.value)} className={INPUT} {...props} />
    </Field>
  );
  const area = (f: FieldName, dir?: 'rtl') => (
    <Field id={`p-${f}`} label={a(`f.${f}`)} error={err(f)}>
      <textarea {...aria(f)} dir={dir} rows={3} value={draft[f]} onChange={(e) => set(f, e.target.value)} className={`${INPUT} h-auto py-2`} />
    </Field>
  );
  const select = (f: 'category' | 'shape' | 'wood_tone' | 'unit' | 'price_type' | 'availability') => (
    <Field id={`p-${f}`} label={a(`f.${f}`)} error={err(f)}>
      <select {...aria(f)} value={draft[f]} onChange={(e) => set(f, e.target.value)} className={INPUT}>
        {Object.keys(CHOICES[f]).map((c) => (
          <option key={c} value={c}>
            {f === 'category' ? categoryName(c as CategoryId) : f in SITE_LABELS ? t(`${SITE_LABELS[f as keyof typeof SITE_LABELS]}.${c}` as TKey) : a(`${f}.${c}` as AdminKey)}
          </option>
        ))}
      </select>
    </Field>
  );
  const flag = (f: 'featured' | 'seasonal' | 'active') => <Toggle id={`p-${f}`} label={a(`f.${f}`)} checked={draft[f] === 'oui'} onChange={(v) => set(f, v ? 'oui' : 'non')} />;
  const usage = splitUsage(draft.usage);
  const number = { inputMode: 'decimal', dir: 'ltr' } as const;

  return (
    <form onSubmit={save} noValidate className="space-y-6 pb-24">
      <h2 ref={title} tabIndex={-1} className="font-display text-3xl font-black outline-none">
        {product ? product.name_fr : a('products.new')}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {input('name_fr')}
        {input('name_ar', { dir: 'rtl' })}
        {select('category')}
        {input('reference')}
        <p className="text-xs text-[#6b4428] sm:col-span-2">
          {a('f.id')} : <bdi className="font-semibold">{id || '—'}</bdi>. {a('f.idHelp')}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {select('shape')}
        {select('wood_tone')}
        {select('unit')}
        {dimensionsOf(draft.shape).map((f) => input(f, number))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {select('price_type')}
        {input('price', number)}
        {select('availability')}
        {input('stock', { ...number, inputMode: 'numeric' })}
      </div>
      <fieldset>
        <legend className="mb-1 text-xs font-bold text-[#6b4428]">{a('f.photos')}</legend>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {images.map((url, i) => (
            <li key={url} className="relative border border-[#3a2618]/15 bg-white">
              <img src={url} alt="" className="aspect-[3/2] w-full object-cover" />
              <div className="flex items-center justify-between">
                {i === 0 ? (
                  <span className="px-2 text-xs font-bold text-[#2f7a4f]">{a('photo.main')}</span>
                ) : (
                  <button type="button" onClick={() => (setImages([url, ...images.filter((u) => u !== url)]), setDirty(true))} className="grid h-11 w-11 place-items-center hover:bg-[#ecdfc8]" aria-label={a('photo.first')} title={a('photo.first')}>
                    <Star size={16} />
                  </button>
                )}
                <button type="button" onClick={() => (setImages(images.filter((u) => u !== url)), setDirty(true))} className="grid h-11 w-11 place-items-center text-[#a3392b] hover:bg-[#ecdfc8]" aria-label={a('photo.remove')} title={a('photo.remove')}>
                  <Trash2 size={16} />
                </button>
              </div>
            </li>
          ))}
        </ul>
        <label className={`${SECONDARY} mt-3 cursor-pointer focus-within:ring-2 focus-within:ring-[#1f3a2e]`}>
          {busy === 'photos' ? <LoaderCircle size={16} className="animate-spin" /> : <ImagePlus size={16} />} {a(busy === 'photos' ? 'photo.sending' : 'photo.add')}
          <input
            type="file"
            accept="image/*"
            multiple
            disabled={!!busy}
            className="sr-only"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = '';
              void addPhotos(files);
            }}
          />
        </label>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        {area('description_fr')}
        {area('description_ar', 'rtl')}
      </div>
      <fieldset>
        <legend className="mb-1 text-xs font-bold text-[#6b4428]">{a('f.usage')}</legend>
        <div className="grid grid-cols-2 sm:grid-cols-4">
          {Object.keys(CHOICES.usage).map((u) => (
            <Toggle key={u} id={`p-usage-${u}`} label={t(`usage.${u}` as TKey)} checked={usage.includes(u)} onChange={(v) => set('usage', (v ? [...usage, u] : usage.filter((x) => x !== u)).join(' | '))} />
          ))}
        </div>
      </fieldset>
      <div className="grid gap-x-4 sm:grid-cols-2">
        {flag('active')}
        {flag('featured')}
        {flag('seasonal')}
        {input('sort_order', { ...number, inputMode: 'numeric' })}
      </div>
      <div className="sticky bottom-0 -mx-4 flex gap-2 border-t border-[#3a2618]/15 bg-[#f6f1e7] px-4 py-3" style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}>
        <button type="submit" disabled={!!busy} className={`${PRIMARY} flex-1`}>
          {busy === 'save' && <LoaderCircle size={16} className="animate-spin" />} {a(busy === 'save' ? 'saving' : 'save')}
        </button>
        <button type="button" onClick={close} disabled={!!busy} className={SECONDARY}>
          {a('cancel')}
        </button>
      </div>
    </form>
  );
}
