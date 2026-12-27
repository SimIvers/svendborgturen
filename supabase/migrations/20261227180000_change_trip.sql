-- The previous version had no way to leave out a trip, which is needed when that trip is the one being changed.
drop function public.is_on_overlapping_trip(timestamptz);

-- Whether the signed-in member drives or rides on a trip that overlaps one departing at this moment.
-- Lock the member's row first, as post_trip and book_seat do, or two at the same moment can both pass.
-- The app can't call this itself.
create function public.is_on_overlapping_trip(departs timestamptz, except_trip uuid default null) returns boolean
language sql stable
set search_path = ''
as $$
  select exists (
    select from public.trips
    where (
        trips.driver_id = auth.uid()
        or trips.id in (select bookings.trip_id from public.bookings where bookings.passenger_id = auth.uid())
      )
      and trips.id is distinct from except_trip
      -- The moment a period ends is not part of it, so one trip may start exactly when another ends.
      and tstzrange(trips.departs_at, public.estimated_arrival(trips.departs_at))
        && tstzrange(departs, public.estimated_arrival(departs))
  )
$$;

-- The rules that a trip must follow both when it is posted and when it is changed. The day and time are Danish.
-- Returns the moment it departs, or refuses with one of the reasons below. The app can't call this itself.
create function public.check_trip(
  day date, departure time, street text, house_number text, town text, seats int
) returns timestamptz
language plpgsql stable
set search_path = ''
as $$
declare
  danish_time timestamp := day + departure;
  -- In the hour that comes twice when summer time ends, this is the second one.
  departs timestamptz := danish_time at time zone 'Europe/Copenhagen';
begin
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
  return departs;
end
$$;

-- Works as before. Most of its rules have moved to check_trip.
create or replace function public.post_trip(
  direction text, day date, departure time, street text, house_number text, town text, seats int
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  departs timestamptz;
begin
  -- Makes a member's trips wait for each other, so that two at the same moment can't both pass the check for overlap.
  perform from public.members where id = auth.uid() for no key update;
  if not found then
    raise exception 'not_a_member';
  end if;

  if direction is null or direction not in ('to_nyborg', 'from_nyborg') then
    raise exception 'direction_invalid';
  end if;
  departs := public.check_trip(day, departure, street, house_number, town, seats);
  if public.is_on_overlapping_trip(departs) then
    raise exception 'trip_overlaps';
  end if;

  insert into public.trips (driver_id, direction, departs_at, street, house_number, town, seats)
  values (auth.uid(), direction, departs, street, house_number, town, seats);
  update public.members set last_seats = post_trip.seats where id = auth.uid();
end
$$;

-- Changes a trip that the signed-in member drives. Passengers keep their seats. The direction can't be changed.
-- Returns the number of passengers, so that the app can tell the driver to let them know.
-- When it refuses, nothing is saved, and the error message is one of the reasons below or in check_trip.
create function public.change_trip(
  trip_id uuid, day date, departure time, street text, house_number text, town text, seats int
) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  trip public.trips;
  departs timestamptz;
  booked int;
begin
  -- Makes a member's trips wait for each other, like in post_trip. Always lock the member before the trip.
  perform from public.members where id = auth.uid() for no key update;
  if not found then
    raise exception 'not_a_member';
  end if;

  -- Makes bookings of this trip wait, so that nobody books a seat or a day that is being taken away.
  select * into trip from public.trips where id = change_trip.trip_id and driver_id = auth.uid() for no key update;
  if not found then
    raise exception 'trip_not_found';
  end if;
  if trip.departs_at <= public.app_now() then
    raise exception 'trip_departed';
  end if;

  departs := public.check_trip(day, departure, street, house_number, town, seats);
  select count(*) into booked from public.bookings as b where b.trip_id = trip.id;
  if booked > 0 and day <> public.danish_date(trip.departs_at) then
    raise exception 'day_locked';
  end if;
  if seats < booked then
    raise exception 'seats_booked';
  end if;
  -- Someone else's change may have made two of the driver's trips overlap. That must not stop them from changing
  -- the address or the seats.
  if departs <> trip.departs_at and public.is_on_overlapping_trip(departs, trip.id) then
    raise exception 'trip_overlaps';
  end if;

  update public.trips
  set
    departs_at = departs,
    street = change_trip.street,
    house_number = change_trip.house_number,
    town = change_trip.town,
    seats = change_trip.seats
  where id = trip.id;
  return booked;
end
$$;

grant execute on function public.change_trip(uuid, date, time, text, text, text, int) to authenticated;
