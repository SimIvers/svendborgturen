-- Everyone who has finished signing up. The email address stays with Supabase's sign-in (auth.users).
-- The app can't open this table. It uses the view and the operation below.
create table public.members (
  id uuid primary key references auth.users on delete cascade,
  name text not null,
  phone text not null,
  confirmed_adult_at timestamptz not null
);
alter table public.members enable row level security;

-- What a member may read about themselves. It is empty until they have finished signing up.
create view public.my_profile with (security_barrier) as
  select name, phone from public.members where id = (select auth.uid());

grant select on public.my_profile to authenticated;

-- The last step of signing up. When it refuses, nothing is saved,
-- and the error message is one of the reasons below, which the app turns into Danish.
create function public.complete_sign_up(name text, phone text, is_adult boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  -- Spaces at the ends go, and several in a row become one.
  tidy_name text := btrim(regexp_replace(name, '[[:space:]\u00a0]+', ' ', 'g'));
  tidy_phone text := btrim(regexp_replace(phone, '[[:space:]\u00a0]+', ' ', 'g'));
  digits int := length(regexp_replace(phone, '[^0-9]', '', 'g'));
begin
  if coalesce(tidy_name, '') = '' then
    raise exception 'name_missing';
  end if;
  if length(tidy_name) > 100 then
    raise exception 'name_too_long';
  end if;
  -- No phone number in the world has more than 15 digits.
  if tidy_phone is null or tidy_phone !~ '^\+?[0-9 ()-]+$' or digits not between 8 and 15 then
    raise exception 'phone_invalid';
  end if;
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

grant execute on function public.complete_sign_up(text, text, boolean) to authenticated;
