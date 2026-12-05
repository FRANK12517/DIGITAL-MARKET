-- Harden trader shop identity and ownership. The existing auth.users trigger creates
-- the individual trial using auth.users.created_at + interval '3 months'.
create unique index if not exists shops_slug_lower_unique on public.shops (lower(slug));
alter table public.shops
  add constraint shops_name_length_check check (char_length(trim(name)) between 2 and 100),
  add constraint shops_slug_format_check check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

create or replace function public.prevent_shop_owner_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.trader_id is distinct from old.trader_id and not public.is_super_admin() then
    raise exception 'Shop ownership cannot be changed';
  end if;
  return new;
end;
$$;
drop trigger if exists protect_shop_owner on public.shops;
create trigger protect_shop_owner before update on public.shops
for each row execute procedure public.prevent_shop_owner_change();
