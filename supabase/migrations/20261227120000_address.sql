-- A member may add an address, which is filled in when they post a trip. The three parts are kept apart,
-- so that the house number can be hidden from people who have not booked.
-- The town includes the postcode and, where the official address has one, the local place:
-- '5700 Svendborg' or 'Thurø, 5700 Svendborg'.
alter table public.members
  add column street text,
  add column house_number text,
  add column town text,
  add constraint whole_address_or_none check (num_nulls(street, house_number, town) in (0, 3));

create or replace view public.my_profile with (security_barrier) as
  select name, phone, street, house_number, town from public.members where id = (select auth.uid());

-- Refuses anything that doesn't look like an official address. Nothing at all is fine.
-- The app makes sure that the address was picked from the suggestions. The database can't look it up.
-- The app can't call this itself.
create function public.check_address(street text, house_number text, town text) returns void
language plpgsql immutable
set search_path = ''
as $$
begin
  if num_nulls(street, house_number, town) = 3 then
    return;
  end if;
  if num_nulls(street, house_number, town) > 0
    or btrim(street) = '' or length(street) > 100
    or house_number !~ '^[0-9]{1,3}[A-Z]?$'
    or town !~ '^(.+, )?[0-9]{4} .+$' or length(town) > 100
  then
    raise exception 'address_invalid';
  end if;
end
$$;

-- The two operations below take an address as well. The ones without an address stay for the previous version
-- of the app, which must keep working. Remove them in a later release.
create function public.complete_sign_up(
  name text, phone text, is_adult boolean, street text, house_number text, town text
) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.check_address(street, house_number, town);
  perform public.complete_sign_up(name, phone, is_adult);
  update public.members as m
  set street = complete_sign_up.street, house_number = complete_sign_up.house_number, town = complete_sign_up.town
  where m.id = auth.uid();
end
$$;

grant execute on function public.complete_sign_up(text, text, boolean, text, text, text) to authenticated;

create function public.update_my_profile(
  name text, phone text, street text, house_number text, town text
) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.check_address(street, house_number, town);
  perform public.update_my_profile(name, phone);
  update public.members as m
  set street = update_my_profile.street, house_number = update_my_profile.house_number, town = update_my_profile.town
  where m.id = auth.uid();
end
$$;

grant execute on function public.update_my_profile(text, text, text, text, text) to authenticated;
