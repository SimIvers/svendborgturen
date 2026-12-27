-- Members reach each other by phone, so nobody sees anyone else's email any more, and phone numbers must be Danish.

-- Accepts 8 digits, however they are spaced, with or without Denmark's country code in front.
-- Every number is saved the same way: 12 34 56 78. The app has the same rule in src/details.ts.
create or replace function public.checked_phone(phone text) returns text
language plpgsql immutable
set search_path = ''
as $$
declare
  digits text := substring(
    regexp_replace(phone, '[[:space:]\u00a0().-]', '', 'g') from '^(?:\+45|0045)?([0-9]{8})$'
  );
begin
  if digits is null then
    raise exception 'phone_invalid';
  end if;
  return regexp_replace(digits, '^(..)(..)(..)(..)$', '\1 \2 \3 \4');
end
$$;

-- Numbers saved under the old rule. Those that aren't Danish stay as they are,
-- and the member must give a Danish one the next time they change their profile.
update public.members
set phone = public.checked_phone(phone)
where regexp_replace(phone, '[[:space:]\u00a0().-]', '', 'g') ~ '^(\+45|0045)?[0-9]{8}$';

-- The three views below work as before, but without emails. NEVER add an email to them.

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
        jsonb_agg(jsonb_build_object('name', passengers.name, 'phone', passengers.phone) order by bookings.id),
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

-- The cancelled trips that a member drives or was a passenger on, until departure.
-- `contacts` is who the member may reach: the driver sees the passengers, and a passenger sees ONLY the driver.
-- Passengers see each other's names, in `other_passengers`.
create or replace view public.cancelled_trips with (security_barrier) as
  select
    trips.id,
    trips.direction,
    trips.departs_at,
    public.estimated_arrival(trips.departs_at) as arrives_at,
    trips.street,
    trips.house_number,
    trips.town,
    trips.driver_id = (select auth.uid()) as is_mine,
    (
      select news.message from public.trip_news as news where news.trip_id = trips.id and news.kind = 'cancelled'
    ) as message,
    (
      select coalesce(
        jsonb_agg(jsonb_build_object('name', people.name, 'phone', people.phone) order by reachable.place),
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
        and trips.driver_id <> (select auth.uid())
        and bookings.passenger_id <> (select auth.uid())
    ) as other_passengers
  from public.trips
  where trips.is_cancelled
    and trips.departs_at > (select public.app_now())
    and (
      trips.driver_id = (select auth.uid())
      or trips.id in (select bookings.trip_id from public.bookings where bookings.passenger_id = (select auth.uid()))
    );

-- The trips a member is a passenger on, until midnight after the day of the trip.
-- NEVER add the other passengers' contact details. Passengers only see each other's names.
-- Postgres can't take a column out of a view, so this one is made again.
drop view public.trips_i_joined;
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
    (
      select coalesce(jsonb_agg(others.name order by other_bookings.id), '[]')
      from public.bookings as other_bookings
      join public.members as others on others.id = other_bookings.passenger_id
      where other_bookings.trip_id = trips.id and other_bookings.passenger_id <> mine.passenger_id
    ) as other_passengers
  from public.bookings as mine
  join public.trips on trips.id = mine.trip_id
  join public.members as drivers on drivers.id = trips.driver_id
  where mine.passenger_id = (select auth.uid())
    and not trips.is_cancelled
    and public.danish_date(trips.departs_at) >= (select public.danish_date(public.app_now()));

grant select on public.trips_i_joined to authenticated;
