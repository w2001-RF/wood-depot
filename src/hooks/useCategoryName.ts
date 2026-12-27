import { useCallback } from 'react';
import { useT } from '../i18n';
import { useCatalogStore } from '../stores/catalogStore';
import type { CategoryId } from '../types';

/** Category names as set by the depot owner. */
export function useCategoryName() {
  const { l } = useT();
  const categories = useCatalogStore((s) => s.categories);
  return useCallback((id: CategoryId) => l(categories.find((c) => c.id === id)?.name ?? { fr: id, ar: id }), [categories, l]);
}
