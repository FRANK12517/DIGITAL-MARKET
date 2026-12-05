# Super Admin bootstrap

Super Admin accounts are not created through public registration. First create the intended administrator account through the approved Supabase Auth invitation or controlled account-provisioning process. Confirm the email address belongs to the intended operator before running the SQL below.

Run this manually in the Supabase SQL Editor as the project owner. Replace the email with the exact verified account email. This script refuses to proceed unless exactly one matching Auth user and profile exist.

```sql
begin;

-- Required: explicit, transaction-local opt-in recognized only for privileged SQL sessions.
set local app.super_admin_bootstrap = 'on';

do $
declare
  target_user_id uuid;
  target_email text := 'replace-with-verified-admin@example.com';
begin
  select id into target_user_id
  from auth.users
  where lower(email) = lower(target_email);

  if target_user_id is null then
    raise exception 'No Auth user found for the supplied email';
  end if;

  if (select count(*) from auth.users where lower(email) = lower(target_email)) <> 1 then
    raise exception 'Email must identify exactly one Auth user';
  end if;

  if not exists (select 1 from public.profiles where id = target_user_id) then
    raise exception 'Profile is missing; do not bypass the Auth profile trigger';
  end if;

  update public.profiles
  set role = 'super_admin', updated_at = now()
  where id = target_user_id;

  insert into public.admin_audit_logs (
    actor_id, action, target_type, target_id, after_data
  ) values (
    target_user_id, 'admin.super_admin.bootstrapped',
    'profiles', target_user_id::text,
    jsonb_build_object('role', 'super_admin', 'bootstrap_method', 'controlled_sql')
  );
end $$;

commit;
```

After provisioning:
1. Sign in using that Auth account.
2. Open `/admin/settings`.
3. Set the USD/GHS exchange rate before enabling subscription checkout.
4. Confirm the new bootstrap event appears in `/admin/audit`.
5. Keep this SQL out of public documentation, application routes and client-side code.

Do not grant Super Admin by accepting a role field from public signup metadata. The Auth trigger intentionally assigns every new account the trader role.
