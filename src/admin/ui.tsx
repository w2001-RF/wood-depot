import { LoaderCircle, RotateCcw } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useUiStore } from '../stores/uiStore';
import { useAdminT } from './i18n';
import { AdminError, type AdminErrorCode } from './session';

export const INPUT = 'h-11 w-full border border-[#3a2618]/25 bg-white px-3 text-[15px] outline-none focus:border-[#1f3a2e] focus:ring-2 focus:ring-[#1f3a2e]/20 aria-[invalid=true]:border-[#a3392b]';
export const PRIMARY = 'flex min-h-11 items-center justify-center gap-2 bg-[#1f3a2e] px-5 text-sm font-bold text-[#f6f1e7] hover:bg-[#2f5a45] disabled:opacity-50';
export const SECONDARY = 'flex min-h-11 items-center justify-center gap-2 border border-[#3a2618]/25 bg-white px-4 text-sm font-semibold hover:bg-[#ecdfc8] disabled:opacity-50';
export const CARD = 'border border-[#3a2618]/15 bg-[#fbf8f2]';

/** Called when the session is over, from any panel. */
export const SignedOut = createContext<() => void>(() => {});

const codeOf = (e: unknown): AdminErrorCode => (e instanceof AdminError ? e.code : 'server');

/** Explains a failure to the owner; an expired session goes back to the sign-in form. */
export function useReport() {
  const { a } = useAdminT();
  const signedOut = useContext(SignedOut);
  const toast = useUiStore((s) => s.toast);
  return useCallback(
    (e: unknown) => {
      if (!(e instanceof AdminError)) console.error('[admin]', e);
      const code = codeOf(e);
      toast(code === 'invalid' && (e as Error).message === 'image' ? a('err.image') : a(`err.${code}`), 'warning');
      if (code === 'signed_out') signedOut();
    },
    [a, signedOut, toast],
  );
}

/** Loads on mount and on `reload`; an answer that comes after a newer request is ignored. */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [failure, setFailure] = useState<AdminErrorCode | null>(null);
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);
  const signedOut = useContext(SignedOut);
  const reload = useCallback(async () => {
    const n = ++latest.current;
    setLoading(true);
    setFailure(null);
    try {
      const d = await load();
      if (n === latest.current) setData(d);
    } catch (e) {
      if (n !== latest.current) return;
      if (!(e instanceof AdminError)) console.error('[admin]', e);
      if (codeOf(e) === 'signed_out') signedOut();
      setFailure(codeOf(e));
    } finally {
      if (n === latest.current) setLoading(false);
    }
  }, [load, signedOut]);
  useEffect(() => {
    void reload();
    return () => {
      latest.current++;
    };
  }, [reload]);
  return { data, setData, failure, loading, reload };
}

let unsaved = false;
export const hasUnsaved = () => unsaved;

/** Asks before a tab, a link, the back button or a closed page throws typed values away. */
export function useUnsaved(dirty: boolean) {
  const { a } = useAdminT();
  useEffect(() => {
    if (!dirty) return;
    unsaved = true;
    const onClose = (e: BeforeUnloadEvent) => e.preventDefault();
    // popstate comes before hashchange: once the address is restored, the page has nothing to follow
    const here = window.location.href;
    const onMove = () => {
      if (window.location.href !== here && !window.confirm(a('discard'))) history.pushState(null, '', here);
    };
    window.addEventListener('beforeunload', onClose);
    window.addEventListener('popstate', onMove);
    return () => {
      unsaved = false;
      window.removeEventListener('beforeunload', onClose);
      window.removeEventListener('popstate', onMove);
    };
  }, [dirty, a]);
}

/** Brings the first field in error to the middle of the screen, clear of the save bar. */
export function showField(id: string) {
  const el = document.getElementById(id);
  el?.focus({ preventScroll: true });
  el?.scrollIntoView({ block: 'center' });
}

export function Pending({ failure, retry }: { failure: AdminErrorCode | null; retry: () => void }) {
  const { a } = useAdminT();
  if (!failure)
    return (
      <p role="status" className="flex items-center gap-2 py-8 text-[#6b4428]">
        <LoaderCircle size={18} className="animate-spin" /> {a('loading')}
      </p>
    );
  return (
    <div role="alert" className={`${CARD} p-5`}>
      <p className="font-semibold">{a(`err.${failure}`)}</p>
      <button type="button" onClick={retry} className={`${SECONDARY} mt-3`}>
        <RotateCcw size={16} /> {a('retry')}
      </button>
    </div>
  );
}

export function Field({ id, label, error, help, className = '', children }: { id: string; label: string; error?: string; help?: string; className?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-xs font-bold text-[#6b4428]">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-note`} role="alert" className="mt-1 text-xs font-semibold text-[#a3392b]">
          {error}
        </p>
      ) : (
        help && (
          <p id={`${id}-note`} className="mt-1 text-xs text-[#6b4428]">
            {help}
          </p>
        )
      )}
    </div>
  );
}

export function Toggle({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-5 w-5 accent-[#1f3a2e]" /> {label}
    </label>
  );
}
