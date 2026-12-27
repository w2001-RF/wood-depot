const WAIT_MS = 8_000;

/**
 * Hands Turnstile tokens to the form. A token works once and may arrive after
 * the visitor pressed the button, so `take` waits a little for it.
 */
export function createTokenBox() {
  let token: string | null = null;
  let waiting: ((t: string) => void) | null = null;
  let reset: (() => void) | null = null;
  const used = (t: string) => {
    token = null;
    reset?.(); // prepares the next one, in case the request is sent again
    return t;
  };
  return {
    put(t: string | null) {
      if (t && waiting) waiting(t);
      else token = t;
    },
    onReset(fn: (() => void) | null) {
      reset = fn;
    },
    take(waitMs = WAIT_MS): Promise<string | null> {
      if (token) return Promise.resolve(used(token));
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          waiting = null;
          resolve(null);
        }, waitMs);
        waiting = (t) => {
          clearTimeout(timer);
          waiting = null;
          resolve(used(t));
        };
      });
    },
  };
}

export type TokenBox = ReturnType<typeof createTokenBox>;

export interface TurnstileApi {
  render(el: HTMLElement, options: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
}

let loading: Promise<TurnstileApi> | null = null;

/** Loads Cloudflare Turnstile once, and only when a quote form needs it. */
export function loadTurnstile(): Promise<TurnstileApi> {
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () => resolve((window as unknown as { turnstile: TurnstileApi }).turnstile);
    s.onerror = () => {
      loading = null;
      s.remove();
      reject(new Error('turnstile'));
    };
    document.head.append(s);
  });
  return loading;
}
