-- Quote requests. Visitors never write here directly: the `submit-quote` Edge
-- Function validates the request, then calls submit_quote() with the service role.

create table public.quote_requests (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  request_key uuid not null unique,        -- chosen by the browser: sending again never creates a duplicate
  status text not null default 'new' check (status in ('new', 'in_progress', 'quoted', 'accepted', 'refused')),
  customer_name text not null check (char_length(customer_name) between 2 and 120),
  phone text not null check (char_length(phone) <= 30),
  city text not null check (char_length(city) between 2 and 120),
  delivery_required boolean not null,
  delivery_zone text check (char_length(delivery_zone) <= 200),
  contact_method text not null check (contact_method in ('whatsapp', 'phone')),
  project_type text not null check (project_type in ('construction', 'greenhouse', 'formwork', 'agriculture', 'charcoal', 'other')),
  message text check (char_length(message) <= 2000),
  language text not null check (language in ('fr', 'ar')),
  consent_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index quote_requests_by_date on public.quote_requests (created_at desc);

-- Name, unit and price are copied: a later change of the catalogue must not rewrite an old request.
create table public.quote_request_items (
  quote_id uuid not null references public.quote_requests (id) on delete cascade,
  product_id text not null references public.products (id),
  name_fr text not null,
  dimensions jsonb not null,
  unit text not null,
  quantity int not null check (quantity between 1 and 9999),
  price numeric(12, 2),
  price_type text not null,
  primary key (quote_id, product_id)
);
create index quote_request_items_by_product on public.quote_request_items (product_id);

-- One row per call, kept for a day, to slow down abuse. The address is stored hashed.
create table public.quote_attempts (
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index quote_attempts_lookup on public.quote_attempts (ip_hash, created_at);

create trigger quotes_touch before update on public.quote_requests for each row execute function public.touch_updated_at();

alter table public.quote_requests enable row level security;
alter table public.quote_request_items enable row level security;
alter table public.quote_attempts enable row level security;

revoke all on public.quote_requests, public.quote_request_items, public.quote_attempts from anon, authenticated;
grant select on public.quote_requests, public.quote_request_items to authenticated;
-- an administrator follows a request up; what the customer wrote stays as it was sent
grant update (status) on public.quote_requests to authenticated;

create policy "admin read" on public.quote_requests for select to authenticated using ((select public.is_admin()));
create policy "admin update" on public.quote_requests for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin read" on public.quote_request_items for select to authenticated using ((select public.is_admin()));

/**
 * Stores a request and its lines in one transaction and returns its reference.
 * The same request_key updates the same request while nobody has handled it yet.
 * Raises: rate_limited, unknown_product, quote_locked.
 */
create function public.submit_quote(payload jsonb, caller_hash text) returns text
language plpgsql set search_path = '' as $$
declare
  key uuid := (payload ->> 'requestKey')::uuid;
  quote public.quote_requests;
  wanted int;
  copied int;
begin
  -- two calls from the same visitor (double click, two tabs) wait for each other
  perform pg_advisory_xact_lock(hashtextextended(caller_hash, 0));
  perform pg_advisory_xact_lock(hashtextextended(key::text, 1));

  delete from public.quote_attempts where created_at < now() - interval '1 day';
  if (select count(*) from public.quote_attempts a where a.ip_hash = caller_hash and a.created_at > now() - interval '10 minutes') >= 10
     or (select count(*) from public.quote_attempts a where a.ip_hash = caller_hash) >= 40 then
    raise exception 'rate_limited';
  end if;
  insert into public.quote_attempts (ip_hash) values (caller_hash);

  select * into quote from public.quote_requests q where q.request_key = key;
  if found then
    if quote.status <> 'new' then
      raise exception 'quote_locked';
    end if;
    delete from public.quote_request_items where quote_id = quote.id;
  else
    quote.id := gen_random_uuid();
    loop
      quote.reference := 'DV-' || to_char(now() at time zone 'Africa/Casablanca', 'YYMMDD') || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 6));
      exit when not exists (select 1 from public.quote_requests q where q.reference = quote.reference);
    end loop;
  end if;

  insert into public.quote_requests (id, reference, request_key, customer_name, phone, city, delivery_required, delivery_zone, contact_method, project_type, message, language, consent_at)
  values (quote.id, quote.reference, key, payload ->> 'customerName', payload ->> 'phone', payload ->> 'city', (payload ->> 'deliveryRequired')::boolean,
          payload ->> 'deliveryZone', payload ->> 'contactMethod', payload ->> 'projectType', payload ->> 'message', payload ->> 'language', now())
  on conflict (request_key) do update set
    customer_name = excluded.customer_name, phone = excluded.phone, city = excluded.city, delivery_required = excluded.delivery_required,
    delivery_zone = excluded.delivery_zone, contact_method = excluded.contact_method, project_type = excluded.project_type,
    message = excluded.message, language = excluded.language, consent_at = excluded.consent_at;

  -- only ids and quantities come from the browser; everything else is read here
  with lines as (
    select i ->> 'productId' as product_id, sum((i ->> 'quantity')::int) as quantity
    from jsonb_array_elements(payload -> 'items') i
    group by 1
  ), inserted as (
    insert into public.quote_request_items (quote_id, product_id, name_fr, dimensions, unit, quantity, price, price_type)
    select quote.id, p.id, p.name_fr, p.dimensions, p.unit, l.quantity, p.price, p.price_type
    from lines l join public.products p on p.id = l.product_id and p.active
    returning 1
  )
  select (select count(*) from lines), (select count(*) from inserted) into wanted, copied;
  if copied < wanted then
    raise exception 'unknown_product';
  end if;
  return quote.reference;
end $$;

revoke execute on function public.submit_quote(jsonb, text) from public, anon, authenticated;
grant execute on function public.submit_quote(jsonb, text) to service_role;
grant select, insert, update, delete on public.quote_requests, public.quote_request_items, public.quote_attempts to service_role;
grant select on public.products to service_role;
