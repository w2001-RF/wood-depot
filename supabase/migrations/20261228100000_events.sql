-- How often products are viewed, added and asked for. Daily totals only: nothing about the visitor.

create table public.daily_counts (
  day date not null,
  event text not null check (event in ('product_view', 'cart_add', 'quote_start', 'quote_sent', 'whatsapp_click')),
  product_id text not null default '',     -- empty for events that are not about one product
  total int not null default 0,
  primary key (day, event, product_id)
);

alter table public.daily_counts enable row level security;
revoke all on public.daily_counts from anon, authenticated;
grant select on public.daily_counts to authenticated;
create policy "admin read" on public.daily_counts for select to authenticated using ((select public.is_admin()));

-- Anyone may call it, so it can only add one to a known counter: the table cannot be filled with junk.
create function public.track_event(p_event text, p_product text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  about_product constant boolean := p_event in ('product_view', 'cart_add');
begin
  if p_event is null or p_event not in ('product_view', 'cart_add', 'quote_start', 'quote_sent', 'whatsapp_click') then
    return;
  end if;
  if about_product and not exists (select 1 from public.products where id = p_product and active) then
    return;
  end if;
  insert into public.daily_counts as c (day, event, product_id, total)
  values ((now() at time zone 'Africa/Casablanca')::date, p_event, case when about_product then p_product else '' end, 1)
  on conflict (day, event, product_id) do update set total = c.total + 1;
end $$;

revoke execute on function public.track_event(text, text) from public;
grant execute on function public.track_event(text, text) to anon, authenticated;
