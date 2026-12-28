-- Makes it hard to collect other people's phone numbers and house numbers. See docs/misuse.md.
-- 1. Phone numbers and house numbers are only shown from 24 hours before departure
--
-- Tests of the previous app that look for a phone number or house number more than 24 hours before departure, or
-- where a driver has several trips the same way on one day:
-- previous app may fail: a member books a seat, and then sees how to reach the driver and where to meet
-- previous app may fail: the driver sees who has booked and how to reach them
-- previous app may fail: a driver cancels a trip with a message, and can still reach the passengers
-- previous app may fail: a driver sees which trips are cancelled, and who won’t hear about it
-- previous app may fail: a passenger sees that the seat is given up, and the driver to call
-- previous app may fail: a reminder stays in view while the member looks for trips
-- previous app may fail: a driver who changes a trip sees the passengers without notifications
-- previous app may fail: a driver who cancels sees the same
-- previous app may fail: a passenger who books and then leaves sees the driver, until they go on
-- previous app may fail: Find trips shows one direction by day, soonest first, for all days or one

-- Whether the people on a trip may see how to reach each other. Before that, the views below give an empty text and
-- not null, because the previous version of the app needs a text. It only calculates, and shows no data.
create function public.shows_contact_details(departs_at timestamptz) returns boolean
language sql stable
set search_path = ''
as $$ select departs_at <= public.app_now() + interval '24 hours' $$;

grant execute on function public.shows_contact_details(timestamptz) to authenticated;

-- The rest of this part works as before, apart from that.

-- The trips a member drives, until midnight after the day of the trip, with everyone who has booked.
create or replace view public.trips_i_drive with (security_barrier) as
  select
    id,
    direction,
    departs_at,
    public.estimated_arrival(departs_at) as arrives_at,
    street,
    house_number,
    town,
    seats,
    (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'name', passengers.name,
            'phone', case when public.shows_contact_details(trips.departs_at) then passengers.phone else '' end,
            'gets_notifications', passengers.id in (select member_id from public.members_with_phones)
          )
          order by bookings.id
        ),
        '[]'
      )
      from public.bookings
      join public.members as passengers on passengers.id = bookings.passenger_id
      where bookings.trip_id = trips.id
    ) as passengers
  from public.trips
  where driver_id = (select auth.uid())
    and not is_cancelled
    and public.danish_date(departs_at) >= (select public.danish_date(public.app_now()));

-- The trips a member is a passenger on, until midnight after the day of the trip.
-- NEVER add the other passengers' contact details. Passengers only see each other's names.
create or replace view public.trips_i_joined with (security_barrier) as
  select
    trips.id,
    trips.direction,
    trips.departs_at,
    public.estimated_arrival(trips.departs_at) as arrives_at,
    trips.street,
    case when public.shows_contact_details(trips.departs_at) then trips.house_number else '' end as house_number,
    trips.town,
    drivers.name as driver_name,
    case when public.shows_contact_details(trips.departs_at) then drivers.phone else '' end as driver_phone,
    (
      select coalesce(jsonb_agg(others.name order by other_bookings.id), '[]')
      from public.bookings as other_bookings
      join public.members as others on others.id = other_bookings.passenger_id
      where other_bookings.trip_id = trips.id and other_bookings.passenger_id <> mine.passenger_id
    ) as other_passengers,
    drivers.id in (select member_id from public.members_with_phones) as driver_gets_notifications
  from public.bookings as mine
  join public.trips on trips.id = mine.trip_id
  join public.members as drivers on drivers.id = trips.driver_id
  where mine.passenger_id = (select auth.uid())
    and not trips.is_cancelled
    and public.danish_date(trips.departs_at) >= (select public.danish_date(public.app_now()));

