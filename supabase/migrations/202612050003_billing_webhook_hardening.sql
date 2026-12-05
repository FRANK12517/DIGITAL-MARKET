-- Phase 1 billing and webhook hardening.
-- This migration repairs the earlier broad REVOKE and adds an atomic webhook lease.

grant select on public.marketplace_billing_settings to authenticated;
revoke insert, update, delete, truncate, references, trigger
  on public.marketplace_billing_settings from anon, authenticated;

alter table public.paystack_webhook_events
  add column if not exists processing_started_at timestamptz,
  add column if not exists attempt_count integer not null default 0;

create or replace function public.claim_paystack_webhook_event(
  p_event_id text,
  p_event_type text,
  p_provider_reference text,
  p_payload jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  claimed_id uuid;
begin
  insert into public.paystack_webhook_events (
    event_id, event_type, provider_reference, payload,
    processing_started_at, attempt_count
  )
  values (
    p_event_id, p_event_type, p_provider_reference, p_payload,
    now(), 1
  )
  on conflict (event_id) do update
    set event_type = excluded.event_type,
        provider_reference = excluded.provider_reference,
        payload = excluded.payload,
        processing_started_at = now(),
        attempt_count = public.paystack_webhook_events.attempt_count + 1,
        processing_error = null
    where public.paystack_webhook_events.processed_at is null
      and (
        public.paystack_webhook_events.processing_started_at is null
        or public.paystack_webhook_events.processing_started_at < now() - interval '5 minutes'
      )
  returning id into claimed_id;

  return claimed_id;
end;
$$;

revoke all on function public.claim_paystack_webhook_event(text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.claim_paystack_webhook_event(text, text, text, jsonb)
  to service_role;

create or replace function public.complete_paystack_webhook_event(p_event_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.paystack_webhook_events
  set processed_at = now(),
      processing_started_at = null,
      processing_error = null
  where id = p_event_id;
$$;

revoke all on function public.complete_paystack_webhook_event(uuid)
  from public, anon, authenticated;
grant execute on function public.complete_paystack_webhook_event(uuid)
  to service_role;

create or replace function public.fail_paystack_webhook_event(p_event_id uuid, p_error text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.paystack_webhook_events
  set processing_started_at = null,
      processing_error = left(p_error, 2000)
  where id = p_event_id and processed_at is null;
$$;

revoke all on function public.fail_paystack_webhook_event(uuid, text)
  from public, anon, authenticated;
grant execute on function public.fail_paystack_webhook_event(uuid, text)
  to service_role;

-- Public image visibility must match product, shop, and trader eligibility.
drop policy if exists "product_images_public_read" on public.product_images;
create policy "product_images_public_read" on public.product_images
for select to anon, authenticated
using (
  exists (
    select 1
    from public.products p
    join public.shops sh on sh.id = p.shop_id
    where p.id = product_id
      and p.status = 'published'
      and sh.is_active = true
      and public.has_active_trader_access(p.trader_id)
  )
);
