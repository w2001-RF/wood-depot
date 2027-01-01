import { useCallback } from 'react';
import { useT } from '../i18n';
import { useCartStore } from '../stores/cartStore';
import { useUiStore } from '../stores/uiStore';
import type { Product } from '../types';

/** One click, one unit (25 kg for what is sold by weight). */
export function useQuickAdd() {
  const { t, l } = useT();
  const add = useCartStore((s) => s.add);
  const toast = useUiStore((s) => s.toast);
  return useCallback(
    (p: Product) => {
      const qty = p.unit === 'kg' ? 25 : 1;
      add(p.id, qty);
      toast(t('product.added', { qty, name: l(p.name) }));
    },
    [add, toast, t, l],
  );
}
