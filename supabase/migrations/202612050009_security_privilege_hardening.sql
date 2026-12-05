-- Phase 6 security remediation: close direct client writes to financial records
-- and prevent image mutation after a product has entered publication review/live state.

revoke all on public.subscriptions,public.payment_transactions,public.orders,public.order_items,
  public.marketplace_billing_settings,public.paystack_webhook_events,public.admin_audit_logs
  from public,anon,authenticated;

grant select on public.subscriptions,public.payment_transactions,public.orders,public.order_items,
  public.marketplace_billing_settings,public.admin_audit_logs to authenticated;
grant all on public.subscriptions,public.payment_transactions,public.orders,public.order_items,
  public.marketplace_billing_settings,public.paystack_webhook_events,public.admin_audit_logs
  to service_role;

-- Owners may inspect their own images, but can mutate image rows only while the
-- product is still editable and their subscription is active. Super Admin retains oversight.
drop policy if exists "product_images_owner_manage" on public.product_images;
drop policy if exists product_images_owner_read on public.product_images;
drop policy if exists product_images_owner_insert on public.product_images;
drop policy if exists product_images_owner_update on public.product_images;
drop policy if exists product_images_owner_delete on public.product_images;

create policy product_images_owner_read on public.product_images
for select to authenticated
using (trader_id=(select auth.uid()) or public.is_super_admin());

create policy product_images_owner_insert on public.product_images
for insert to authenticated
with check (
  public.is_super_admin()
  or (
    trader_id=(select auth.uid())
    and exists (
      select 1 from public.products p
      where p.id=product_id and p.trader_id=(select auth.uid())
        and p.status in ('draft','unpublished','rejected')
        and public.has_active_trader_access(p.trader_id)
    )
  )
);

create policy product_images_owner_update on public.product_images
for update to authenticated
using (
  public.is_super_admin()
  or (
    trader_id=(select auth.uid())
    and exists (
      select 1 from public.products p
      where p.id=product_id and p.trader_id=(select auth.uid())
        and p.status in ('draft','unpublished','rejected')
        and public.has_active_trader_access(p.trader_id)
    )
  )
)
with check (
  public.is_super_admin()
  or (
    trader_id=(select auth.uid())
    and exists (
      select 1 from public.products p
      where p.id=product_id and p.trader_id=(select auth.uid())
        and p.status in ('draft','unpublished','rejected')
        and public.has_active_trader_access(p.trader_id)
    )
  )
);

create policy product_images_owner_delete on public.product_images
for delete to authenticated
using (
  public.is_super_admin()
  or (
    trader_id=(select auth.uid())
    and exists (
      select 1 from public.products p
      where p.id=product_id and p.trader_id=(select auth.uid())
        and p.status in ('draft','unpublished','rejected')
        and public.has_active_trader_access(p.trader_id)
    )
  )
);

-- Storage object operations enforce the same lifecycle rules as product_images.
drop policy if exists product_image_objects_owner_insert on storage.objects;
create policy product_image_objects_owner_insert on storage.objects
for insert to authenticated
with check (
  bucket_id='product-images'
  and (storage.foldername(name))[1]=(select auth.uid())::text
  and exists (
    select 1 from public.products p
    where p.id::text=(storage.foldername(name))[2]
      and p.trader_id=(select auth.uid())
      and p.status in ('draft','unpublished','rejected')
      and public.has_active_trader_access(p.trader_id)
  )
);

drop policy if exists product_image_objects_owner_delete on storage.objects;
create policy product_image_objects_owner_delete on storage.objects
for delete to authenticated
using (
  bucket_id='product-images'
  and (storage.foldername(name))[1]=(select auth.uid())::text
  and exists (
    select 1 from public.products p
    where p.id::text=(storage.foldername(name))[2]
      and p.trader_id=(select auth.uid())
      and p.status in ('draft','unpublished','rejected')
      and public.has_active_trader_access(p.trader_id)
  )
);

-- Service-role APIs retain access for signed URLs and trusted server workflows.
grant select,insert,update,delete on public.product_images to service_role;
