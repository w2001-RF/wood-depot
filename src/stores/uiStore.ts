import { create } from 'zustand';
import type { Lang, Route } from '../types';
import { hrefFor, modernAddress, placeOf, qaSearch, type Place } from '../services/routes';
import { safeLocal } from '../utils/safeStorage';

export interface Toast {
  id: number;
  text: string;
  tone: 'success' | 'info' | 'warning';
}

export interface Inspection {
  productId: string;
  /** placement in the 3D depot this inspection originates from */
  placementId?: string;
}

interface UiState {
  route: Route;
  /** product shown when route is 'product' */
  slug: string | null;
  lang: Lang;
  cartOpen: boolean;
  quoteOpen: boolean;
  mobileMenuOpen: boolean;
  inspection: Inspection | null;
  toasts: Toast[];
  /** set when the user asked to be guided to a product before the depot was open */
  pendingGuideProductId: string | null;
  /** play the cinematic entrance on next depot mount */
  pendingIntro: boolean;
  navigate: (r: Route, opts?: { intro?: boolean; guideProductId?: string; slug?: string }) => void;
  /** Shows the page of the current address (back, forward, or an old link). */
  follow: () => void;
  /** The product sheet inside the depot, the product page anywhere else. */
  openProduct: (p: { id: string; slug: string }) => void;
  setLang: (l: Lang) => void;
  setCartOpen: (v: boolean) => void;
  setQuoteOpen: (v: boolean) => void;
  setMobileMenuOpen: (v: boolean) => void;
  inspect: (i: Inspection | null) => void;
  toast: (text: string, tone?: Toast['tone']) => void;
  dismissToast: (id: number) => void;
  consumeGuide: () => string | null;
  consumeIntro: () => boolean;
}

const initialLang = ((): Lang => {
  const v = safeLocal?.getItem('wd-lang');
  return v === 'ar' ? 'ar' : 'fr';
})();

let toastSeq = 1;

const here = (): Place => (typeof window === 'undefined' ? null : placeOf(window.location)) ?? { route: 'home', slug: null };

let leaveGuard: (() => boolean) | null = null;
/** Lets a form with unsaved values refuse (false) a back or forward move. */
export const guardLeaving = (guard: (() => boolean) | null) => {
  leaveGuard = guard;
};

/** Entrance animations stay off on the first view of a pre-rendered page: its content is already on screen. */
const allowAnimations = () => document.documentElement.removeAttribute('data-prerendered');

export const useUiStore = create<UiState>()((set, get) => ({
  ...here(),
  lang: initialLang,
  cartOpen: false,
  quoteOpen: false,
  mobileMenuOpen: false,
  inspection: null,
  toasts: [],
  pendingGuideProductId: null,
  pendingIntro: false,
  navigate: (r, opts) => {
    set({
      pendingIntro: !!opts?.intro,
      pendingGuideProductId: opts?.guideProductId ?? null,
      mobileMenuOpen: false,
      cartOpen: false,
    });
    const slug = r === 'product' ? (opts?.slug ?? null) : null;
    allowAnimations();
    const target = hrefFor(r, slug);
    const { pathname, hash } = window.location;
    if (target.startsWith('#')) {
      if (hash !== target) window.location.hash = target;
    } else if (pathname !== target || hash) window.history.pushState(null, '', target + qaSearch(window.location.search));
    set({ route: r, slug });
    if (r !== 'depot') window.scrollTo({ top: 0 });
  },
  follow: () => {
    if (leaveGuard && !leaveGuard()) return;
    const modern = modernAddress(window.location);
    if (modern) window.history.replaceState(null, '', modern + (modern.includes('#') ? '' : qaSearch(window.location.search)));
    const place = placeOf(window.location);
    if (!place || (place.route === get().route && place.slug === get().slug)) return;
    allowAnimations();
    set({ ...place, inspection: null, cartOpen: false, quoteOpen: false, mobileMenuOpen: false });
  },
  openProduct: (p) => (get().route === 'depot' ? set({ inspection: { productId: p.id } }) : get().navigate('product', { slug: p.slug })),
  setLang: (l) => {
    safeLocal?.setItem('wd-lang', l);
    set({ lang: l });
  },
  setCartOpen: (v) => set({ cartOpen: v }),
  setQuoteOpen: (v) => set({ quoteOpen: v, cartOpen: v ? false : get().cartOpen }),
  setMobileMenuOpen: (v) => set({ mobileMenuOpen: v }),
  inspect: (i) => set({ inspection: i }),
  toast: (text, tone = 'success') => {
    const id = toastSeq++;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, tone }] }));
    window.setTimeout(() => get().dismissToast(id), 3200);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  consumeGuide: () => {
    const g = get().pendingGuideProductId;
    if (g) set({ pendingGuideProductId: null });
    return g;
  },
  consumeIntro: () => {
    const v = get().pendingIntro;
    if (v) set({ pendingIntro: false });
    return v;
  },
}));

/** true when any overlay that should freeze 3D movement is open */
export const selectOverlayOpen = (s: UiState) => s.cartOpen || s.quoteOpen || !!s.inspection || s.mobileMenuOpen;
