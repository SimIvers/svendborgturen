-- The owner can remove a member who misuses the app. It does the same as deleting an account, and the same email can't
-- sign up again. How the owner does it: docs/removing-a-member.md. NEVER run it through GitHub, where logs are public.

-- Emails that can't sign up again, scrambled so that nobody can read them, or check whether a certain email is here.
-- NEVER add who it was, when or why.
create table public.removed_emails (
  scrambled_email text primary key
);
alter table public.removed_emails enable row level security;

-- The secret key for scrambling. The database makes it here, and nobody ever sees it. Supabase's Vault keeps it locked,
-- with a key that is not in the database. So a copy of the database alone can't be used to guess the emails.
select vault.create_secret(
  encode(extensions.gen_random_bytes(32), 'hex'), 'removed_emails_key', 'Scrambles the emails of removed members'
);

-- The same email always gives the same result. The app can't call this.
create function public.scrambled_email(email text) returns text
language plpgsql stable
set search_path = ''
as $$
declare
  secret_key text := (select decrypted_secret from vault.decrypted_secrets where name = 'removed_emails_key');
begin
  -- Without this, a lost key would quietly let everyone who was removed back in.
  if secret_key is null then
    raise exception 'removed_emails_key_missing';
  end if;
  return encode(extensions.hmac(lower(btrim(scrambled_email.email)), secret_key, 'sha256'), 'hex');
end
$$;

-- What removing someone would do: one line for each upcoming trip that ends for them, or one line without a trip.
-- `search` is a whole email, a Danish phone number or part of a name. Several people may match, so look closely.
-- `passengers` counts everyone with a booking on the trip. `to_call` is who might not see the message in time: people
-- without notifications, and everyone if the trip leaves within 30 minutes, as in src/DeleteAccount.tsx. "stable" makes Postgres refuse any change from in here.
-- The app can't call this.
create function public.preview_removal(search text) returns table (
  member_id uuid, name text, phone text, member_since date,
  role text, direction text, departs_danish_time timestamp, street text, passengers int, to_call text
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  wanted text := lower(btrim(preview_removal.search));
  wanted_phone text;
begin
  if coalesce(length(wanted), 0) < 2 then
    raise exception 'search_too_short';
  end if;
  if wanted ~ '^[0-9 ().+-]+$' then
    begin
      wanted_phone := public.checked_phone(wanted);
    exception when raise_exception then
      -- Not a whole phone number, so it finds nobody.
      null;
    end;
  end if;

  return query
  select
    members.id, members.name, members.phone, public.danish_date(members.confirmed_adult_at),
    case when trips.id is null then null when trips.driver_id = members.id then 'driver' else 'passenger' end,
    trips.direction, trips.departs_at at time zone 'Europe/Copenhagen', trips.street,
    case when trips.id is not null then
      (select count(*)::int from public.bookings where bookings.trip_id = trips.id)
    end,
    (
      select string_agg(people.name || ' ' || people.phone, ', ' order by people.name, people.id)
      from public.members as people
      where (
          people.id = trips.driver_id
          or trips.driver_id = members.id
            and people.id in (select bookings.passenger_id from public.bookings where bookings.trip_id = trips.id)
        )
        and people.id <> members.id
        and (
          trips.departs_at <= public.app_now() + interval '30 minutes'
          or people.id not in (select reachable.member_id from public.members_with_phones as reachable)
        )
    )
  from public.members
  join auth.users on users.id = members.id
  left join public.trips on not trips.is_cancelled
    and trips.departs_at > public.app_now()
    and (
      trips.driver_id = members.id
      or trips.id in (select bookings.trip_id from public.bookings where bookings.passenger_id = members.id)
    )
  where lower(users.email) = wanted
    or members.phone = wanted_phone
    or position(wanted in lower(members.name)) > 0
  order by members.name, members.id, trips.departs_at;
end
$$;

-- Removes a member. The name must be the one from the preview, so that a wrong id removes nobody.
-- The app can't call this.
create function public.remove_member(member_id uuid, name text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  found_name text;
begin
  -- Locks the member first, as close_account does.
  select members.name into found_name from public.members
  where members.id = remove_member.member_id for no key update;
  if not found then
    raise exception 'member_not_found';
  end if;
  if found_name is distinct from remove_member.name then
    raise exception 'name_does_not_match';
  end if;

  insert into public.removed_emails (scrambled_email)
  select public.scrambled_email(users.email) from auth.users where users.id = remove_member.member_id
  on conflict do nothing;
  perform public.close_account(remove_member.member_id);
end
$$;

-- Works as before, but refuses the email of someone who was removed. The person has already proved that the email is
-- theirs, so nobody can use this to find out whether someone else was removed.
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
  if exists (
    select from public.removed_emails
    where scrambled_email = (select public.scrambled_email(users.email) from auth.users where users.id = auth.uid())
  ) then
    raise exception 'email_refused';
  end if;

  insert into public.members (id, name, phone, confirmed_adult_at)
  values (auth.uid(), tidy_name, tidy_phone, public.app_now())
  on conflict (id) do nothing;
  if not found then
    raise exception 'already_a_member';
  end if;
end
$$;