-- The cancelled trips that a member drives or was a passenger on, until departure.
-- `contacts` is who the member may reach: the driver sees the passengers, and a passenger sees ONLY the driver.
-- Passengers see each other's names, in `other_passengers`. If the driver has deleted their account, `contacts` is empty.
create or replace view public.cancelled_trips with (security_barrier) as
  select
    trips.id,
    trips.direction,
    trips.departs_at,
    public.estimated_arrival(trips.departs_at) as arrives_at,
    trips.street,
    case
      when trips.driver_id = (select auth.uid()) or public.shows_contact_details(trips.departs_at)
      then coalesce(trips.house_number, '') else ''
    end as house_number,
    trips.town,
    trips.driver_id is not distinct from (select auth.uid()) as is_mine,
    (
      select news.message from public.trip_news as news where news.trip_id = trips.id and news.kind = 'cancelled'
    ) as message,
    (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'name', people.name,
            'phone', case when public.shows_contact_details(trips.departs_at) then people.phone else '' end,
            'gets_notifications', people.id in (select member_id from public.members_with_phones)
          )
          order by reachable.place
        ),
        '[]'
      )
      from (
        select bookings.passenger_id as id, bookings.id as place
        from public.bookings
        where bookings.trip_id = trips.id and trips.driver_id = (select auth.uid())
        union all
        select trips.driver_id, 0 where trips.driver_id <> (select auth.uid())
      ) as reachable
      join public.members as people on people.id = reachable.id
    ) as contacts,
    (
      select coalesce(jsonb_agg(others.name order by bookings.id), '[]')
      from public.bookings
      join public.members as others on others.id = bookings.passenger_id
      where bookings.trip_id = trips.id
        and trips.driver_id is distinct from (select auth.uid())
        and bookings.passenger_id <> (select auth.uid())
    ) as other_passengers
  from public.trips
  where trips.is_cancelled
    and trips.departs_at > (select public.app_now())
    and (
      trips.driver_id = (select auth.uid())
      or trips.id in (select bookings.trip_id from public.bookings where bookings.passenger_id = (select auth.uid()))
    );

-- Hands out messages to send, as described in 20261228120000_delete_account.sql.
-- NEVER give the house number to anyone who is not on the trip, or before the last 24 hours.
create or replace function public.claim_notifications(sender_key text, most int, only_alerts boolean default false)
returns table (
  message_id bigint, phone_id uuid, endpoint text, p256dh text, auth text, kind text, trip_id uuid,
  direction text, departs_at timestamptz, arrives_at timestamptz, street text, house_number text, town text,
  driver_name text, passenger_name text, written text, overlaps boolean, seats_left int, seconds_left int
)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform public.check_sender(sender_key);

  -- Signing out, or changing the password on another phone, ends a sign-in.
  delete from public.phones
  where not exists (select from auth.sessions where sessions.id = phones.session_id);

  delete from public.deliveries
  using public.messages, public.trips, public.members
  where messages.id = deliveries.message_id and trips.id = messages.trip_id and members.id = messages.member_id
    and (
      (deliveries.attempts >= 12 and deliveries.next_try_at <= public.app_now())
      or case when messages.kind = 'new_trip' then
        trips.departs_at <= public.app_now() or trips.is_cancelled or not members.new_trip_alerts
      else
        -- Someone may still be waiting for a trip that was cancelled just before departure.
        public.estimated_arrival(trips.departs_at) <= public.app_now()
        or (trips.is_cancelled and messages.kind <> 'cancelled')
        -- Someone who has left has no use for the new time, and may no longer see the house number.
        or (messages.kind = 'changed' and not exists (
          select from public.bookings where bookings.trip_id = trips.id and bookings.passenger_id = members.id
        ))
        -- Something newer has been said about the same person on this trip. If a message that was delayed came
        -- after it, a driver could think that someone who has left is coming.
        or exists (
          select from public.messages as newer
          join public.trip_news as newer_news on newer_news.id = newer.news_id
          join public.trip_news as news on news.id = messages.news_id
          where newer.trip_id = messages.trip_id and newer.member_id = messages.member_id
            and newer.id > messages.id and newer_news.member_id = news.member_id
        )
      end
    );

  return query
  with due as (
    select deliveries.message_id, deliveries.phone_id
    from public.deliveries
    join public.messages on messages.id = deliveries.message_id
    join public.trips on trips.id = messages.trip_id
    where deliveries.next_try_at <= public.app_now()
      and (messages.kind = 'new_trip' or not claim_notifications.only_alerts)
    order by messages.kind = 'new_trip', trips.departs_at, deliveries.message_id
    limit claim_notifications.most
    for no key update of deliveries skip locked
  ), claimed as (
    update public.deliveries
    set attempts = deliveries.attempts + 1,
      next_try_at = public.app_now() + least(2 ^ deliveries.attempts, 60) * interval '1 minute'
    from due
    where deliveries.message_id = due.message_id and deliveries.phone_id = due.phone_id
    returning deliveries.message_id, deliveries.phone_id
  )
  select
    messages.id, phones.id, phones.endpoint, phones.p256dh, phones.auth, messages.kind, trips.id,
    trips.direction, trips.departs_at, public.estimated_arrival(trips.departs_at), trips.street,
    case when messages.kind = 'changed' then
      case when public.shows_contact_details(trips.departs_at) then trips.house_number else '' end
    end,
    trips.town,
    coalesce(drivers.name, ''),
    case when messages.kind in ('booked', 'left') then coalesce(people.name, '') end,
    news.message,
    messages.kind = 'changed' and public.has_overlapping_trip(messages.member_id, trips.departs_at, trips.id),
    (trips.seats - (select count(*) from public.bookings where bookings.trip_id = trips.id))::int,
    ceil(extract(epoch from
      case when messages.kind = 'new_trip' then trips.departs_at else public.estimated_arrival(trips.departs_at) end
      - public.app_now()
    ))::int
  from claimed
  join public.messages on messages.id = claimed.message_id
  join public.phones on phones.id = claimed.phone_id
  join public.trips on trips.id = messages.trip_id
  left join public.members as drivers on drivers.id = trips.driver_id
  left join public.trip_news as news on news.id = messages.news_id
  left join public.members as people on people.id = news.member_id
  order by messages.kind = 'new_trip', trips.departs_at, messages.id;
