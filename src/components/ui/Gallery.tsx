import { useState } from 'react';
import { type GalleryCategory, type GalleryItem, galleryItems } from '../../data/gallery';
import { useT } from '../../i18n';
import { GALLERY_WIDTHS, galleryView } from '../../services/renders';

const CATEGORIES: (GalleryCategory | 'all')[] = ['all', 'depot', 'wood', 'construction', 'agriculture', 'greenhouse', 'delivery'];
const COLUMNS: Record<number, string> = { 1: 'grid-cols-1', 2: 'grid-cols-1 sm:grid-cols-2' };

/** The business's photo, or a view of the 3D depot until there is one (labelled as such in the caption). */
function Picture({ item, sizes }: { item: GalleryItem; sizes: string }) {
  const { l } = useT();
  const view = item.src ? null : galleryView(item.id);
  const src = item.src ?? view?.large;
  if (!src) return null;
  return (
    <img
      src={src}
      srcSet={view ? `${view.small} ${GALLERY_WIDTHS[0]}w, ${view.large} ${GALLERY_WIDTHS[1]}w` : undefined}
      sizes={sizes}
      alt={l(item.caption)}
      loading="lazy"
      decoding="async"
      className="h-full w-full object-cover"
    />
  );
}

export function Gallery() {
  const { t, l } = useT();
  const [cat, setCat] = useState<GalleryCategory | 'all'>('all');
  const items = galleryItems.filter((g) => cat === 'all' || g.category === cat);
  return (
    <div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('home.gallery')}>
        {CATEGORIES.map((c) => (
          <button key={c} type="button" aria-pressed={cat === c} onClick={() => setCat(c)} className={`h-11 border px-3 text-xs font-bold uppercase tracking-wider sm:h-9 ${cat === c ? 'border-[#1c130d] bg-[#1c130d] text-[#f6f1e7]' : 'border-[#3a2618]/20 hover:bg-[#ecdfc8]'}`}>
            {t(`gallery.${c}` as 'gallery.all')}
          </button>
        ))}
      </div>
      <div className={`mt-4 grid gap-2 ${COLUMNS[items.length] ?? 'grid-cols-2 md:grid-cols-3'}`}>
        {items.map((g, i) => {
          const lead = cat === 'all' && i === 0;
          const alone = items.length === 1;
          return (
            <figure key={g.id} className={`group relative overflow-hidden bg-[#2a1c12] ${lead ? 'col-span-2 md:row-span-2' : ''}`}>
              <div className={`h-full w-full transition duration-700 group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100 ${alone ? 'aspect-[4/3] sm:aspect-[2/1]' : 'aspect-[4/3]'}`}>
                <Picture item={g} sizes={alone ? '100vw' : lead ? '(min-width: 768px) 66vw, 100vw' : '(min-width: 768px) 33vw, 50vw'} />
              </div>
              <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/45 to-transparent p-3 pt-12 text-white">
                <span className={lead || alone ? 'font-display text-2xl font-bold uppercase leading-none' : 'block text-sm font-semibold leading-tight'}>{l(g.caption)}</span>
                {!g.src && <span className="mt-1 block text-[11px] leading-snug text-white/80">{t('gallery.demo')}</span>}
              </figcaption>
            </figure>
          );
        })}
      </div>
      {items.some((g) => !g.src) && <p className="mt-3 text-xs text-[#5d4632]">{t('gallery.demoNote')}</p>}
    </div>
  );
}
