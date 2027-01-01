import { type ReactElement, useState } from 'react';
import type { Product } from '../../types';
import { TONES } from '../../config/woodTones';
import { RENDER_WIDTHS, rendersOf } from '../../services/renders';

/**
 * Product picture, best source first: the business's own photo, then a studio
 * render of the 3D pile (services/renders.ts), then a drawing for sizes that were
 * never rendered. All follow the product's real section, so cards are honest
 * about what you get.
 */
export function ProductIllustration({ product, className = '', alt = '', eager = false }: { product: Product; className?: string; alt?: string; eager?: boolean }) {
  const [broken, setBroken] = useState(false);
  const [noRender, setNoRender] = useState(false);
  const render = noRender ? null : rendersOf(product);
  if (product.image && !broken)
    return <img src={product.image} alt={alt} loading={eager ? 'eager' : 'lazy'} onError={() => setBroken(true)} className={`h-full w-full object-cover ${className}`} />;
  if (render)
    return (
      <img
        src={render.small}
        srcSet={`${render.small} ${RENDER_WIDTHS[0]}w, ${render.large} ${RENDER_WIDTHS[1]}w`}
        sizes={eager ? '(min-width: 1024px) 50vw, 100vw' : '(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw'}
        width={480}
        height={320}
        alt={alt}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        onError={() => setNoRender(true)}
        className={`wd-product-bg h-full w-full object-contain ${className}`}
      />
    );
  const id = `g-${product.id}`;
  return (
    <svg viewBox="0 0 240 160" className={`h-full w-full ${className}`} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f1e9d8" />
          <stop offset="1" stopColor="#e0d1b5" />
        </linearGradient>
        <radialGradient id={`${id}-shadow`}>
          <stop offset="0" stopColor="#3a2618" stopOpacity="0.32" />
          <stop offset="1" stopColor="#3a2618" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="240" height="160" fill={`url(#${id}-bg)`} />
      <ellipse cx="120" cy="136" rx="104" ry="11" fill={`url(#${id}-shadow)`} />
      {product.shape === 'board' && <Boards product={product} id={id} />}
      {product.shape === 'round' && <Poles product={product} id={id} />}
      {product.shape === 'bag' && <Bags product={product} id={id} />}
      {product.shape === 'bulk' && <Pile id={id} />}
    </svg>
  );
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * A strapped pack seen from a corner: end-grain face in front (one square per
 * board, drawn at the real section ratio), side and top running back in
 * oblique projection. One clean block, no loose parts.
 */
function Boards({ product, id }: { product: Product; id: string }) {
  const tone = TONES[product.woodTone];
  const w = product.dimensions.widthCm ?? 10;
  const t = product.dimensions.thicknessCm ?? 5;
  const cols = clamp(Math.round(110 / w), 3, 7);
  const rows = clamp(Math.round(115 / t), 3, 8);
  // fit the front face in 112 × 70 while keeping the real w : t ratio
  const k = Math.min(112 / (cols * w), 70 / (rows * t));
  const bw = w * k;
  const bt = t * k;
  const W = cols * bw;
  const H = rows * bt;
  const len = product.dimensions.lengthM ?? 4;
  const dx = 40 + len * 8; // depth of the pack on screen
  const dy = -(10 + len * 4);
  const x0 = (240 - (W + dx)) / 2;
  const y0 = 128 - H;
  const grainTop: ReactElement[] = [];
  for (let c = 0; c < cols; c++) {
    for (let g = 1; g <= 2; g++) {
      const f = g / 3;
      const sx = x0 + c * bw + bw * f;
      grainTop.push(<line key={`t${c}${g}`} x1={sx} y1={y0} x2={sx + dx} y2={y0 + dy} stroke={tone.dark} strokeOpacity="0.2" strokeWidth="0.6" />);
    }
  }
  const grainSide: ReactElement[] = [];
  for (let r = 0; r < rows; r++) {
    for (let g = 1; g <= 2; g++) {
      const sy = y0 + r * bt + (bt * g) / 3;
      grainSide.push(<line key={`s${r}${g}`} x1={x0 + W} y1={sy} x2={x0 + W + dx} y2={sy + dy} stroke={tone.dark} strokeOpacity="0.22" strokeWidth="0.6" />);
    }
  }
  const ends: ReactElement[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = x0 + c * bw;
      const y = y0 + r * bt;
      const cx = x + bw * (0.35 + ((r * 3 + c * 5) % 4) * 0.1);
      const cy = y + bt * (0.4 + ((r * 7 + c) % 3) * 0.1);
      ends.push(
        <g key={`e${r}-${c}`}>
          <rect x={x} y={y} width={bw} height={bt} fill={(r + c) % 2 ? tone.light : '#ead2a8'} stroke={tone.dark} strokeOpacity="0.55" strokeWidth="0.6" />
          <ellipse cx={cx} cy={cy} rx={Math.max(1, bw * 0.28)} ry={Math.max(0.8, bt * 0.26)} fill="none" stroke={tone.ring} strokeOpacity="0.55" strokeWidth="0.6" />
          <ellipse cx={cx} cy={cy} rx={Math.max(0.6, bw * 0.12)} ry={Math.max(0.5, bt * 0.11)} fill="none" stroke={tone.ring} strokeOpacity="0.5" strokeWidth="0.5" />
        </g>,
      );
    }
  const strapAt = (f: number) => {
    const sx = x0 + dx * f;
    const sy = y0 + dy * f;
    return (
      <g key={f}>
        <line x1={sx} y1={sy} x2={sx + W} y2={sy} stroke="#1d2a33" strokeWidth="1.8" />
        <line x1={sx + W} y1={sy} x2={sx + W} y2={sy + H} stroke="#1d2a33" strokeWidth="1.8" />
      </g>
    );
  };
  // top face is drawn first (back), then the long side, then the end-grain front
  return (
    <g>
      <polygon points={`${x0},${y0} ${x0 + dx},${y0 + dy} ${x0 + W + dx},${y0 + dy} ${x0 + W},${y0}`} fill={tone.light} stroke={tone.dark} strokeOpacity="0.5" strokeWidth="0.6" />
      {grainTop}
      <polygon points={`${x0 + W},${y0} ${x0 + W + dx},${y0 + dy} ${x0 + W + dx},${y0 + H + dy} ${x0 + W},${y0 + H}`} fill={tone.base} stroke={tone.dark} strokeOpacity="0.5" strokeWidth="0.6" />
      <polygon points={`${x0 + W},${y0} ${x0 + W + dx},${y0 + dy} ${x0 + W + dx},${y0 + H + dy} ${x0 + W},${y0 + H}`} fill={`url(#${id}-sidefade)`} />
      {grainSide}
      {Array.from({ length: rows - 1 }, (_, r) => (
        <line key={`sep${r}`} x1={x0 + W} y1={y0 + (r + 1) * bt} x2={x0 + W + dx} y2={y0 + (r + 1) * bt + dy} stroke={tone.dark} strokeOpacity="0.55" strokeWidth="0.7" />
      ))}
      {strapAt(0.28)}
      {strapAt(0.72)}
      {ends}
      {/* bearers under the pack */}
      <rect x={x0 + 4} y={128} width={W - 8} height="5" fill="#8a6a45" />
      <defs>
        <linearGradient id={`${id}-sidefade`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity="0.2" />
          <stop offset="1" stopColor="#000" stopOpacity="0.02" />
        </linearGradient>
      </defs>
    </g>
  );
}

/** Round poles stacked in a pyramid, end rings facing the viewer, bodies running back and up. */
function Poles({ product, id }: { product: Product; id: string }) {
  const tone = TONES[product.woodTone];
  const d = clamp((product.dimensions.diameterCm ?? 10) * 1.5, 12, 22);
  const out: ReactElement[] = [];
  const rows = 3;
  const startX = 120 - (4 * d) / 2 - 22;
  for (let row = rows - 1; row >= 0; row--)
    for (let c = 0; c < 4 - row; c++) {
      const cx = startX + c * d + row * (d / 2) + d / 2;
      const cy = 126 - d / 2 - row * d * 0.86;
      const k = `${row}-${c}`;
      out.push(
        <g key={k}>
          <path d={`M${cx},${cy - d / 2} L${cx + 120},${cy - d / 2 - 34} L${cx + 120},${cy + d / 2 - 34} L${cx},${cy + d / 2} Z`} fill={`url(#${id}-pole)`} stroke={tone.dark} strokeOpacity="0.5" strokeWidth="0.6" />
          <path d={`M${cx},${cy - d * 0.15} L${cx + 120},${cy - d * 0.15 - 34}`} stroke={tone.dark} strokeOpacity="0.25" strokeWidth="0.8" />
          <circle cx={cx} cy={cy} r={d / 2} fill="#e8cf9f" stroke="#5c3a1c" strokeOpacity="0.7" strokeWidth="0.9" />
          <circle cx={cx} cy={cy} r={d * 0.36} fill="none" stroke={tone.ring} strokeOpacity="0.55" strokeWidth="0.7" />
          <circle cx={cx} cy={cy} r={d * 0.2} fill="none" stroke={tone.ring} strokeOpacity="0.6" strokeWidth="0.7" />
          <circle cx={cx} cy={cy} r={d * 0.05} fill={tone.dark} fillOpacity="0.6" />
        </g>,
      );
    }
  return (
    <g>
      <defs>
        <linearGradient id={`${id}-pole`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={tone.light} />
          <stop offset="0.45" stopColor={tone.base} />
          <stop offset="1" stopColor={tone.dark} />
        </linearGradient>
      </defs>
      {out}
    </g>
  );
}

/** Charcoal sacks on a pallet, front view, weight printed on each label. */
function Bags({ product, id }: { product: Product; id: string }) {
  const big = (product.dimensions.weightKg ?? 0) > 6;
  const bw = big ? 62 : 48;
  const bh = big ? 27 : 21;
  const perRow = big ? 2 : 3;
  const layers = big ? 4 : 5;
  const total = perRow * bw + (perRow - 1) * 3;
  const x0 = (240 - total) / 2;
  const base = 118;
  const bags: ReactElement[] = [];
  for (let r = 0; r < layers; r++)
    for (let c = 0; c < perRow; c++) {
      const x = x0 + c * (bw + 3) + (r % 2 ? 4 : 0) - 2;
      const y = base - (r + 1) * (bh + 1);
      bags.push(
        <g key={`${r}${c}`} transform={`translate(${x} ${y})`}>
          <rect width={bw} height={bh} rx={bh * 0.3} fill={`url(#${id}-sack)`} stroke="#9c8c6c" strokeWidth="0.8" />
          {/* pinched corners and top stitching */}
          <path d={`M${bw * 0.08},${bh * 0.2} L${bw * 0.92},${bh * 0.2}`} stroke="#8a7a5c" strokeWidth="0.7" strokeDasharray="2 1.6" />
          <rect x={bw * 0.1} y={bh * 0.3} width={bw * 0.8} height={bh * 0.44} fill="#1f3a2e" />
          <text x={bw / 2} y={bh * 0.55} textAnchor="middle" dominantBaseline="middle" fontFamily="Big Shoulders Display, Impact, sans-serif" fontWeight="900" fontSize={bh * 0.32} fill="#f6f1e7" letterSpacing="0.5">
            {product.dimensions.weightKg} KG
          </text>
        </g>,
      );
    }
  return (
    <g>
      <defs>
        <linearGradient id={`${id}-sack`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f3ecdb" />
          <stop offset="1" stopColor="#d9cfb7" />
        </linearGradient>
      </defs>
      {/* pallet: three blocks under two deck boards */}
      <rect x={x0 - 6} y={base} width={total + 12} height="5" fill="#b89d6c" stroke="#8d7240" strokeWidth="0.6" />
      {[0, 0.5, 1].map((f) => (
        <rect key={f} x={x0 - 4 + f * (total + 4) - (f === 1 ? 7 : 0)} y={base + 5} width="7" height="7" fill="#9c8250" />
      ))}
      {bags}
    </g>
  );
}

/** Loose charcoal heap with lit lumps. */
function Pile({ id }: { id: string }) {
  return (
    <g>
      <defs>
        <radialGradient id={`${id}-heap`} cx="0.4" cy="0.25" r="0.9">
          <stop offset="0" stopColor="#4a423d" />
          <stop offset="1" stopColor="#1b1816" />
        </radialGradient>
      </defs>
      <path d="M32 130 Q70 74 120 60 Q170 72 208 130 Z" fill={`url(#${id}-heap)`} />
      {Array.from({ length: 46 }, (_, i) => {
        const x = 46 + ((i * 53) % 148);
        const inside = 1 - Math.abs(x - 120) / 80;
        const y = 126 - ((i * 29) % 58) * Math.max(0.1, inside);
        const r = 2 + (i % 4);
        return (
          <g key={i}>
            <ellipse cx={x} cy={y} rx={r} ry={r * 0.75} fill={i % 3 ? '#3a332f' : '#161412'} />
            <ellipse cx={x - r * 0.3} cy={y - r * 0.35} rx={r * 0.4} ry={r * 0.22} fill="#8b7f77" fillOpacity="0.5" />
          </g>
        );
      })}
    </g>
  );
}
