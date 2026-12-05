-- Subscription billing, auditable FX snapshots, and idempotent Paystack webhook processing.
create table public.marketplace_billing_settings (
  id boolean primary key default true check (id = true),
  subscription_price_usd_cents integer not null default 2000 check (subscription_price_usd_cents > 0),
  usd_to_ghs_rate numeric(18,6) not null check (usd_to_ghs_rate > 0),
  rate_updated_at timestamptz not null default now(),
  rate_updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.marketplace_billing_settings enable row level security;
create policy "billing_settings_read_authenticated" on public.marketplace_billing_settings
for select to authenticated using (true);
grant select on public.marketplace_billing_settings to authenticated;
revoke all on public.marketplace_billing_settings from anon, authenticated;

alter table public.payment_transactions
  add column base_amount_usd_cents integer,
  add column fx_rate numeric(18,6),
  add column fx_rate_timestamp timestamptz,
  add column paystack_access_code text,
  add column authorization_url text;

alter table public.payment_transactions add constraint payment_fx_snapshot_required
check (purpose <> 'subscription' or (
  base_amount_usd_cents is not null and base_amount_usd_cents > 0
  and fx_rate is not null and fx_rate > 0 and fx_rate_timestamp is not null
  and expected_currency = 'GHS'
)) not valid;

create table public.paystack_webhook_events (
  id uuid primary key default gen_random_uuid(),
  event_id text not null unique,
  event_type text not null,
  provider_reference text,
  payload jsonb not null,
  processed_at timestamptz,
  processing_error text,
  received_at timestamptz not null default now()
);
alter table public.paystack_webhook_events enable row level security;
revoke all on public.paystack_webhook_events from anon, authenticated;

create or replace function public.apply_verified_subscription_payment(
  payment_reference text, verified_amount_minor bigint, verified_currency text
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  payment_row public.payment_transactions%rowtype;
  subscription_row public.subscriptions%rowtype;
  period_start timestamptz;
  period_end timestamptz;
begin
  select * into payment_row from public.payment_transactions
  where provider_reference = payment_reference and purpose = 'subscription' for update;
  if not found then raise exception 'Subscription payment reference not found'; end if;
  if payment_row.status = 'success' then return payment_row.trader_id; end if;
  if payment_row.expected_amount_minor <> verified_amount_minor
     or payment_row.expected_currency <> upper(verified_currency)
     or payment_row.amount_minor <> verified_amount_minor
     or payment_row.currency <> upper(verified_currency) then
    raise exception 'Verified payment amount or currency does not match expected values';
  end if;

  select * into subscription_row from public.subscriptions
  where trader_id = payment_row.trader_id for update;
  if not found then raise exception 'Trader subscription not found'; end if;

  period_start := greatest(coalesce(subscription_row.current_period_ends_at, subscription_row.trial_ends_at), now());
  if subscription_row.status = 'trialing' and now() < subscription_row.trial_ends_at then
    period_start := subscription_row.trial_ends_at;
  elsif subscription_row.status = 'active' and subscription_row.current_period_ends_at > now() then
    period_start := subscription_row.current_period_ends_at;
  end if;
  period_end := period_start + interval '3 months';

  update public.payment_transactions set status = 'success', verified_at = now(), updated_at = now()
  where id = payment_row.id;
  update public.subscriptions set status = 'active',
    current_period_starts_at = period_start, current_period_ends_at = period_end,
    price_usd_cents = coalesce(payment_row.base_amount_usd_cents, price_usd_cents),
    updated_at = now() where id = subscription_row.id;
  return payment_row.trader_id;
end;
$$;
revoke all on function public.apply_verified_subscription_payment(text, bigint, text) from public, anon, authenticated;
grant execute on function public.apply_verified_subscription_payment(text, bigint, text) to service_role;
