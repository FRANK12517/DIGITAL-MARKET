-- Super Admin configuration, controlled bootstrap support, and immutable audit history.

alter table public.marketplace_billing_settings
  alter column usd_to_ghs_rate drop not null,
  add column if not exists product_publish_fee_mode text not null default 'free'
    check (product_publish_fee_mode in ('free', 'per_product')),
  add column if not exists product_publish_fee_minor bigint not null default 0
    check (product_publish_fee_minor >= 0),
  add column if not exists product_publish_fee_currency char(3) not null default 'GHS',
  add column if not exists require_product_moderation boolean not null default true,
  add column if not exists updated_by uuid references public.profiles(id) on delete set null;

insert into public.marketplace_billing_settings (
  id, subscription_price_usd_cents, product_publish_fee_mode,
  product_publish_fee_minor, product_publish_fee_currency,
  require_product_moderation
)
values (true, 2000, 'free', 0, 'GHS', true)
on conflict (id) do nothing;

create table public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references public.profiles(id) on delete restrict,
  action text not null,
  target_type text not null,
  target_id text,
  before_data jsonb,
  after_data jsonb,
  request_id text,
  ip_address inet,
  user_agent text,
  created_at timestamptz not null default now()
);
create index admin_audit_logs_created_at_idx on public.admin_audit_logs(created_at desc);
create index admin_audit_logs_actor_idx on public.admin_audit_logs(actor_id, created_at desc);
alter table public.admin_audit_logs enable row level security;
create policy admin_audit_logs_super_admin_read on public.admin_audit_logs
for select to authenticated using (public.is_super_admin());
revoke all on public.admin_audit_logs from anon, authenticated;
grant select on public.admin_audit_logs to authenticated;

-- Audit rows are written only by trusted server operations using service_role.
revoke insert, update, delete, truncate, references, trigger
  on public.marketplace_billing_settings from anon, authenticated;
grant select on public.marketplace_billing_settings to authenticated;

-- Keep the table's read policy restricted to signed-in users. The application
-- additionally checks the Super Admin role before returning administrative data.

-- Atomic settings mutation and audit write. Only the trusted server role may execute it.
create or replace function public.admin_update_marketplace_settings(
  p_actor uuid,
  p_settings jsonb,
  p_request_id text default null,
  p_user_agent text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  before_row public.marketplace_billing_settings%rowtype;
  after_row public.marketplace_billing_settings%rowtype;
begin
  if not exists (
    select 1 from public.profiles
    where id = p_actor and role = 'super_admin'
  ) then
    raise exception 'Super Admin role required';
  end if;

  select * into before_row
  from public.marketplace_billing_settings
  where id = true
  for update;

  if not found then raise exception 'Marketplace settings are not initialized'; end if;

  update public.marketplace_billing_settings
  set subscription_price_usd_cents = case when p_settings ? 'subscription_price_usd_cents'
        then (p_settings ->> 'subscription_price_usd_cents')::integer else subscription_price_usd_cents end,
      usd_to_ghs_rate = case when p_settings ? 'usd_to_ghs_rate'
        then (p_settings ->> 'usd_to_ghs_rate')::numeric else usd_to_ghs_rate end,
      rate_updated_at = case when p_settings ? 'usd_to_ghs_rate' then now() else rate_updated_at end,
      rate_updated_by = case when p_settings ? 'usd_to_ghs_rate' then p_actor else rate_updated_by end,
      product_publish_fee_mode = case when p_settings ? 'product_publish_fee_mode'
        then p_settings ->> 'product_publish_fee_mode' else product_publish_fee_mode end,
      product_publish_fee_minor = case when p_settings ? 'product_publish_fee_minor'
        then (p_settings ->> 'product_publish_fee_minor')::bigint else product_publish_fee_minor end,
      product_publish_fee_currency = case when p_settings ? 'product_publish_fee_currency'
        then (p_settings ->> 'product_publish_fee_currency')::char(3) else product_publish_fee_currency end,
      require_product_moderation = case when p_settings ? 'require_product_moderation'
        then (p_settings ->> 'require_product_moderation')::boolean else require_product_moderation end,
      updated_at = now(),
      updated_by = p_actor
  where id = true
  returning * into after_row;

  if after_row.product_publish_fee_mode = 'free' and after_row.product_publish_fee_minor <> 0 then
    raise exception 'Free publishing model must have zero fee';
  end if;
  if after_row.product_publish_fee_mode = 'per_product' and after_row.product_publish_fee_minor <= 0 then
    raise exception 'Per-product publishing fee must be positive';
  end if;

  insert into public.admin_audit_logs (
    actor_id, action, target_type, target_id, before_data, after_data, request_id, user_agent
  ) values (
    p_actor, 'marketplace.settings.updated', 'marketplace_billing_settings',
    'singleton', to_jsonb(before_row), to_jsonb(after_row), p_request_id, p_user_agent
  );

  return to_jsonb(after_row);
end;
$$;

revoke all on function public.admin_update_marketplace_settings(uuid, jsonb, text, text)
  from public, anon, authenticated;
grant execute on function public.admin_update_marketplace_settings(uuid, jsonb, text, text)
  to service_role;

-- Explicit service-role privileges for trusted server reads and append-only audit writes.
grant select, insert, update on public.marketplace_billing_settings to service_role;
grant select, insert on public.admin_audit_logs to service_role;