end
$$;

-- 2. A member can book with at most 10 different drivers in 7 days

-- Which drivers someone has booked with in the last 7 days, also if they left again. The person is a scrambled email,
-- as in removed_emails, so that deleting the account and making a new one doesn't start the count again.
create table public.recent_drivers (
  scrambled_email text not null,
  driver_id uuid not null references public.members on delete cascade,
  -- The last time they booked with this driver.
  booked_at timestamptz not null,
  primary key (scrambled_email, driver_id)
);
alter table public.recent_drivers enable row level security;

create index on public.recent_drivers (driver_id);

-- book_seat locks the member first, so two bookings at the same moment can't both pass.
create function public.limit_drivers() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  passenger text := (select public.scrambled_email(users.email) from auth.users where users.id = new.passenger_id);
  driver uuid := (select trips.driver_id from public.trips where trips.id = new.trip_id);
  other_drivers int;
  oldest timestamptz;
begin
  select count(*), min(booked_at) into other_drivers, oldest
  from public.recent_drivers
  where scrambled_email = passenger and driver_id <> driver and booked_at > public.app_now() - interval '7 days';
  if other_drivers >= 10 then
    -- The app tells the member when they can book with someone new.
    raise exception 'too_many_drivers' using detail = to_jsonb(oldest + interval '7 days') #>> '{}';
  end if;

  insert into public.recent_drivers (scrambled_email, driver_id, booked_at)
  values (passenger, driver, public.app_now())
  on conflict (scrambled_email, driver_id) do update set booked_at = excluded.booked_at;
  return new;
end
$$;
create trigger limit_drivers before insert on public.bookings
for each row execute function public.limit_drivers();

-- As before, and the nightly clean-up also forgets who booked with whom.
create or replace function public.clean_up_trips(sender_key text) returns void
language plpgsql security definer
set search_path = ''
set statement_timeout = '60s'
as $$
declare
  old_trips uuid[];
begin
  perform public.check_sender(sender_key);

  delete from public.recent_drivers where booked_at <= public.app_now() - interval '7 days';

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

-- 3. A driver has one trip a day in each direction

