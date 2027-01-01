import type { AnchorHTMLAttributes } from 'react';
import { hrefFor } from '../../services/routes';
import { useUiStore } from '../../stores/uiStore';
import type { Route } from '../../types';

interface Props extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: Route;
  slug?: string;
  /** play the entrance of the 3D depot */
  intro?: boolean;
  guideProductId?: string;
}

/** A real link (new tab, copy, search engines) that changes page without reloading. */
export function Link({ to, slug, intro, guideProductId, onClick, ...rest }: Props) {
  const navigate = useUiStore((s) => s.navigate);
  return (
    <a
      href={hrefFor(to, slug)}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        navigate(to, { slug, intro, guideProductId });
      }}
      {...rest}
    />
  );
}
