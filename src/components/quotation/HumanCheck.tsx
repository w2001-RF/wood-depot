import { useEffect, useRef } from 'react';
import { appConfig } from '../../config/env';
import { loadTurnstile, type TokenBox } from '../../services/humanCheck';
import type { Lang } from '../../types';

/** Anti-spam widget. Stays invisible unless Cloudflare needs a click from the visitor. */
export function HumanCheck({ box, lang }: { box: TokenBox; lang: Lang }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let widget: string | null = null;
    let gone = false;
    loadTurnstile()
      .then((api) => {
        if (gone || !ref.current || !appConfig.turnstileSiteKey) return;
        widget = api.render(ref.current, {
          sitekey: appConfig.turnstileSiteKey,
          language: lang,
          appearance: 'interaction-only',
          callback: (t: string) => box.put(t),
          'expired-callback': () => box.put(null),
        });
        box.onReset(() => widget && api.reset(widget));
      })
      .catch(() => console.warn('[quote] anti-spam check unavailable, WhatsApp still works'));
    return () => {
      gone = true;
      box.onReset(null);
      box.put(null);
      if (widget) void loadTurnstile().then((api) => widget && api.remove(widget));
    };
  }, [box, lang]);
  return <div ref={ref} />;
}
