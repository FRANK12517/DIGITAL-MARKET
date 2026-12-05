-- Phase 4: product lifecycle, private image storage, and verified publishing.
create index if not exists products_shop_created_idx on public.products(shop_id, created_at desc);
create index if not exists products_status_created_idx on public.products(status, created_at desc);
alter table public.products
  add constraint products_name_length_check check (char_length(trim(name)) between 2 and 160),
  add constraint products_slug_format_check check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  add constraint products_description_length_check check (description is null or char_length(description) <= 5000),
  add constraint products_category_length_check check (category is null or char_length(category) <= 80);
alter table public.product_images
  add constraint product_images_alt_text_length_check check (alt_text is null or char_length(alt_text) <= 250),
  add constraint product_images_sort_order_check check (sort_order >= 0);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('product-images','product-images',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=false,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','image/webp'];

drop policy if exists product_image_objects_owner_insert on storage.objects;
create policy product_image_objects_owner_insert on storage.objects
for insert to authenticated with check (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1 from public.products p
    where p.id::text = (storage.foldername(name))[2]
      and p.trader_id = (select auth.uid())
  )
);
drop policy if exists product_image_objects_owner_read on storage.objects;
create policy product_image_objects_owner_read on storage.objects
for select to authenticated using (
  bucket_id = 'product-images'
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or exists (
      select 1 from public.products p
      where p.id::text = (storage.foldername(name))[2]
        and p.status = 'published'
        and public.has_active_trader_access(p.trader_id)
    )
  )
);
drop policy if exists product_image_objects_owner_delete on storage.objects;
create policy product_image_objects_owner_delete on storage.objects
for delete to authenticated using (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create or replace function public.submit_product_for_publication(p_product_id uuid,p_trader_id uuid)
returns public.product_status
language plpgsql security definer set search_path = ''
as $$
declare product_row public.products%rowtype; settings_row public.marketplace_billing_settings%rowtype;
begin
  select * into product_row from public.products where id=p_product_id for update;
  if not found or product_row.trader_id <> p_trader_id then raise exception 'Product not found for trader'; end if;
  if not public.has_active_trader_access(p_trader_id) then raise exception 'Active trader subscription required'; end if;
  select * into settings_row from public.marketplace_billing_settings where id=true;
  if not found then raise exception 'Marketplace settings unavailable'; end if;
  if settings_row.product_publish_fee_mode <> 'free' or settings_row.product_publish_fee_minor <> 0 then
    raise exception 'Product publishing payment is required';
  end if;
  if product_row.status not in ('draft','unpublished','rejected') then
    raise exception 'Product is not in a publishable state';
  end if;
  update public.products set
    status=case when settings_row.require_product_moderation then 'pending_approval'::public.product_status else 'published'::public.product_status end,
    published_at=case when settings_row.require_product_moderation then null else now() end,
    updated_at=now()
  where id=p_product_id returning status into product_row.status;
  return product_row.status;
end;
$$;
revoke all on function public.submit_product_for_publication(uuid,uuid) from public,anon,authenticated;
grant execute on function public.submit_product_for_publication(uuid,uuid) to service_role;

create or replace function public.apply_verified_product_publish_payment(
  p_payment_reference text,p_verified_amount_minor bigint,p_verified_currency text,p_product_id uuid,p_trader_id uuid
)
returns public.product_status
language plpgsql security definer set search_path = ''
as $$
declare payment_row public.payment_transactions%rowtype; product_row public.products%rowtype; settings_row public.marketplace_billing_settings%rowtype;
begin
  select * into payment_row from public.payment_transactions
  where provider_reference=p_payment_reference and purpose='product_publish' for update;
  if not found then raise exception 'Product publishing payment not found'; end if;
  if payment_row.product_id <> p_product_id or payment_row.trader_id <> p_trader_id then
    raise exception 'Payment does not belong to this product and trader';
  end if;
  if payment_row.expected_amount_minor <> p_verified_amount_minor
    or payment_row.amount_minor <> p_verified_amount_minor
    or payment_row.expected_currency <> upper(p_verified_currency)
    or payment_row.currency <> upper(p_verified_currency) then
    raise exception 'Verified payment amount or currency mismatch';
  end if;
  select * into product_row from public.products where id=p_product_id for update;
  if not found or product_row.trader_id <> p_trader_id then raise exception 'Product not found'; end if;
  if payment_row.status='success' then return product_row.status; end if;
  if not public.has_active_trader_access(p_trader_id) then raise exception 'Active trader subscription required'; end if;
  if product_row.status not in ('pending_payment','draft','unpublished','rejected') then
    raise exception 'Product is not awaiting publication payment';
  end if;
  select * into settings_row from public.marketplace_billing_settings where id=true;
  if not found or settings_row.product_publish_fee_mode <> 'per_product' then
    raise exception 'Product publishing fee configuration changed';
  end if;
  update public.payment_transactions set status='success',verified_at=now(),updated_at=now() where id=payment_row.id;
  update public.products set
    status=case when settings_row.require_product_moderation then 'pending_approval'::public.product_status else 'published'::public.product_status end,
    published_at=case when settings_row.require_product_moderation then null else now() end,
    updated_at=now()
  where id=p_product_id returning status into product_row.status;
  return product_row.status;
end;
$$;
revoke all on function public.apply_verified_product_publish_payment(text,bigint,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.apply_verified_product_publish_payment(text,bigint,text,uuid,uuid) to service_role;

-- Moderation decisions and their audit records commit atomically.
create or replace function public.admin_moderate_product(p_actor uuid,p_product_id uuid,p_decision text)
returns public.product_status
language plpgsql security definer set search_path = ''
as $$
declare product_row public.products%rowtype; next_status public.product_status;
begin
  if not exists(select 1 from public.profiles where id=p_actor and role='super_admin') then
    raise exception 'Super Admin role required';
  end if;
  if p_decision not in ('approve','reject') then raise exception 'Invalid moderation decision'; end if;
  select * into product_row from public.products where id=p_product_id for update;
  if not found or product_row.status <> 'pending_approval' then raise exception 'Product is not awaiting approval'; end if;
  next_status := case when p_decision='approve' then 'published'::public.product_status else 'rejected'::public.product_status end;
  update public.products set status=next_status,published_at=case when next_status='published' then now() else null end,updated_at=now()
  where id=p_product_id;
  insert into public.admin_audit_logs(actor_id,action,target_type,target_id,before_data,after_data)
  values(p_actor,case when p_decision='approve' then 'product.approved' else 'product.rejected' end,
    'product',p_product_id::text,jsonb_build_object('status',product_row.status),jsonb_build_object('status',next_status));
  return next_status;
end;
$$;
revoke all on function public.admin_moderate_product(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.admin_moderate_product(uuid,uuid,text) to service_role;
