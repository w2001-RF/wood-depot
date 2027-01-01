# Wood Depot — Sidi Yahya El Gharb

An interactive SPA where the 3D depot **is** the catalogue: visitors walk through a
procedural timber yard, inspect real-scale products, build a cart and send a quote
request on WhatsApp. A classic catalogue, plan view and configurator give the same
products without 3D.

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # layout, collision, navigation, quote & configurator tests
npm run build        # typecheck + production build + one HTML page per address (dist/)
npm run build:single # one self-contained index.html (dist-single/)
```

## Configuration (`.env`, see `.env.example`)

| Variable | Purpose |
| --- | --- |
| `VITE_WHATSAPP_NUMBER` | Depot number, digits only (`2126…`). Empty = demo: WhatsApp opens its contact picker. |
| `VITE_BUSINESS_NAME`, `VITE_BUSINESS_PHONE` | Real identity. Empty = "Wood Depot" flagged as demo. |
| `VITE_SITE_URL` | Public address: canonical links, link previews, `sitemap.xml`. Empty = the GitHub Pages address. Must be right, or search engines are sent elsewhere. |
| `VITE_LATITUDE`, `VITE_LONGITUDE` | Exact coordinates. Empty = map shows a search link; nothing is guessed. |
| `VITE_SEASONAL_MODE` | `true` shows the Eid charcoal campaign in the depot banner. |
| `VITE_DATA_SOURCE` | `mock` (default, demo catalogue) or `supabase` (real data, see below). |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Required with `supabase`. The anon key is public by design. |
| `VITE_TURNSTILE_SITE_KEY` | Required with `supabase`: anti-spam of the quote form. |

On GitHub Pages, set the same names in Settings → Secrets and variables → Actions → Variables.

QA only: `?quality=high|medium|low` forces a quality level; `?debug` exposes
`window.__wd` (stores, player runtime, `setPose`).

## Database (Supabase)

With `VITE_DATA_SOURCE=supabase` the demo catalogue is never shown: visitors see a
loading, empty or error message until real products arrive.

1. Create the tables, security rules and quote storage: `supabase link`, then `supabase db push`
   (files in `supabase/migrations`).
2. Create a Cloudflare Turnstile widget for the site, then set the secrets of the quote function:
   `supabase secrets set TURNSTILE_SECRET_KEY=… IP_HASH_SALT=<long random text> ALLOWED_ORIGINS=https://<site>`
   (origins only, comma-separated, no path), and run `supabase functions deploy submit-quote`.
3. In the dashboard (Authentication), turn public sign-ups off, create the owner's account, then
   run `insert into admin_profiles (user_id) values ('<account id>');` in the SQL editor.
4. Fill in the settings and products from `/admin`. A price is shown only when `price_type` is `fixed` or
   `indicative`. Withdraw a product with `active = false`; its id can never change.

Visitors can only read active products, categories and settings. Quote requests go through
`supabase/functions/submit-quote`, which checks them and copies names and prices from the
database. If it fails, the form says so and WhatsApp still works. `npm test` runs the real
migrations and security rules in an embedded PostgreSQL.

### Admin area (`/admin`)

For the owner, on phone or computer, in French or Arabic: quote requests (status, WhatsApp
reply), products, photos, settings and category names. No link on the site leads to it, and visitors never download its code
(`src/admin`). The database rules, not the interface, decide who can read or change data.

- **Photos** are reduced to 1600 px and WebP in the browser, then stored in the public
  `product-photos` bucket (2 MB maximum).
- **CSV import**: download the catalogue, edit it in Excel, import it back. Products are matched by
  `identifiant`, then `reference`; missing columns keep their value. Nothing is saved while a line
  has an error, and products absent from the file are left alone.
- **Forgotten password**: reset it from the Supabase dashboard; there is no reset page yet.

## Addresses and search engines

Pages have real addresses (`/catalogue`, `/catalogue/madrier`); old `#/…` links are redirected.
`npm run build` ends with `scripts/prerender.mjs`, which renders each page and each active product to
HTML (`src/prerender.tsx`), readable without JavaScript, with its own title, description, canonical
link, structured data and `sitemap.xml`. In the browser the application then takes over.

- **Host:** any static host that serves `x.html` for `/x` and `404.html` for the rest (GitHub Pages,
  Cloudflare Pages: build command `npm run build`, output `dist`). `404.html` also opens products
  created since the last build.
- **With a database**, the build reads the live catalogue and **fails if it cannot**, so the pages online stay
  as they are. Visitors always see live data; only the HTML read by search engines waits for the next
  build, every night in `deploy.yml`. GitHub pauses scheduled runs after 60 days without
  activity in the repository; run the workflow by hand to refresh at once.
- **Demo products** are marked `noindex` and left out of the sitemap and structured data.
- `robots.txt` only counts at the root of a domain: on `user.github.io/wood-depot/`, submit the
  sitemap in Google Search Console.
- Generated pages are in French; Arabic is shown in the browser and is not indexed separately.

## Measurement

Product views, additions to the cart, quotes started and sent, and WhatsApp clicks are counted per day in
`daily_counts` (totals only, nothing about the visitor). There is no screen for it yet; in the
Supabase SQL editor: `select event, product_id, sum(total) from daily_counts where day > current_date - 30 group by 1, 2 order by 3 desc;`

## Demo data

All 20 products, stock levels, gallery images and business details are **demo**.
No price is invented: every product is "Sur devis". Replace through the repository
layer (`src/services/catalogRepository.ts`) — the UI never imports data files for live data.

## How the depot is built

- `src/config/depotLayout.ts` — **the plan**. Zones, product placements, racks,
  greenhouse/trellis pieces, props and navigation waypoints. Rendering, collisions,
  interaction, minimap, guidance and the plan view all derive from it.
- `src/utils/depotWorld.ts` — colliders, interactables and pathfinding built from the plan.
- `src/components/3d/` — procedural textures (no downloads), instanced timber piles,
  `<InteractiveProduct />`, `<DepotZone />`, first-person controller, cinematic entrance,
  floor guidance, HUD, minimap, joystick, product viewer, plan-view fallback.

A product without a placement stays on sale in the catalogue, without "Me guider".
To add a product to the depot: add it to the data, then add a placement (and optionally
a rack) in `depotLayout.ts`. `npm test` fails if any product is not physically placed,
if a pile overlaps another, or if a pile cannot be reached on foot.

## Controls

Desktop: ZQSD / WASD or arrows to walk, Shift to run, drag to look, wheel to zoom,
E to examine. Mobile: floating joystick (push to the rim to run), swipe to look,
"Examiner" button. Without WebGL the depot opens as an interactive plan.

## Performance

Piles are instanced with 2 material groups (≈2 draw calls per pile); greenhouse and
trellis pieces are instanced yet individually selectable; roof, frames, racks and trees
are instanced. Low quality drops shadows, light shafts, particles and lamp lights;
an FPS monitor downgrades automatically once. Nothing that casts a shadow moves, so the shadow
map is drawn once (`FrozenShadows` in `DepotScene.tsx`): list there anything that changes the scene. Rendering pauses behind the product
inspector and when the home hero scrolls out of view.
