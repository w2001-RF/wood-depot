import { ShoppingCart } from 'lucide-react';
import { Suspense, lazy, useEffect } from 'react';
import { CartDrawer } from './components/cart/CartDrawer';
import { ProductInspector } from './components/catalog/ProductInspector';
import { Footer } from './components/navigation/Footer';
import { Header, useWhatsAppHref } from './components/navigation/Header';
import { QuoteModal } from './components/quotation/QuoteModal';
import { Toaster } from './components/ui/Toaster';
import { WhatsAppIcon } from './components/ui/WhatsAppIcon';
import { useSeo } from './hooks/useSeo';
import { translate, useT } from './i18n';
import { CatalogPage } from './pages/CatalogPage';
import { HomePage } from './pages/HomePage';
import { AboutPage, ConfiguratorPage, ContactPage, NotFoundPage, PrivacyPage } from './pages/OtherPages';
import { ProductPage } from './pages/ProductPage';
import { SolutionsPage } from './pages/SolutionsPage';
import { track } from './services/track';
import { selectTotalItems, useCartStore } from './stores/cartStore';
import { useCatalogStore } from './stores/catalogStore';
import { useUiStore } from './stores/uiStore';

// The full depot (geometry, textures, controllers) only loads when entered.
const DepotExperience = lazy(() => import('./components/3d/depot/DepotExperience'));

// The owner's area is never downloaded by visitors.
const AdminPage = lazy(() => import('./admin/AdminPage'));

/** Mobile: cart + WhatsApp always under the thumb. */
function MobileDock() {
  const { t } = useT();
  const total = useCartStore(selectTotalItems);
  const setCartOpen = useUiStore((s) => s.setCartOpen);
  const wa = useWhatsAppHref();
  return (
    <div className="fixed bottom-4 end-4 z-30 flex flex-col gap-2 sm:hidden" style={{ marginBottom: 'env(safe-area-inset-bottom)' }}>
      {total > 0 && (
        <button type="button" onClick={() => setCartOpen(true)} className="relative grid h-14 w-14 place-items-center bg-[#1c130d] text-[#f6f1e7] shadow-xl" aria-label={t('cart.open', { n: total })}>
          <ShoppingCart size={22} />
          <span className="absolute -end-1 -top-1 grid h-6 min-w-6 place-items-center rounded-full bg-[#c99a2e] px-1 text-xs font-bold text-[#1c130d]">{total}</span>
        </button>
      )}
      <a href={wa} target="_blank" rel="noopener noreferrer" className="grid h-14 w-14 place-items-center bg-[#1f7a4d] text-white shadow-xl" aria-label={t('cta.whatsapp')}>
        <WhatsAppIcon className="h-7 w-7" />
      </a>
    </div>
  );
}

function DepotLoading() {
  return <div className="fixed inset-0 bg-[#1c130d]" />;
}

export default function App() {
  const route = useUiStore((s) => s.route);
  const lang = useUiStore((s) => s.lang);
  const slug = useUiStore((s) => s.slug);
  const follow = useUiStore((s) => s.follow);
  const load = useCatalogStore((s) => s.load);
  const live = useCatalogStore((s) => s.status === 'ready' && s.refresh === 'done');
  const byId = useCatalogStore((s) => s.byId);
  useSeo();

  useEffect(() => {
    void load();
    window.addEventListener('popstate', follow);
    return () => window.removeEventListener('popstate', follow);
  }, [load, follow]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (useUiStore.getState().route !== 'admin' && (e.target as Element).closest?.('a[href^="https://wa.me/"]')) track('whatsapp_click');
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.dataset.ready = '';
  }, [lang]);

  // the saved cart may hold products withdrawn since the last visit
  useEffect(() => {
    if (!live) return;
    const n = useCartStore.getState().keepOnly(byId);
    if (n) useUiStore.getState().toast(translate(useUiStore.getState().lang, 'cart.withdrawn', { n }), 'info');
  }, [live, byId]);

  const inDepot = route === 'depot';
  const inAdmin = route === 'admin';
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-[100] focus:bg-white focus:px-3 focus:py-2">
        {translate(lang, 'nav.skip')}
      </a>
      {!inDepot && !inAdmin && <Header overHero={route === 'home'} />}
      <main id="main" key={slug ?? route} className={inDepot ? '' : 'wd-page-in min-h-screen'}>
        {route === 'home' && <HomePage />}
        {route === 'catalog' && <CatalogPage />}
        {route === 'product' && <ProductPage />}
        {route === 'solutions' && <SolutionsPage />}
        {route === 'configurator' && <ConfiguratorPage />}
        {route === 'about' && <AboutPage />}
        {route === 'contact' && <ContactPage />}
        {route === 'privacy' && <PrivacyPage />}
        {route === 'notFound' && <NotFoundPage />}
        {inAdmin && (
          <Suspense fallback={null}>
            <AdminPage />
          </Suspense>
        )}
        {inDepot && (
          <Suspense fallback={<DepotLoading />}>
            <DepotExperience />
          </Suspense>
        )}
      </main>
      {!inDepot && !inAdmin && <Footer />}
      {!inDepot && !inAdmin && <MobileDock />}
      <ProductInspector />
      <CartDrawer />
      <QuoteModal />
      <Toaster />
    </>
  );
}
