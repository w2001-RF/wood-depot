-- Product photos: anyone can view them, only an administrator can add or remove them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-photos', 'product-photos', true, 2097152, array['image/webp', 'image/jpeg']);

create policy "admin reads product photos" on storage.objects for select to authenticated
  using (bucket_id = 'product-photos' and (select public.is_admin()));
create policy "admin adds product photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'product-photos' and (select public.is_admin()));
create policy "admin removes product photos" on storage.objects for delete to authenticated
  using (bucket_id = 'product-photos' and (select public.is_admin()));
