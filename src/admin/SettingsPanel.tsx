import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { mockSettings } from '../data/settings';
import { useCatalogStore } from '../stores/catalogStore';
import { useUiStore } from '../stores/uiStore';
import { useAdminT, type AdminKey } from './i18n';
import { adminRepository, type CategoryRow, type SettingsRow } from './repository';
import { Field, INPUT, Pending, PRIMARY, SECONDARY, showField, Toggle, useLoad, useReport, useUnsaved } from './ui';

type TextKey = 'name' | 'phone' | 'whatsapp' | 'address_fr' | 'address_ar' | 'latitude' | 'longitude';
interface Form {
  text: Record<TextKey, string>;
  seasonal: boolean;
  hours: { fr: string; ar: string; time: string }[];
  categories: (Omit<CategoryRow, 'name_ar' | 'sort_order'> & { name_ar: string; sort_order: string })[];
}

function toForm(s: SettingsRow | null, categories: CategoryRow[]): Form {
  const hours = s?.opening_hours ?? mockSettings.openingHours;
  return {
    text: {
      name: s?.business_name ?? '', phone: s?.phone ?? '', whatsapp: s?.whatsapp ?? '', address_fr: s?.address_fr ?? '', address_ar: s?.address_ar ?? '',
      latitude: s?.latitude?.toString() ?? '', longitude: s?.longitude?.toString() ?? '',
    },
    seasonal: s?.seasonal_mode ?? false,
    hours: hours.map((h) => ({ fr: h.days.fr, ar: h.days.ar ?? '', time: h.hours ?? '' })),
    categories: categories.map((c) => ({ ...c, name_ar: c.name_ar ?? '', sort_order: String(c.sort_order) })),
  };
}

const coordinate = (v: string, max: number) => {
  const s = v.trim().replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && Math.abs(n) <= max ? n : undefined;
};

/** Accepts "06…", "+212 6…" or "212 6…" and stores the international digits WhatsApp needs. */
export function whatsappDigits(v: string): string | null | undefined {
  const d = v.replace(/[\s.\-()+]/g, '').replace(/^00/, '');
  if (!d) return null;
  const n = /^0[5-7]\d{8}$/.test(d) ? `212${d.slice(1)}` : d;
  return /^[1-9]\d{8,14}$/.test(n) ? n : undefined;
}

const load = async () => {
  const [settings, categories] = await Promise.all([adminRepository.settings(), adminRepository.categories()]);
  return toForm(settings, categories);
};

