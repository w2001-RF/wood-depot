-- Catalogue, business settings and administrators.
-- Column names match src/services/catalogRepository.ts.

create table public.admin_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
comment on table public.admin_profiles is 'Who may manage the site. Filled from the Supabase dashboard only, never through the API.';

-- security definer: the check must read admin_profiles whatever the caller may see
create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_profiles where user_id = (select auth.uid()));
$$;

create table public.categories (
  -- fixed list: each category is a zone of the 3D depot
  id text primary key check (id in ('construction', 'agriculture', 'greenhouse', 'seasonal')),
  name_fr text not null check (name_fr <> ''),
  name_ar text,
  sort_order int not null default 0
);

insert into public.categories (id, name_fr, name_ar, sort_order) values
  ('construction', 'Construction', 'البناء', 1),
  ('agriculture', 'Agriculture', 'الفلاحة', 2),
  ('greenhouse', 'Serres', 'البيوت البلاستيكية', 3),
  ('seasonal', 'Saisonnier', 'موسمي', 4);

create table public.products (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  reference text unique,                   -- the depot's own article code
  category text not null references public.categories (id),
  name_fr text not null check (name_fr <> ''),
  name_ar text,
  description_fr text,
  description_ar text,
  dimensions jsonb not null default '{}',  -- { lengthM, widthCm, thicknessCm, diameterCm, weightKg }
  unit text not null default 'piece' check (unit in ('piece', 'bag', 'kg')),
  price numeric(12, 2) check (price > 0),  -- MAD per unit
  price_type text not null default 'on_quote' check (price_type in ('fixed', 'indicative', 'on_quote')),
  stock int check (stock >= 0),            -- null = not tracked
  availability text not null default 'in_stock' check (availability in ('in_stock', 'limited', 'on_order', 'seasonal')),
  images text[] not null default '{}',     -- the first one is the main photo
  model3d_url text,
  usage text[] not null default '{}',
  featured boolean not null default false,
  seasonal boolean not null default false,
  shape text not null default 'board' check (shape in ('board', 'round', 'bag', 'bulk')),
  wood_tone text not null default 'pine' check (wood_tone in ('pine', 'fir', 'eucalyptus', 'charcoal')),
  active boolean not null default true,
  sort_order int not null default 0,
  updated_at timestamptz not null default now(),
  constraint published_price_needs_a_value check (price_type = 'on_quote' or price is not null),
  constraint empty_stock_is_not_in_stock check (stock is distinct from 0 or availability not in ('in_stock', 'limited'))
);

create table public.business_settings (
  id int primary key default 1 check (id = 1),
  business_name text not null check (business_name <> ''),
  phone text,
  whatsapp text check (whatsapp ~ '^[0-9]{9,15}$'),  -- digits only, international format
  address_fr text,
  address_ar text,
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  opening_hours jsonb,                     -- [{ "days": { "fr", "ar" }, "hours": "08:00 – 18:00" }]
  logo_url text,
  cover_image_url text,
  seasonal_mode boolean not null default false,
  updated_at timestamptz not null default now()
);

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- The 3D plan, the configurator and past quotes all refer to a product by its id.
create function public.keep_product_id() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.id is distinct from old.id then
    raise exception 'product_id_is_permanent';
  end if;
  return new;
end $$;

create trigger products_touch before update on public.products for each row execute function public.touch_updated_at();
create trigger products_keep_id before update on public.products for each row execute function public.keep_product_id();
create trigger settings_touch before update on public.business_settings for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- access
alter table public.admin_profiles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.business_settings enable row level security;

-- Supabase may grant everything by default: start from nothing, then open what is needed.
revoke all on public.admin_profiles, public.categories, public.products, public.business_settings from anon, authenticated;
grant select on public.categories, public.products, public.business_settings to anon, authenticated;
grant select on public.admin_profiles to authenticated;
-- no delete on products: withdraw them with active = false, past quotes still refer to them
grant insert, update on public.products, public.business_settings to authenticated;
grant update on public.categories to authenticated;

create policy "own profile" on public.admin_profiles for select to authenticated using (user_id = (select auth.uid()));

create policy "public read" on public.categories for select to anon, authenticated using (true);
create policy "admin update" on public.categories for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "public read active" on public.products for select to anon, authenticated using (active);
create policy "admin read all" on public.products for select to authenticated using ((select public.is_admin()));
create policy "admin insert" on public.products for insert to authenticated with check ((select public.is_admin()));
create policy "admin update" on public.products for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "public read" on public.business_settings for select to anon, authenticated using (true);
create policy "admin insert" on public.business_settings for insert to authenticated with check ((select public.is_admin()));
create policy "admin update" on public.business_settings for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
