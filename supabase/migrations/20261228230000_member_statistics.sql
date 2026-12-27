-- Figures on how far people get and whether they keep using the app, for the owner. See docs/statistics.md.

-- One line each time somebody takes one of the steps, with the month and nothing else. The lines stay when the member
-- is gone, because they don't say who it was. NEVER add who, or a more exact time.
-- Lines are only added, never changed, so that people who sign up at the same moment don't wait for each other.
create table public.counted_steps (
  month text not null,
  step text not null check (step in (
    'asked_for_a_code', 'typed_the_code', 'finished_sign_up',
    'offered_first_trip', 'booked_first_seat', 'got_started',
    'opened_app', 'closed_account'
  ))
);
alter table public.counted_steps enable row level security;

create function public.count_step(step text) returns void
language sql security definer
set search_path = ''
as $$
  insert into public.counted_steps (month, step)
  values (to_char(public.app_now() at time zone 'Europe/Copenhagen', 'YYYY-MM'), count_step.step)
$$;

-- Old trips lose the link to their passengers, so without this nobody could tell a first booking from a tenth.
alter table public.members add column has_booked boolean not null default false;
update public.members set has_booked = true
where id in (select passenger_id from public.bookings);

-- The first two steps of signing up are at Supabase's sign-in. Someone who signs in again takes neither.
create function public.count_code_steps() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.count_step('asked_for_a_code');
    if new.email_confirmed_at is not null then
      perform public.count_step('typed_the_code');
    end if;
  elsif old.email_confirmed_at is null and new.email_confirmed_at is not null then
    perform public.count_step('typed_the_code');
  end if;
  return null;
end
$$;

create trigger count_code_steps after insert or update of email_confirmed_at on auth.users
for each row execute function public.count_code_steps();

create function public.count_member_steps() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.count_step('finished_sign_up');
    perform public.count_step('opened_app');
    return null;
  end if;
  if tg_op = 'DELETE' then
    perform public.count_step('closed_account');
    return null;
  end if;

  if date_trunc('month', new.last_used_on) > date_trunc('month', old.last_used_on) then
    perform public.count_step('opened_app');
  end if;
  -- post_trip fills in last_seats the first time a member offers a trip.
  if old.last_seats is null and new.last_seats is not null then
    perform public.count_step('offered_first_trip');
  end if;
  if new.has_booked and not old.has_booked then
    perform public.count_step('booked_first_seat');
  end if;
  if old.last_seats is null and not old.has_booked and (new.last_seats is not null or new.has_booked) then
    perform public.count_step('got_started');
  end if;
  return null;
end
$$;

create trigger count_member_steps after insert or delete or update of last_used_on, last_seats, has_booked on public.members
for each row execute function public.count_member_steps();

-- book_seat has already locked the member, so this never makes anyone wait.
create function public.remember_first_booking() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.members set has_booked = true where id = new.passenger_id and not has_booked;
  return null;
end
$$;

create trigger remember_first_booking after insert on public.bookings
for each row execute function public.remember_first_booking();

-- One line for each month, with the newest first. NEVER open it to the app.
create view public.member_statistics with (security_barrier) as
  select
    month,
    count(*) filter (where step = 'asked_for_a_code') as asked_for_a_code,
    count(*) filter (where step = 'typed_the_code') as typed_the_code,
    count(*) filter (where step = 'finished_sign_up') as finished_sign_up,
    count(*) filter (where step = 'offered_first_trip') as offered_first_trip,
    count(*) filter (where step = 'booked_first_seat') as booked_first_seat,
    count(*) filter (where step = 'got_started') as got_started,
    count(*) filter (where step = 'opened_app') as opened_app,
    count(*) filter (where step = 'closed_account') as closed_account
  from public.counted_steps
  group by month
  order by month desc;

-- As before, and the last column is new: the trips that ran with at least one passenger.
create or replace view public.statistics with (security_barrier) as
  select
    to_char(trips.departs_at at time zone 'Europe/Copenhagen', 'YYYY-MM') as month,
    trips.direction,
    count(*) as trips_posted,
    count(*) filter (where trips.is_cancelled) as trips_cancelled,
    -- Seats on a cancelled trip helped nobody, so only trips that ran are counted.
    coalesce(sum(trips.seats) filter (where not trips.is_cancelled), 0) as seats_offered,
    coalesce(sum(booked.seats) filter (where not trips.is_cancelled), 0)::bigint as seats_booked,
    count(*) filter (where not trips.is_cancelled and booked.seats > 0) as trips_with_passengers
  from public.trips
  cross join lateral (
    select count(*) as seats from public.bookings where bookings.trip_id = trips.id
  ) as booked
  where trips.departs_at <= (select public.app_now())
  group by 1, 2
  order by 1 desc, 2;