export function SettingsPanel() {
  const { a } = useAdminT();
  const report = useReport();
  const toast = useUiStore((s) => s.toast);
  const { data: form, setData, failure, reload } = useLoad(load);
  const [errors, setErrors] = useState<Record<string, AdminKey>>({});
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  useUnsaved(dirty);
  if (!form || failure) return <Pending failure={failure} retry={() => void reload()} />;

  const change = (patch: Partial<Form>) => {
    setData({ ...form, ...patch });
    setDirty(true);
  };
  const setHours = (i: number, patch: Partial<Form['hours'][number]>) => change({ hours: form.hours.map((h, k) => (k === i ? { ...h, ...patch } : h)) });
  const setCategory = (id: string, patch: Partial<Form['categories'][number]>) => change({ categories: form.categories.map((c) => (c.id === id ? { ...c, ...patch } : c)) });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const v = form.text;
    const found: Record<string, AdminKey> = {};
    const whatsapp = whatsappDigits(v.whatsapp);
    const latitude = coordinate(v.latitude, 90);
    const longitude = coordinate(v.longitude, 180);
    if (!v.name.trim()) found.name = 'd.required';
    if (whatsapp === undefined) found.whatsapp = 'set.whatsappBad';
    if (latitude === undefined || (latitude === null && longitude !== null)) found.latitude = 'set.coordsBad';
    if (longitude === undefined || (longitude === null && latitude !== null)) found.longitude = 'set.coordsBad';
    for (const c of form.categories) {
      if (!c.name_fr.trim()) found[`cat-${c.id}`] = 'd.required';
      if (!/^\d{1,4}$/.test(c.sort_order.trim())) found[`order-${c.id}`] = 'd.number';
    }
    setErrors(found);
    if (Object.keys(found).length) {
      toast(a('err.fields'), 'warning');
      showField(`s-${Object.keys(found)[0]}`);
      return;
    }
    const text = (s: string) => s.trim() || null;
    setBusy(true);
    try {
      await adminRepository.saveSettings({
        business_name: v.name.trim(), phone: text(v.phone), whatsapp: whatsapp ?? null, address_fr: text(v.address_fr), address_ar: text(v.address_ar),
        latitude: latitude ?? null, longitude: longitude ?? null, seasonal_mode: form.seasonal,
        opening_hours: form.hours.filter((h) => h.fr.trim()).map((h) => ({ days: { fr: h.fr.trim(), ar: h.ar.trim() || h.fr.trim() }, hours: text(h.time) })),
      });
      for (const c of form.categories) await adminRepository.saveCategory({ id: c.id, name_fr: c.name_fr.trim(), name_ar: text(c.name_ar), sort_order: Number(c.sort_order) });
      toast(a('saved'));
      setDirty(false);
      void useCatalogStore.getState().load();
    } catch (err) {
      report(err);
    }
    setBusy(false);
  };

  const input = (k: TextKey, props: React.InputHTMLAttributes<HTMLInputElement> = {}, help?: string) => (
    <Field id={`s-${k}`} label={a(`set.${k}`)} error={errors[k] && a(errors[k])} help={help}>
      <input id={`s-${k}`} aria-invalid={!!errors[k]} aria-describedby={errors[k] || help ? `s-${k}-note` : undefined} value={form.text[k]} onChange={(e) => change({ text: { ...form.text, [k]: e.target.value } })} className={INPUT} {...props} />
    </Field>
  );
  const heading = 'font-display text-2xl font-extrabold';

  return (
    <form onSubmit={save} noValidate className="space-y-8">
      <section className="space-y-4">
        <h2 className={heading}>{a('set.business')}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {input('name')}
          {input('phone', { type: 'tel', dir: 'ltr' })}
          {input('whatsapp', { type: 'tel', dir: 'ltr' }, a('set.whatsappHelp'))}
          <Toggle id="s-seasonal" label={a('set.seasonal')} checked={form.seasonal} onChange={(seasonal) => change({ seasonal })} />
          {input('address_fr')}
          {input('address_ar', { dir: 'rtl' })}
          {input('latitude', { inputMode: 'decimal', dir: 'ltr' })}
          {input('longitude', { dir: 'ltr' })}
        </div>
      </section>
      <section>
        <h2 className={heading}>{a('set.hours')}</h2>
        <ul className="mt-3 space-y-3">
          {form.hours.map((h, i) => (
            <li key={i} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
              <input aria-label={a('set.days_fr')} placeholder={a('set.days_fr')} value={h.fr} onChange={(e) => setHours(i, { fr: e.target.value })} className={INPUT} />
              <button type="button" onClick={() => change({ hours: form.hours.filter((_, k) => k !== i) })} aria-label={a('set.removeHours')} title={a('set.removeHours')} className={`${SECONDARY} sm:order-last`}>
                <Trash2 size={16} />
              </button>
              <input aria-label={a('set.days_ar')} placeholder={a('set.days_ar')} dir="rtl" value={h.ar} onChange={(e) => setHours(i, { ar: e.target.value })} className={`${INPUT} col-span-2 sm:col-span-1`} />
              <input aria-label={a('set.time')} placeholder="08:00 – 18:00" dir="auto" value={h.time} onChange={(e) => setHours(i, { time: e.target.value })} className={`${INPUT} col-span-2 sm:col-span-1`} />
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => change({ hours: [...form.hours, { fr: '', ar: '', time: '' }] })} className={`${SECONDARY} mt-3`}>
          <Plus size={16} /> {a('set.addHours')}
        </button>
      </section>
      <section>
        <h2 className={heading}>{a('set.categories')}</h2>
        <p className="mt-1 text-sm text-[#6b4428]">{a('set.categoriesHelp')}</p>
        <ul className="mt-3 space-y-3">
          {form.categories.map((c) => (
            <li key={c.id} className="grid grid-cols-[1fr_5rem] gap-2 sm:grid-cols-[1fr_1fr_5rem]">
              <input id={`s-cat-${c.id}`} aria-invalid={!!errors[`cat-${c.id}`]} aria-label={`${a('f.name_fr')} (${c.id})`} value={c.name_fr} onChange={(e) => setCategory(c.id, { name_fr: e.target.value })} className={INPUT} />
              <input id={`s-order-${c.id}`} aria-invalid={!!errors[`order-${c.id}`]} aria-label={`${a('set.order')} (${c.id})`} inputMode="numeric" dir="ltr" value={c.sort_order} onChange={(e) => setCategory(c.id, { sort_order: e.target.value })} className={`${INPUT} sm:order-last`} />
              <input aria-label={`${a('f.name_ar')} (${c.id})`} dir="rtl" value={c.name_ar} onChange={(e) => setCategory(c.id, { name_ar: e.target.value })} className={`${INPUT} col-span-2 sm:col-span-1`} />
            </li>
          ))}
        </ul>
      </section>
      <button type="submit" disabled={busy} className={`${PRIMARY} w-full sm:w-auto`}>
        {a(busy ? 'saving' : 'save')}
      </button>
    </form>
  );
}
