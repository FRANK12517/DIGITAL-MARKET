-- Digital Market initial schema.
-- Apply to a new Supabase project. This migration intentionally starts from an empty database.

create extension if not exists pgcrypto;

create type public.app_role as enum ('trader', 'super_admin');
create type public.subscription_status as enum ('trialing', 'active', 'past_due', 'expired', 'suspended');
create type public.product_status as enum ('draft', 'pending_payment', 'pending_approval', 'published', 'rejected', 'unpublished', 'suspended', 'archived');
create type public.payment_purpose as enum ('subscription', 'product_publish', 'customer_order');
create type public.payment_status as enum ('initialized', 'pending', 'success', 'failed', 'abandoned', 'refunded');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  role public.app_role not null default 'trader',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.shops (
  id uuid primary key default gen_random_uuid(),
  trader_id uuid not null unique references public.profiles(id) on delete restrict,
  name text not null,
  slug text not null unique,
  description text,
  phone text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  trader_id uuid not null unique references public.profiles(id) on delete restrict,
  status public.subscription_status not null default 'trialing',
  registered_at timestamptz not null default now(),
  trial_starts_at timestamptz not null default now(),
  trial_ends_at timestamptz not null,
  current_period_starts_at timestamptz,
  current_period_ends_at timestamptz,
  price_usd_cents integer not null default 2000 check (price_usd_cents = 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  trader_id uuid not null references public.profiles(id) on delete restrict,
  shop_id uuid not null references public.shops(id) on delete restrict,
  name text not null,
  slug text not null,
  description text,
  category text,
  price_minor bigint not null check (price_minor >= 0),
  currency char(3) not null default 'GHS',
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  status public.product_status not null default 'draft',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (trader_id, slug)
);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  trader_id uuid not null references public.profiles(id) on delete restrict,
  storage_path text not null,
  alt_text text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  trader_id uuid references public.profiles(id) on delete restrict,
  customer_email text,
  purpose public.payment_purpose not null,
  status public.payment_status not null default 'initialized',
  provider text not null default 'paystack',
  provider_reference text not null unique,
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null,
  expected_amount_minor bigint not null check (expected_amount_minor > 0),
  expected_currency char(3) not null,
  product_id uuid references public.products(id) on delete restrict,
  order_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  customer_name text not null,
  customer_email text not null,
  customer_phone text not null,
  delivery_address jsonb,
  currency char(3) not null,
  subtotal_minor bigint not null check (subtotal_minor >= 0),
  delivery_minor bigint not null default 0 check (delivery_minor >= 0),
  total_minor bigint not null check (total_minor >= 0),
  payment_status public.payment_status not null default 'initialized',
  fulfilment_status text not null default 'pending',
  guest_access_token_hash text not null,
  created_at timestamptz not null default now()
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  trader_id uuid not null references public.profiles(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  product_name_snapshot text not null,
  quantity integer not null check (quantity > 0),
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  line_total_minor bigint not null check (line_total_minor >= 0),
  fulfilment_status text not null default 'pending'
);

alter table public.payment_transactions
  add constraint payment_transactions_order_fk
  foreign key (order_id) references public.orders(id) on delete restrict;

create index products_public_listing_idx on public.products(status, category, created_at desc);
create index products_trader_idx on public.products(trader_id, created_at desc);
create index payments_trader_idx on public.payment_transactions(trader_id, created_at desc);
create index orders_customer_email_idx on public.orders(customer_email, created_at desc);
create index order_items_trader_idx on public.order_items(trader_id, fulfilment_status);

-- Create profile and three-calendar-month trial atomically after Supabase Auth signup.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  trial_end timestamptz;
  display_name text;
begin
  trial_end := (new.created_at + interval '3 months');
  display_name := coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1));

  insert into public.profiles (id, email, full_name, role)
  values (new.id, new.email, display_name, 'trader');

  insert into public.subscriptions (trader_id, registered_at, trial_starts_at, trial_ends_at, status)
  values (new.id, new.created_at, new.created_at, trial_end, 'trialing');

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'super_admin'
  );
$$;

