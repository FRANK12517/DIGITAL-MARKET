-- Permit explicit bootstrap only from a privileged SQL session with a transaction-local opt-in.
create or replace function public.prevent_profile_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role is distinct from old.role
     and not public.is_super_admin()
     and not (
       session_user in ('postgres', 'supabase_admin')
       and current_setting('app.super_admin_bootstrap', true) = 'on'
     ) then
    raise exception 'Only a Super Administrator can change account roles';
  end if;
  return new;
end;
$$;
