import { Download, FileUp, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import { useCatalogStore } from '../stores/catalogStore';
import { useUiStore } from '../stores/uiStore';
import { decodeCsv, HEADERS, planImport, toCsv, type ImportPlan } from './csv';
import { useAdminT } from './i18n';
import type { Field, ProductRow } from './productDraft';
import { adminRepository } from './repository';
import { AdminError } from './session';
import { CARD, Pending, PRIMARY, SECONDARY, useLoad, useReport } from './ui';

const MAX_BYTES = 2 * 1024 * 1024;

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ImportPanel() {
  const { a } = useAdminT();
  const report = useReport();
  const toast = useUiStore((s) => s.toast);
  const { data, failure, reload } = useLoad(adminRepository.products);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [busy, setBusy] = useState(false);
  if (!data || failure) return <Pending failure={failure} retry={() => void reload()} />;

  const lines = plan?.ok ? plan.lines : [];
  const bad = lines.filter((l) => !l.row);
  const changed = lines.filter((l) => l.row && l.kind !== 'same');
  const count = (kind: string) => lines.filter((l) => l.row && l.kind === kind).length;

  const choose = async (file: File) => {
    setPlan(null);
    setBusy(true);
    try {
      if (file.size > MAX_BYTES) throw new AdminError('too_large');
      // compare with the catalogue as it is now, not as it was when the page opened
      setPlan(planImport(decodeCsv(await file.arrayBuffer()), await adminRepository.products()));
    } catch (e) {
      report(e);
    }
    setBusy(false);
  };

  const confirm = async () => {
    setBusy(true);
    try {
      await adminRepository.importProducts(changed.map((l) => l.row as ProductRow));
      toast(a('import.done', { n: changed.length }));
      setPlan(null);
      void useCatalogStore.getState().load();
      void reload();
    } catch (e) {
      report(e);
    }
    setBusy(false);
  };

  return (
    <section>
      <p className="max-w-2xl text-sm">{a('import.intro')}</p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button type="button" onClick={() => download('catalogue.csv', toCsv(data))} className={SECONDARY}>
          <Download size={16} /> {a('import.download')}
        </button>
        <label className={`${plan ? SECONDARY : PRIMARY} cursor-pointer focus-within:ring-2 focus-within:ring-[#c99a2e]`}>
          {busy ? <LoaderCircle size={16} className="animate-spin" /> : <FileUp size={16} />} {a('import.choose')}
          <input
            type="file"
            accept=".csv,text/csv"
            disabled={busy}
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void choose(file);
            }}
          />
        </label>
      </div>
      {plan && !plan.ok && (
        <p role="alert" className={`${CARD} mt-4 p-4 font-semibold text-[#a3392b]`}>
          {a(`import.${plan.reason}`)}
        </p>
      )}
      {plan?.ok && (
        <div className="mt-6">
          <p role="status" className="font-semibold">
            {a('import.summary', { a: count('new'), b: count('update'), c: count('same'), d: bad.length })}
          </p>
          {plan.unknownColumns.length > 0 && <p className="mt-1 text-sm text-[#6b4428]">{a('import.unknown', { list: plan.unknownColumns.join(', ') })}</p>}
          <ul className={`${CARD} mt-3 max-h-[50vh] divide-y divide-[#3a2618]/10 overflow-y-auto text-sm`}>
            {[...bad, ...changed].map((l) => (
              <li key={l.line} className="flex gap-3 px-4 py-2">
                <span className="w-20 shrink-0 text-[#6b4428]">
                  {a('import.line')} {l.line}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">{l.name || '—'}</span>
                  {l.duplicate && <span className="block text-[#a3392b]">{a('import.duplicate')}</span>}
                  {Object.entries(l.errors).map(([f, e]) => (
                    <span key={f} className="block text-[#a3392b]">
                      <bdi>{HEADERS[f as Field]}</bdi> : {a(`d.${e}`)}
                    </span>
                  ))}
                </span>
                {l.row && <span className="shrink-0 text-[#2f7a4f]">{a(`import.${l.kind}`)}</span>}
              </li>
            ))}
          </ul>
          {bad.length > 0 ? (
            <p className="mt-3 text-sm font-semibold text-[#a3392b]">{a('import.fix')}</p>
          ) : (
            changed.length > 0 && (
              <button type="button" onClick={() => void confirm()} disabled={busy} className={`${PRIMARY} mt-3`}>
                {a('import.confirm', { n: changed.length })}
              </button>
            )
          )}
        </div>
      )}
    </section>
  );
}
