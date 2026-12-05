-- Read-only post-migration security audit for the dedicated Digital Market Supabase test project.
-- Run with a database owner/read-only inspection credential. This script makes no schema or data changes.
do $audit$
declare
  required_table text;
  protected_function record;
  missing_tables text[] := array[]::text[];
  missing_rls text[] := array[]::text[];
  unsafe_writes text[] := array[]::text[];
  missing_policies text[] := array[]::text[];
  bad_functions text[] := array[]::text[];
  required_function text;
  missing_functions text[] := array[]::text[];
begin
  foreach required_table in array array[
    'profiles','shops','subscriptions','products','product_images',
    'payment_transactions','orders','order_items','marketplace_billing_settings',
    'paystack_webhook_events','admin_audit_logs'
  ] loop
    if to_regclass('public.'||required_table) is null then
      missing_tables := array_append(missing_tables,required_table);
    elsif not (select c.relrowsecurity from pg_class c where c.oid=to_regclass('public.'||required_table)) then
      missing_rls := array_append(missing_rls,required_table);
    end if;
  end loop;

  if cardinality(missing_tables)>0 then
    raise exception 'Missing required tables: %',array_to_string(missing_tables,', ');
  end if;
  if cardinality(missing_rls)>0 then
    raise exception 'RLS is disabled on: %',array_to_string(missing_rls,', ');
  end if;

  -- No client role may write directly to financial, order, webhook, or audit records.
  foreach required_table in array array[
    'subscriptions','payment_transactions','orders','order_items',
    'marketplace_billing_settings','paystack_webhook_events','admin_audit_logs'
  ] loop
    if has_table_privilege('anon','public.'||required_table,'INSERT')
       or has_table_privilege('anon','public.'||required_table,'UPDATE')
       or has_table_privilege('anon','public.'||required_table,'DELETE')
       or has_table_privilege('authenticated','public.'||required_table,'INSERT')
       or has_table_privilege('authenticated','public.'||required_table,'UPDATE')
       or has_table_privilege('authenticated','public.'||required_table,'DELETE') then
      unsafe_writes := array_append(unsafe_writes,required_table);
    end if;
  end loop;
  if cardinality(unsafe_writes)>0 then
    raise exception 'Client write privileges detected on protected tables: %',array_to_string(unsafe_writes,', ');
  end if;

  -- Every trusted server RPC must exist and be service-role-only.
  foreach required_function in array array[
    'public.apply_verified_subscription_payment(text,bigint,text)',
    'public.apply_verified_product_publish_payment(text,bigint,text,uuid,uuid)',
    'public.apply_verified_customer_order_payment(text,bigint,text)',
    'public.create_guest_checkout(text,text,text,text,jsonb,jsonb,text)',
    'public.expire_guest_order_reservations()',
    'public.update_trader_order_item_status(uuid,uuid,text)',
    'public.admin_update_marketplace_settings(uuid,jsonb,text,text)',
    'public.admin_moderate_product(uuid,uuid,text)',
    'public.submit_product_for_publication(uuid,uuid)',
    'public.claim_paystack_webhook_event(text,text,text,jsonb)',
    'public.complete_paystack_webhook_event(uuid)',
    'public.fail_paystack_webhook_event(uuid,text)'
  ] loop
    if to_regprocedure(required_function) is null then
      missing_functions := array_append(missing_functions,required_function);
    end if;
  end loop;
  if cardinality(missing_functions)>0 then
    raise exception 'Missing trusted RPCs: %',array_to_string(missing_functions,', ');
  end if;

  -- Ensure the SECURITY DEFINER RPCs that move money, create orders, moderate,
  -- release stock, or mutate fulfilment are service-role-only.
  for protected_function in
    select p.oid,p.proname,pg_get_function_identity_arguments(p.oid) as args,
      coalesce(p.proacl,acldefault('f',p.proowner)) as acl
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in (
      'apply_verified_subscription_payment',
      'apply_verified_product_publish_payment',
      'apply_verified_customer_order_payment',
      'create_guest_checkout',
      'expire_guest_order_reservations',
      'update_trader_order_item_status',
      'admin_update_marketplace_settings',
      'admin_moderate_product',
      'submit_product_for_publication',
      'claim_paystack_webhook_event',
      'complete_paystack_webhook_event',
      'fail_paystack_webhook_event'
    )
  loop
    if has_function_privilege('anon',protected_function.oid,'EXECUTE')
       or has_function_privilege('authenticated',protected_function.oid,'EXECUTE') then
      bad_functions := array_append(bad_functions,protected_function.proname||'('||protected_function.args||') has client EXECUTE');
    end if;
    if not has_function_privilege('service_role',protected_function.oid,'EXECUTE') then
      bad_functions := array_append(bad_functions,protected_function.proname||'('||protected_function.args||') lacks service_role EXECUTE');
    end if;
    if not exists (
      select 1 from aclexplode(protected_function.acl) x
      where x.grantee=0 and x.privilege_type='EXECUTE'
    ) then
      -- No PUBLIC execute grant is expected for protected RPCs.
      null;
    else
      bad_functions := array_append(bad_functions,protected_function.proname||'('||protected_function.args||') grants PUBLIC EXECUTE');
    end if;
  end loop;
  if cardinality(bad_functions)>0 then
    raise exception 'Unsafe function grants: %',array_to_string(bad_functions,'; ');
  end if;

  -- SECURITY DEFINER functions must pin search_path to avoid object-shadowing attacks.
  select array_agg(p.proname||'('||pg_get_function_identity_arguments(p.oid)||')')
    into bad_functions
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.prosecdef
    and not exists(select 1 from unnest(coalesce(p.proconfig,array[]::text[])) cfg where cfg like 'search_path=%');
  if cardinality(bad_functions)>0 then
    raise exception 'SECURITY DEFINER functions without pinned search_path: %',array_to_string(bad_functions,', ');
  end if;

  if not exists(select 1 from storage.buckets where id='product-images' and public=false) then
    raise exception 'product-images bucket is missing or public';
  end if;

  if not exists(select 1 from pg_policies where schemaname='public' and tablename='products' and policyname='products_public_published_read') then
    raise exception 'Public product read policy is missing';
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='orders' and policyname='orders_owner_admin_read') then
    raise exception 'Trader/Super Admin order isolation policy is missing';
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='order_items' and policyname='order_items_trader_read') then
    raise exception 'Trader order-item isolation policy is missing';
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='product_images' and policyname='product_images_owner_insert')
     or not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='product_image_objects_owner_insert') then
    raise exception 'Product image lifecycle write policies are missing';
  end if;
  if has_table_privilege('anon','public.orders','SELECT')
     or has_table_privilege('anon','public.order_items','SELECT')
     or has_table_privilege('anon','public.payment_transactions','SELECT') then
    raise exception 'Anonymous role can read private order/payment records';
  end if;

  raise notice 'PASS: required tables, RLS, client write restrictions, trusted RPC grants, SECURITY DEFINER search_path, private product storage and core isolation policies verified.';
end
$audit$;

-- Return a compact inventory for the verification artifact.
select c.relname as table_name,c.relrowsecurity as rls_enabled,c.relforcerowsecurity as rls_forced
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='r'
  and c.relname in ('profiles','shops','subscriptions','products','product_images',
    'payment_transactions','orders','order_items','marketplace_billing_settings',
    'paystack_webhook_events','admin_audit_logs')
order by c.relname;
