-- Every night, personal details disappear from old trips, and accounts that nobody uses are deleted after a warning.
-- What is removed and when is explained in docs/clean-up.md.

-- The last day that the member opened the app, in Denmark. Only the day, because nothing needs the time.
-- Everyone who is a member already starts counting from today.
alter table public.members add column last_used_on date not null default public.danish_date(public.app_now());

-- The app calls it every time it is opened.
create function public.app_opened() returns void
language sql security definer
set search_path = ''
as $$
  update public.members set last_used_on = public.danish_date(public.app_now())
  where id = auth.uid() and last_used_on < public.danish_date(public.app_now())
$$;

grant execute on function public.app_opened() to authenticated;

-- Accounts that nobody has used for two years, also those that never finished signing up.
-- Deleting can't be undone, so any sign of use counts: opening the app, signing in, or staying signed in. Supabase
-- renews a sign-in while the app is open. That still counts someone if the app never calls app_opened().
-- NEVER open the two views and the table below to the app: they hold email addresses, and decide who is deleted.
create view public.unused_accounts with (security_barrier) as
  select users.id, users.email
  from auth.users
  left join public.members on members.id = users.id
  where greatest(
    members.last_used_on,
    public.danish_date(users.created_at),
    public.danish_date(users.last_sign_in_at),
    (
      select public.danish_date(max(sessions.refreshed_at) at time zone 'UTC')
      from auth.sessions where sessions.user_id = users.id
    )
  ) <= public.danish_date(public.app_now()) - interval '2 years';

-- Who has been sent the email that warns them. Add a row ONLY when the email service has taken the email,
-- because the account is deleted 30 days later. Nothing adds rows until the app can send emails (issue 24).
create table public.unused_account_warnings (
  account_id uuid primary key references auth.users on delete cascade,
  sent_at timestamptz not null default public.app_now()
);
alter table public.unused_account_warnings enable row level security;

-- Who to send that email to.
create view public.accounts_to_warn with (security_barrier) as
  select id, email from public.unused_accounts
  where id not in (select account_id from public.unused_account_warnings);

-- The program at Cloudflare calls the two operations below every night, one after the other. They are separate, so that
-- a problem with one account can't bring back what was removed from the trips. Calling them again does no harm.
-- Supabase stops anything that takes 3 seconds without signing in, so they ask for more time.
create function public.clean_up_trips(sender_key text) returns void
language plpgsql security definer
set search_path = ''
set statement_timeout = '60s'
as $$
declare
  old_trips uuid[];
begin
  perform public.check_sender(sender_key);

  -- Trips that departed at least 30 days ago and still have something personal.
  -- They are locked in the same order as in close_account, so that the two never wait for each other.
  select array_agg(locked.id) into old_trips from (
    select id from public.trips
    where departs_at <= public.app_now() - interval '30 days'
      and (
        driver_id is not null
        or house_number is not null
        or exists (select from public.bookings where bookings.trip_id = trips.id and passenger_id is not null)
        or exists (select from public.trip_news where trip_news.trip_id = trips.id)
        or exists (select from public.messages where messages.trip_id = trips.id)
      )
    order by id
    for no key update
  ) as locked;

  -- The bookings stay, so that they can be counted.
  update public.bookings set passenger_id = null where trip_id = any (old_trips);
  -- One update, because save_news_about_change would tell the passengers about a trip that still has a driver.
  update public.trips set driver_id = null, house_number = null where id = any (old_trips);
  delete from public.messages where trip_id = any (old_trips);
  delete from public.trip_news where trip_id = any (old_trips);
end
$$;

create function public.delete_unused_accounts(sender_key text) returns void
language plpgsql security definer
set search_path = ''
set statement_timeout = '60s'
as $$
declare
  account uuid;
begin
  perform public.check_sender(sender_key);

  -- Someone who has used the app since the warning gets a new one if they stop again.
  delete from public.unused_account_warnings
  where account_id not in (select id from public.unused_accounts);

  for account in
    select account_id from public.unused_account_warnings
    where sent_at <= public.app_now() - interval '30 days'
    order by sent_at
    -- The rest wait for the next night.
    limit 50
  loop
    -- They may be opening the app or signing in at this very moment. Then we wait for it here, and look again after it.
    perform from public.members where id = account for no key update;
    perform from auth.users where id = account for update;
    if exists (select from public.unused_accounts where id = account) then
      perform public.close_account(account);
    end if;
  end loop;
end
$$;

grant execute on function public.clean_up_trips(text), public.delete_unused_accounts(text) to anon;

-- Runs once a day. The owner is warned when it has been missed twice.
insert into public.jobs (name, late_after) values ('clean_up', '49 hours');