-- A cancelled trip counts if somebody had booked it, or a driver could cancel and post again to get new passengers.
-- post_trip and change_trip lock the driver's row first, so two trips at the same moment can't both pass.
create function public.one_trip_a_day() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  -- Drivers who had several trips on one day before this rule can still change the time of them.
  if tg_op = 'UPDATE' and public.danish_date(old.departs_at) = public.danish_date(new.departs_at) then
    return new;
  end if;
  if exists (
    select from public.trips
    where trips.driver_id = new.driver_id
      and trips.direction = new.direction
      and trips.id <> new.id
      and public.danish_date(trips.departs_at) = public.danish_date(new.departs_at)
      and (not trips.is_cancelled or exists (select from public.bookings where bookings.trip_id = trips.id))
  ) then
    raise exception 'one_trip_a_day';
  end if;
  return new;
end
$$;
create trigger one_trip_a_day before insert or update of departs_at on public.trips
for each row execute function public.one_trip_a_day();

-- 4. The owner hears about what may be misuse

-- NEVER open these two views to the app.
create view public.members_with_many_drivers with (security_barrier) as
  select scrambled_email, count(*) as drivers, max(booked_at) as latest
  from public.recent_drivers
  where booked_at > public.app_now() - interval '7 days'
  group by scrambled_email
  having count(*) >= 10;

-- Both drivers who cancel and passengers who leave. The same trip counts once.
create view public.members_who_cancel_a_lot with (security_barrier) as
  select
    member_id,
    count(distinct trip_id) filter (where kind = 'cancelled') as cancelled,
    count(distinct trip_id) filter (where kind = 'left') as has_left,
    max(happened_at) as latest
  from public.trip_news
  where kind in ('cancelled', 'left')
    and member_id is not null
    and happened_at > public.app_now() - interval '7 days'
  group by member_id
  having count(distinct trip_id) >= 5;

-- As before, and the last two kinds are new.
create or replace function public.problems_to_report(sender_key text) returns table (warning text, job text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.check_sender(sender_key);

  -- The fifth try is a quarter of an hour after the first. A message that has waited half an hour for a try
  -- was not even collected.
  if exists (
    select from public.deliveries
    where attempts >= 5 or next_try_at <= public.app_now() - interval '30 minutes'
  ) then
    return query select 'notifications_failing', null::text;
  end if;

  return query
  select 'job_late', jobs.name from public.jobs
  where jobs.finished_at + jobs.late_after <= public.app_now()
  order by jobs.name;

  -- The date makes each day a problem of its own at Sentry, so the owner gets one email a day about each kind and not
  -- one for every report. NEVER send who it is: the owner looks that up with possible_misuse().
  return query
  select distinct 'many_drivers', public.danish_date(latest)::text from public.members_with_many_drivers
  where latest > public.app_now() - interval '2 hours'
  union all
  select distinct 'many_cancellations', public.danish_date(latest)::text from public.members_who_cancel_a_lot
  where latest > public.app_now() - interval '2 hours';
end
$$;

-- Who the last two warnings are about, for the owner. Everything is from the last 7 days.
-- The name is empty if the account is gone. The app can't call this.
create function public.possible_misuse() returns table (
  name text, phone text, member_since date,
  drivers_booked int, trips_cancelled int, trips_left int, last_danish_time timestamp
)
language sql stable security definer
set search_path = ''
as $$
  with accounts as (
    select users.id, public.scrambled_email(users.email) as scrambled_email from auth.users
  ), suspects as (
    select accounts.id, many.drivers, 0::bigint as cancelled, 0::bigint as has_left, many.latest
    from public.members_with_many_drivers as many
    left join accounts on accounts.scrambled_email = many.scrambled_email
    union all
    select member_id, 0, cancelled, has_left, latest from public.members_who_cancel_a_lot
  )
  select
    members.name, members.phone, public.danish_date(members.confirmed_adult_at),
    sum(suspects.drivers)::int, sum(suspects.cancelled)::int, sum(suspects.has_left)::int,
    max(suspects.latest) at time zone 'Europe/Copenhagen'
  from suspects
  left join public.members on members.id = suspects.id
  -- People whose accounts are gone are kept apart.
  group by members.id, case when suspects.id is null then suspects.latest end
  order by max(suspects.latest) desc
$$;
