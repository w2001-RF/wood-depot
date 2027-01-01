import { ExternalLink, LogOut } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { LangSwitch } from '../components/navigation/Header';
import { adminTabHref, hrefFor } from '../services/routes';
import { useAdminT } from './i18n';
import { ImportPanel } from './ImportPanel';
import { ProductsPanel } from './ProductsPanel';
import { QuotesPanel } from './QuotesPanel';
import { adminRepository } from './repository';
import { AdminError, adminConfigured, readSession, signIn, signOut, type AdminErrorCode } from './session';
import { SettingsPanel } from './SettingsPanel';
import { CARD, Field, INPUT, Pending, PRIMARY, SECONDARY, SignedOut, hasUnsaved } from './ui';

const TABS = ['devis', 'produits', 'import', 'reglages'] as const;
type Tab = (typeof TABS)[number];
const PANELS: Record<Tab, () => React.ReactNode> = { devis: QuotesPanel, produits: ProductsPanel, import: ImportPanel, reglages: SettingsPanel };
const tabFromHash = (): Tab => TABS.find((x) => window.location.hash === adminTabHref(x)) ?? 'devis';

type Access = 'checking' | 'signed_out' | 'refused' | 'admin' | { failure: AdminErrorCode };

function SignIn({ onDone }: { onDone: () => void }) {
  const { a } = useAdminT();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<AdminErrorCode | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(email, password);
      onDone();
    } catch (err) {
      setError(err instanceof AdminError ? err.code : 'server');
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className={`${CARD} mx-auto max-w-sm space-y-4 p-6`}>
      <Field id="a-email" label={a('email')}>
        <input id="a-email" type="email" required autoComplete="username" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} className={INPUT} />
      </Field>
      <Field id="a-password" label={a('password')}>
        <input id="a-password" type="password" required autoComplete="current-password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} className={INPUT} />
      </Field>
      {error && (
        <p role="alert" className="text-sm font-semibold text-[#a3392b]">
          {a(`err.${error}`)}
        </p>
      )}
      <button type="submit" disabled={busy} className={`${PRIMARY} w-full`}>
        {a('login')}
      </button>
    </form>
  );
}

/** Owner's area. The interface only hides things: the database decides who may read or change what. */
export default function AdminPage() {
  const { a } = useAdminT();
  const [access, setAccess] = useState<Access>(() => (readSession() ? 'checking' : 'signed_out'));
  const [tab, setTab] = useState<Tab>(tabFromHash);
  const configured = adminConfigured();

  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const check = useCallback(async () => {
    setAccess('checking');
    try {
      setAccess((await adminRepository.isAdmin()) ? 'admin' : 'refused');
    } catch (e) {
      const code = e instanceof AdminError ? e.code : 'server';
      setAccess(code === 'signed_out' ? 'signed_out' : { failure: code });
    }
  }, []);
  useEffect(() => {
    if (configured && readSession()) void check();
  }, [configured, check]);

  const leave = useCallback(() => setAccess('signed_out'), []);
  const Panel = PANELS[tab];

  return (
    <div className="mx-auto max-w-5xl px-4 pb-10">
      <header className="flex flex-wrap items-center gap-2 py-4">
        <h1 className="me-auto font-display text-3xl font-black">{a('title')}</h1>
        <LangSwitch />
        <a href={hrefFor('home')} className={SECONDARY}>
          <ExternalLink size={16} /> {a('site')}
        </a>
        {access !== 'signed_out' && configured && (
          <button
            type="button"
            onClick={() => {
              if (hasUnsaved() && !window.confirm(a('discard'))) return;
              leave();
              void signOut();
            }}
            className={SECONDARY}
          >
            <LogOut size={16} /> {a('logout')}
          </button>
        )}
      </header>
      {!configured ? (
        <p className={`${CARD} p-5`}>{a('notConfigured')}</p>
      ) : access === 'signed_out' ? (
        <SignIn onDone={() => void check()} />
      ) : access === 'refused' ? (
        <p role="alert" className={`${CARD} p-5 font-semibold`}>
          {a('notAdmin')}
        </p>
      ) : access !== 'admin' ? (
        <Pending failure={access === 'checking' ? null : access.failure} retry={() => void check()} />
      ) : (
        <SignedOut.Provider value={leave}>
          <nav className="mb-5 grid grid-cols-4 border-b border-[#3a2618]/20" aria-label={a('title')}>
            {TABS.map((x) => (
              <a key={x} href={adminTabHref(x)} aria-current={tab === x ? 'page' : undefined} className={`py-3 text-center text-sm font-bold ${tab === x ? 'border-b-4 border-[#c99a2e]' : 'text-[#6b4428] hover:bg-[#ecdfc8]'}`}>
                {a(`tab.${x}`)}
              </a>
            ))}
          </nav>
          <Panel />
        </SignedOut.Provider>
      )}
    </div>
  );
}
