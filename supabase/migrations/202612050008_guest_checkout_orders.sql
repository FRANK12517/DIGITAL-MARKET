-- Phase 5: guest checkout, inventory reservations, and multi-trader order visibility.
alter table public.orders
  add column if not exists reservation_expires_at timestamptz,
  add column if not exists paid_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

alter table public.order_items
  add column if not exists product_slug_snapshot text,
  add column if not exists shop_name_snapshot text;

create index if not exists orders_payment_reservation_idx
  on public.orders(payment_status,reservation_expires_at);
create index if not exists order_items_order_trader_idx
  on public.order_items(order_id,trader_id);
create index if not exists order_items_product_idx on public.order_items(product_id);

-- One checkout creates one customer order and one payment across all participating traders.
-- Prices, names, slugs, shop names and quantities are snapshotted while product rows are locked.
create or replace function public.create_guest_checkout(
  p_reference text,
  p_customer_name text,
  p_customer_email text,
  p_customer_phone text,
  p_delivery_address jsonb,
  p_items jsonb,
  p_guest_token_hash text
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  item jsonb;
  product_row public.products%rowtype;
  shop_row public.shops%rowtype;
  order_id uuid := gen_random_uuid();
  order_no text := 'DM-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
  quantity_value integer;
  subtotal bigint := 0;
  line_total bigint;
  order_currency text := 'GHS';
  expires_at timestamptz := now() + interval '30 minutes';
begin
  if length(trim(p_customer_name)) not between 2 and 160
     or length(trim(p_customer_email)) not between 5 and 254
     or p_customer_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
     or length(regexp_replace(coalesce(p_customer_phone,''),'\D','','g')) not between 7 and 20 then
    raise exception 'Valid customer name, email and phone are required';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 30 then
    raise exception 'Cart must contain between 1 and 30 distinct products';
  end if;
  if p_reference is null or length(p_reference) not between 12 and 100
     or p_guest_token_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid checkout reference';
  end if;
  if exists(select 1 from jsonb_array_elements(p_items) as entries(value) group by value->>'productId' having count(*) > 1) then
    raise exception 'Duplicate product lines are not allowed';
  end if;

  insert into public.orders(
    id,order_number,customer_name,customer_email,customer_phone,delivery_address,
    currency,subtotal_minor,delivery_minor,total_minor,payment_status,
    fulfilment_status,guest_access_token_hash,reservation_expires_at
  ) values (
    order_id,order_no,trim(p_customer_name),lower(trim(p_customer_email)),
    trim(p_customer_phone),coalesce(p_delivery_address,'{}'::jsonb),
    order_currency,0,0,0,'initialized','pending',p_guest_token_hash,expires_at
  );

  for item in select value from jsonb_array_elements(p_items) order by value->>'productId' loop
    if coalesce(item->>'productId','') !~* '^[0-9a-f-]{36}$'
       or coalesce(item->>'quantity','') !~ '^[1-9][0-9]{0,2}$' then
      raise exception 'Invalid cart item';
    end if;
    quantity_value := (item->>'quantity')::integer;
    if quantity_value > 99 then raise exception 'Maximum quantity per product is 99'; end if;

    select * into product_row from public.products
      where id=(item->>'productId')::uuid for update;
    if not found or product_row.status <> 'published'
       or not public.has_active_trader_access(product_row.trader_id) then
      raise exception 'A selected product is no longer available';
    end if;
    select * into shop_row from public.shops
      where id=product_row.shop_id and is_active=true;
    if not found then raise exception 'A selected shop is unavailable'; end if;
    if product_row.currency <> order_currency then
      raise exception 'Mixed-currency carts are not supported';
    end if;
    if product_row.stock_quantity < quantity_value then
      raise exception 'Insufficient stock for product: %', product_row.name;
    end if;
    line_total := product_row.price_minor * quantity_value;
    if line_total > 9000000000000000 or subtotal > 9000000000000000-line_total then
      raise exception 'Cart total exceeds supported payment limits';
    end if;
    subtotal := subtotal + line_total;

    update public.products set stock_quantity=stock_quantity-quantity_value,updated_at=now()
      where id=product_row.id;
    insert into public.order_items(
      order_id,trader_id,product_id,product_name_snapshot,product_slug_snapshot,
      shop_name_snapshot,quantity,unit_price_minor,line_total_minor,fulfilment_status
    ) values (
      order_id,product_row.trader_id,product_row.id,product_row.name,product_row.slug,
      shop_row.name,quantity_value,product_row.price_minor,line_total,'pending'
    );
  end loop;

  if subtotal <= 0 then raise exception 'Free products cannot be purchased through paid checkout'; end if;
  update public.orders set subtotal_minor=subtotal,total_minor=subtotal,updated_at=now()
    where id=order_id;
  insert into public.payment_transactions(
    trader_id,customer_email,purpose,status,provider,provider_reference,
    amount_minor,currency,expected_amount_minor,expected_currency,order_id,
    metadata
  ) values (
    null,lower(trim(p_customer_email)),'customer_order','initialized','paystack',
    p_reference,subtotal,order_currency,subtotal,order_currency,order_id,
    jsonb_build_object('purpose','customer_order','order_id',order_id,'order_number',order_no)
  );
  return jsonb_build_object(
    'order_id',order_id,'order_number',order_no,'reference',p_reference,
    'amount_minor',subtotal,'currency',order_currency,'reservation_expires_at',expires_at
  );
end;
$$;
revoke all on function public.create_guest_checkout(text,text,text,text,jsonb,jsonb,text)
  from public,anon,authenticated;
grant execute on function public.create_guest_checkout(text,text,text,text,jsonb,jsonb,text)
  to service_role;

-- Verified payment is the only operation that marks a guest order paid.
create or replace function public.apply_verified_customer_order_payment(
  p_payment_reference text,p_verified_amount_minor bigint,p_verified_currency text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare payment_row public.payment_transactions%rowtype; order_row public.orders%rowtype;
begin
  select * into payment_row from public.payment_transactions
    where provider_reference=p_payment_reference and purpose='customer_order' for update;
  if not found then raise exception 'Customer order payment not found'; end if;
  if payment_row.expected_amount_minor <> p_verified_amount_minor
     or payment_row.amount_minor <> p_verified_amount_minor
     or payment_row.expected_currency <> upper(p_verified_currency)
     or payment_row.currency <> upper(p_verified_currency) then
    raise exception 'Verified order payment amount or currency mismatch';
  end if;
  select * into order_row from public.orders where id=payment_row.order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if payment_row.status='success' and order_row.payment_status='success' then return order_row.id; end if;
  -- A late successful charge after stock was released must be recorded, but never auto-fulfilled.
  -- Super Admin must resolve the payment/stock conflict before a trader can process it.
  if order_row.payment_status='abandoned'
     or order_row.reservation_expires_at is null
     or order_row.reservation_expires_at < now() then
    update public.payment_transactions set status='success',verified_at=now(),updated_at=now()
      where id=payment_row.id;
    update public.orders set payment_status='success',fulfilment_status='payment_review',
      paid_at=now(),reservation_expires_at=null,updated_at=now()
      where id=order_row.id;
    return order_row.id;
  end if;
  if order_row.payment_status <> 'initialized' then
    raise exception 'Order is no longer payable';
  end if;
  update public.payment_transactions set status='success',verified_at=now(),updated_at=now()
    where id=payment_row.id;
  update public.orders set payment_status='success',paid_at=now(),reservation_expires_at=null,updated_at=now()
    where id=order_row.id;
  return order_row.id;
end;
$$;
revoke all on function public.apply_verified_customer_order_payment(text,bigint,text)
  from public,anon,authenticated;
grant execute on function public.apply_verified_customer_order_payment(text,bigint,text)
  to service_role;

-- Release stock for unpaid reservations. Safe to call repeatedly from a scheduled job.
create or replace function public.expire_guest_order_reservations()
returns integer language plpgsql security definer set search_path = ''
as $$
declare payment_row public.payment_transactions%rowtype; order_row public.orders%rowtype;
        item_row public.order_items%rowtype; released integer := 0;
begin
  -- Lock payment first, then order: same lock order as the payment-verification RPC.
  for payment_row in
    select pt.* from public.payment_transactions pt
    join public.orders o on o.id=pt.order_id
    where pt.purpose='customer_order' and pt.status <> 'success'
      and o.payment_status='initialized' and o.reservation_expires_at < now()
    order by o.reservation_expires_at
    for update of pt skip locked
  loop
    select * into order_row from public.orders where id=payment_row.order_id for update;
    if not found or order_row.payment_status <> 'initialized'
       or order_row.reservation_expires_at is null or order_row.reservation_expires_at >= now() then
      continue;
    end if;
    for item_row in select * from public.order_items where order_id=order_row.id loop
      update public.products set stock_quantity=stock_quantity+item_row.quantity,updated_at=now()
        where id=item_row.product_id;
    end loop;
    update public.orders set payment_status='abandoned',fulfilment_status='cancelled',
      reservation_expires_at=null,updated_at=now() where id=order_row.id;
    update public.payment_transactions set status='abandoned',updated_at=now()
      where id=payment_row.id and status <> 'success';
    released := released + 1;
  end loop;
  return released;
end;
$$;
revoke all on function public.expire_guest_order_reservations() from public,anon,authenticated;
grant execute on function public.expire_guest_order_reservations() to service_role;

-- Traders can only read orders containing their own line items. Guest orders remain private.
drop policy if exists "orders_owner_admin_read" on public.orders;
create policy "orders_owner_admin_read" on public.orders for select to authenticated
using (
  public.is_super_admin()
  or exists(select 1 from public.order_items oi where oi.order_id=id and oi.trader_id=(select auth.uid()))
);
grant select on public.orders,public.order_items to authenticated;

-- Trader fulfilment updates are scoped to the authenticated trader's own order line.
create or replace function public.update_trader_order_item_status(
  p_trader_id uuid,p_order_item_id uuid,p_next_status text
) returns text
language plpgsql security definer set search_path = ''
as $$
declare item_row public.order_items%rowtype; order_row public.orders%rowtype;
begin
  if p_next_status not in ('processing','shipped','delivered') then
    raise exception 'Unsupported fulfilment status';
  end if;
  select * into item_row from public.order_items
    where id=p_order_item_id and trader_id=p_trader_id for update;
  if not found then raise exception 'Order item not found for trader'; end if;
  select * into order_row from public.orders where id=item_row.order_id for update;
  if not found or order_row.payment_status <> 'success' then
    raise exception 'Only paid orders can be fulfilled';
  end if;
  if order_row.fulfilment_status='payment_review' then
    raise exception 'Super Admin review is required before fulfilment';
  end if;
  if item_row.fulfilment_status='delivered' then
    raise exception 'Delivered order items cannot be changed';
  end if;
  if (item_row.fulfilment_status='pending' and p_next_status not in ('processing'))
     or (item_row.fulfilment_status='processing' and p_next_status not in ('shipped'))
     or (item_row.fulfilment_status='shipped' and p_next_status not in ('delivered')) then
    raise exception 'Invalid fulfilment status transition';
  end if;
  update public.order_items set fulfilment_status=p_next_status where id=item_row.id;
  if not exists(select 1 from public.order_items where order_id=item_row.order_id and fulfilment_status<>'delivered') then
    update public.orders set fulfilment_status='delivered',updated_at=now() where id=order_row.id;
  elsif exists(select 1 from public.order_items where order_id=item_row.order_id and fulfilment_status='shipped') then
    update public.orders set fulfilment_status='shipped',updated_at=now() where id=order_row.id;
  elsif exists(select 1 from public.order_items where order_id=item_row.order_id and fulfilment_status='processing') then
    update public.orders set fulfilment_status='processing',updated_at=now() where id=order_row.id;
  end if;
  return p_next_status;
end;
$$;
revoke all on function public.update_trader_order_item_status(uuid,uuid,text)
  from public,anon,authenticated;
grant execute on function public.update_trader_order_item_status(uuid,uuid,text)
  to service_role;
