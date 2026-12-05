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
