-- One passenger's seat on one trip. The app can't open this table. It reads the views below,
-- and adds bookings with book_seat().
create table public.bookings (
  -- Only gives the order that people booked in.
  id bigint generated always as identity primary key,
  trip_id uuid not null references public.trips on delete cascade,
  passenger_id uuid not null references public.members on delete cascade,
  unique (trip_id, passenger_id)
);
alter table public.bookings enable row level security;

create index on public.bookings (passenger_id);

-- What any member may see of trips that have not departed. NEVER add the house number, or how to reach the driver:
-- docs/adr/0002-booking-reveals-details.md. It is empty until they have finished signing up.
-- Bookings now take seats, and the last column is new.
create or replace view public.upcoming_trips with (security_barrier) as
  select
    trips.id,
    trips.direction,
    trips.departs_at,
    public.estimated_arrival(trips.departs_at) as arrives_at,
    trips.street,
    trips.town,
    drivers.name as driver_name,
    (trips.seats - (select count(*) from public.bookings where bookings.trip_id = trips.id))::smallint as seats_left,
    trips.driver_id = (select auth.uid()) as is_mine,
    exists (
      select from public.bookings where bookings.trip_id = trips.id and bookings.passenger_id = (select auth.uid())
    ) as is_booked
  from public.trips
  join public.members as drivers on drivers.id = trips.driver_id
  where trips.departs_at > (select public.app_now())
    and exists (select from public.members where id = (select auth.uid()));

-- The trips a member drives, until midnight after the day of the trip. The last column is new:
-- everyone who has booked, with their contact details, because the driver must be able to reach them.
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
          jsonb_build_object('name', passengers.name, 'phone', passengers.phone, 'email', accounts.email)
          order by bookings.id
        ),
        '[]'
      )
      from public.bookings
      join public.members as passengers on passengers.id = bookings.passenger_id
      join auth.users as accounts on accounts.id = bookings.passenger_id
      where bookings.trip_id = trips.id
    ) as passengers
  from public.trips
  where driver_id = (select auth.uid())
    and public.danish_date(departs_at) >= (select public.danish_date(public.app_now()));

-- The trips a member is a passenger on, until midnight after the day of the trip.
-- NEVER add the other passengers' contact details. Passengers only see each other's names.
create view public.trips_i_joined with (security_barrier) as
  select
    trips.id,
    trips.direction,
    trips.departs_at,
    public.estimated_arrival(trips.departs_at) as arrives_at,
    trips.street,
    trips.house_number,
    trips.town,
    drivers.name as driver_name,
    drivers.phone as driver_phone,
    driver_accounts.email as driver_email,
    (
      select coalesce(jsonb_agg(others.name order by other_bookings.id), '[]')
      from public.bookings as other_bookings
      join public.members as others on others.id = other_bookings.passenger_id
      where other_bookings.trip_id = trips.id and other_bookings.passenger_id <> mine.passenger_id
    ) as other_passengers
  from public.bookings as mine
  join public.trips on trips.id = mine.trip_id
  join public.members as drivers on drivers.id = trips.driver_id
  join auth.users as driver_accounts on driver_accounts.id = trips.driver_id
  where mine.passenger_id = (select auth.uid())
    and public.danish_date(trips.departs_at) >= (select public.danish_date(public.app_now()));

grant select on public.trips_i_joined to authenticated;

-- Whether the signed-in member drives or rides on a trip that overlaps one departing at this moment.
-- Lock the member's row first, as post_trip and book_seat do, or two at the same moment can both pass.
-- The app can't call this itself.
create function public.is_on_overlapping_trip(departs timestamptz) returns boolean
language sql stable
set search_path = ''
as $$
  select exists (
    select from public.trips
    where (
        trips.driver_id = auth.uid()
        or trips.id in (select bookings.trip_id from public.bookings where bookings.passenger_id = auth.uid())
      )
      -- The moment a period ends is not part of it, so one trip may start exactly when another ends.
      and tstzrange(trips.departs_at, public.estimated_arrival(trips.departs_at))
        && tstzrange(departs, public.estimated_arrival(departs))
  )
$$;

-- Books a seat for the signed-in member. When it refuses, nothing is saved,
-- and the error message is one of the reasons below.
create function public.book_seat(trip_id uuid, will_contact_driver boolean default false) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  trip public.trips;
begin
  -- Makes a member's trips wait for each other, like in post_trip. Always lock the member before the trip.
  perform from public.members where id = auth.uid() for no key update;
  if not found then
    raise exception 'not_a_member';
  end if;

  -- Makes everyone who books this trip wait for each other, so that only one gets the last seat.
  select * into trip from public.trips where id = book_seat.trip_id for no key update;
  if not found then
    raise exception 'trip_not_found';
  end if;
  if trip.driver_id = auth.uid() then
    raise exception 'own_trip';
  end if;
  if exists (select from public.bookings as b where b.trip_id = trip.id and b.passenger_id = auth.uid()) then
    raise exception 'already_booked';
  end if;
  if trip.departs_at <= public.app_now() then
    raise exception 'trip_departed';
  end if;
  if (select count(*) from public.bookings as b where b.trip_id = trip.id) >= trip.seats then
    raise exception 'trip_full';
  end if;
  if public.is_on_overlapping_trip(trip.departs_at) then
    raise exception 'booking_overlaps';
  end if;
  -- The driver may already be on the way out of the door, and must hear about it by phone.
  if trip.departs_at <= public.app_now() + interval '30 minutes' and will_contact_driver is not true then
    raise exception 'contact_needed';
  end if;

  insert into public.bookings (trip_id, passenger_id) values (trip.id, auth.uid());
end
$$;

grant execute on function public.book_seat(uuid, boolean) to authenticated;

-- Works as before, but a trip the member has booked counts as well when it checks for overlap.
create or replace function public.post_trip(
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

  if public.is_on_overlapping_trip(departs) then
    raise exception 'trip_overlaps';
  end if;

  insert into public.trips (driver_id, direction, departs_at, street, house_number, town, seats)
  values (auth.uid(), direction, departs, street, house_number, town, seats);
  update public.members set last_seats = post_trip.seats where id = auth.uid();
end
$$;
