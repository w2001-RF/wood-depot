import { useT } from '../../i18n';
import type { Product } from '../../types';
import { formatPrice } from '../../utils/format';

/** The only place that decides how a price is shown. */
export function Price({ product, className }: { product: Product; className?: string }) {
  const { lang } = useT();
  return <span className={className}>{formatPrice(product, lang)}</span>;
}