create or replace function public.has_active_trader_access(target_trader uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.subscriptions s
    where s.trader_id = target_trader
      and (
        (s.status = 'trialing' and now() < s.trial_ends_at)
        or (s.status = 'active' and now() < s.current_period_ends_at)
      )
  );
$$;

alter table public.profiles enable row level security;
alter table public.shops enable row level security;
alter table public.subscriptions enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.payment_transactions enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

create policy "profiles_read_self_or_admin" on public.profiles
for select to authenticated using (id = (select auth.uid()) or public.is_super_admin());
create or replace function public.prevent_profile_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $
begin
  if new.role is distinct from old.role and not public.is_super_admin() then
    raise exception 'Only a Super Administrator can change account roles';
  end if;
  return new;
end;
$;

create trigger protect_profile_role
before update on public.profiles
for each row execute procedure public.prevent_profile_role_escalation();

create policy "profiles_update_self_or_admin" on public.profiles
for update to authenticated using (id = (select auth.uid()) or public.is_super_admin())
with check (id = (select auth.uid()) or public.is_super_admin());

create policy "shops_public_active_read" on public.shops
for select to anon, authenticated using (is_active = true);
create policy "shops_owner_manage" on public.shops
for all to authenticated using (trader_id = (select auth.uid()) or public.is_super_admin())
with check (trader_id = (select auth.uid()) or public.is_super_admin());

create policy "subscriptions_owner_read" on public.subscriptions
for select to authenticated using (trader_id = (select auth.uid()) or public.is_super_admin());

create policy "products_public_published_read" on public.products
for select to anon, authenticated using (
  status = 'published'
  and exists (select 1 from public.shops sh where sh.id = shop_id and sh.is_active = true)
  and public.has_active_trader_access(trader_id)
);
create policy "products_owner_read" on public.products
for select to authenticated using (trader_id = (select auth.uid()) or public.is_super_admin());
create policy "products_owner_insert" on public.products
for insert to authenticated with check (
  trader_id = (select auth.uid())
  and public.has_active_trader_access(trader_id)
  and status in ('draft', 'pending_payment')
  and exists (select 1 from public.shops sh where sh.id = shop_id and sh.trader_id = trader_id)
);
create policy "products_owner_update" on public.products
for update to authenticated
using (trader_id = (select auth.uid()) or public.is_super_admin())
with check (
  public.is_super_admin()
  or (
    trader_id = (select auth.uid())
    and status <> 'published'
    and exists (select 1 from public.shops sh where sh.id = shop_id and sh.trader_id = trader_id)
  )
);

create policy "product_images_owner_manage" on public.product_images
for all to authenticated using (trader_id = (select auth.uid()) or public.is_super_admin())
with check (trader_id = (select auth.uid()) or public.is_super_admin());
create policy "product_images_public_read" on public.product_images
for select to anon, authenticated using (
  exists (select 1 from public.products p where p.id = product_id and p.status = 'published' and public.has_active_trader_access(p.trader_id))
);

create policy "payments_owner_read" on public.payment_transactions
for select to authenticated using (trader_id = (select auth.uid()) or public.is_super_admin());

-- Orders are deliberately not publicly selectable. Guest order lookup must use a server endpoint
-- that hashes and compares a high-entropy access token; never expose guest token hashes.
create policy "orders_owner_admin_read" on public.orders
for select to authenticated using (
  public.is_super_admin()
  or exists (
    select 1 from public.order_items oi
    where oi.order_id = id and oi.trader_id = (select auth.uid())
  )
);
create policy "order_items_trader_read" on public.order_items
for select to authenticated using (trader_id = (select auth.uid()) or public.is_super_admin());

grant usage on schema public to anon, authenticated;
grant select on public.shops, public.products, public.product_images to anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update on public.shops, public.products, public.product_images to authenticated;
grant select on public.subscriptions, public.payment_transactions, public.orders, public.order_items to authenticated;

-- SECURITY NOTE:
-- Payment rows, subscription state transitions, order creation, inventory reservation,
-- and product publication must be performed only by trusted server-side code/service role
-- after verifying Paystack's server response or signed webhook. Do not grant clients write access.
