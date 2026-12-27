-- The rules for names and phone numbers, shared by signing up and by changing the profile.
-- Each returns the tidied value, or refuses with a reason that the app turns into Danish.
-- The app can't call these two itself.
create function public.checked_name(name text) returns text
language plpgsql immutable
set search_path = ''
as $$
declare
  -- Spaces at the ends go, and several in a row become one.
  tidy text := btrim(regexp_replace(name, '[[:space:]\u00a0]+', ' ', 'g'));
begin
  if coalesce(tidy, '') = '' then
    raise exception 'name_missing';
  end if;
  if length(tidy) > 100 then
    raise exception 'name_too_long';
  end if;
  return tidy;
end
$$;

create function public.checked_phone(phone text) returns text
language plpgsql immutable
set search_path = ''
as $$
declare
  tidy text := btrim(regexp_replace(phone, '[[:space:]\u00a0]+', ' ', 'g'));
  digits int := length(regexp_replace(phone, '[^0-9]', '', 'g'));
begin
  -- No phone number in the world has more than 15 digits.
  if tidy is null or tidy !~ '^[0-9 ()+.-]+$' or digits not between 8 and 15 then
    raise exception 'phone_invalid';
  end if;
  return tidy;
end
$$;

-- Works as before, but with the shared rules above.
create or replace function public.complete_sign_up(name text, phone text, is_adult boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  tidy_name text := public.checked_name(name);
  tidy_phone text := public.checked_phone(phone);
begin
  if is_adult is not true then
    raise exception 'not_adult';
  end if;

  insert into public.members (id, name, phone, confirmed_adult_at)
  values (auth.uid(), tidy_name, tidy_phone, public.app_now())
  on conflict (id) do nothing;
  if not found then
    raise exception 'already_a_member';
  end if;
end
$$;

-- Changes the member's own name and phone number. When it refuses, nothing is saved.
create function public.update_my_profile(name text, phone text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  tidy_name text := public.checked_name(name);
  tidy_phone text := public.checked_phone(phone);
begin
  update public.members set name = tidy_name, phone = tidy_phone where id = auth.uid();
  if not found then
    raise exception 'not_a_member';
  end if;
end
$$;

grant execute on function public.update_my_profile(text, text) to authenticated;
