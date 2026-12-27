-- Every posted trip. The app can't open this table. It reads the two views below, and adds trips with post_trip().
create table public.trips (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.members on delete cascade,
  direction text not null check (direction in ('to_nyborg', 'from_nyborg')),
  departs_at timestamptz not null,
  -- The end that isn't Nyborg station.
  street text not null,
  house_number text not null,
  town text not null,
  seats smallint not null check (seats between 1 and 8)
);
alter table public.trips enable row level security;

create index on public.trips (driver_id, departs_at);
create index on public.trips (departs_at);

-- The arrival is always worked out here and never stored. The app has the same 40 minutes in src/time.ts,
-- only to show the arrival before a trip is posted.
create function public.estimated_arrival(departs_at timestamptz) returns timestamptz
language sql stable
set search_path = ''
as $$ select departs_at + interval '40 minutes' $$;

-- The date in Denmark at a given moment.
create function public.danish_date(moment timestamptz) returns date
language sql stable
set search_path = ''
as $$ select (moment at time zone 'Europe/Copenhagen')::date $$;

-- The views below use these two on behalf of the member. They only calculate, and show no data.
grant execute on function public.estimated_arrival(timestamptz), public.danish_date(timestamptz) to authenticated;

-- What any member may see of trips that have not departed. NEVER add the house number, or how to reach the driver:
-- docs/adr/0002-booking-reveals-details.md. It is empty until they have finished signing up.
create view public.upcoming_trips with (security_barrier) as
  select
    trips.id,
    trips.direction,
    trips.departs_at,
    public.estimated_arrival(trips.departs_at) as arrives_at,
    trips.street,
    trips.town,
    drivers.name as driver_name,
    trips.seats as seats_left,
    trips.driver_id = (select auth.uid()) as is_mine
  from public.trips
  join public.members as drivers on drivers.id = trips.driver_id
  where trips.departs_at > (select public.app_now())
    and exists (select from public.members where id = (select auth.uid()));

grant select on public.upcoming_trips to authenticated;

-- The trips a member drives, until midnight after the day of the trip.
create view public.trips_i_drive with (security_barrier) as
  select
    id,
    direction,
    departs_at,
    public.estimated_arrival(departs_at) as arrives_at,
    street,
    house_number,
    town,
    seats
  from public.trips
  where driver_id = (select auth.uid())
    and public.danish_date(departs_at) >= (select public.danish_date(public.app_now()));

grant select on public.trips_i_drive to authenticated;

-- The number of seats on the member's last trip, to fill in on the next one.
-- It is kept here because trips lose their link to the driver after 30 days.
alter table public.members add column last_seats smallint;

create or replace view public.my_profile with (security_barrier) as
  select name, phone, street, house_number, town, last_seats from public.members where id = (select auth.uid());

-- Posts a trip with the signed-in member as the driver. The day and time are Danish.
-- When it refuses, nothing is saved, and the error message is one of the reasons below.
create function public.post_trip(
  direction text, day date, departure time, street text, house_number text, town text, seats int
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  danish_time timestamp := day + departure;
  -- In the hour that comes twice when summer time ends, this is the second one.
  departs timestamptz := danish_time at time zone 'Europe/Copenhagen';
begin
  -- Makes a member's trips wait for each other, so that two at the same moment can't both pass the check for overlap.
  perform from public.members where id = auth.uid() for no key update;
  if not found then
    raise exception 'not_a_member';
  end if;

  if direction is null or direction not in ('to_nyborg', 'from_nyborg') then
    raise exception 'direction_invalid';
  end if;
  if day is null then
    raise exception 'day_missing';
  end if;
  if departure is null then
    raise exception 'time_missing';
  end if;
  if departs <= public.app_now() then
    raise exception 'trip_in_past';
  end if;
  if day > public.danish_date(public.app_now()) + interval '1 year' then
    raise exception 'trip_too_far_ahead';
  end if;
  -- When summer time begins, the time from 2 to 3 at night doesn't exist.
  if departs at time zone 'Europe/Copenhagen' <> danish_time then
    raise exception 'time_skipped';
  end if;
  if num_nulls(street, house_number, town) = 3 then
    raise exception 'address_missing';
  end if;
  perform public.check_address(street, house_number, town);
  if seats is null or seats not between 1 and 8 then
    raise exception 'seats_invalid';
  end if;

  -- The moment a period ends is not part of it, so one trip may start exactly when another ends.
  if exists (
    select from public.trips as other
    where other.driver_id = auth.uid()
      and tstzrange(other.departs_at, public.estimated_arrival(other.departs_at))
        && tstzrange(departs, public.estimated_arrival(departs))
  ) then
    raise exception 'trip_overlaps';
  end if;

  insert into public.trips (driver_id, direction, departs_at, street, house_number, town, seats)
  values (auth.uid(), direction, departs, street, house_number, town, seats);
  update public.members set last_seats = post_trip.seats where id = auth.uid();
end
$$;

grant execute on function public.post_trip(text, date, time, text, text, text, int) to authenticated;
