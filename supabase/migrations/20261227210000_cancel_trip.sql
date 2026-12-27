-- A driver can cancel a trip for everyone on it. The bookings are kept, because they decide who still sees the trip.
alter table public.trips add column is_cancelled boolean not null default false;

-- The driver's message to the passengers is saved with the other news about the trip.
alter table public.trip_news drop constraint trip_news_kind_check;
alter table public.trip_news add constraint trip_news_kind_check check (kind in ('left', 'cancelled'));

-- Cancels a trip that the signed-in member drives, for everyone on it. It can't be undone.
-- When it refuses, nothing is changed, and the error message is one of the reasons below.
create function public.cancel_trip(trip_id uuid, message text default null) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  trip public.trips;
begin
  -- Always lock the member before the trip, as book_seat does, or two operations could wait for each other forever.
  perform from public.members where id = auth.uid() for no key update;
  -- Makes everything that happens on this trip wait in line, so that nobody gets a seat while it is being cancelled.
  select * into trip from public.trips where id = cancel_trip.trip_id and driver_id = auth.uid() for no key update;
  if not found then
    raise exception 'trip_not_found';
  end if;
  -- Checked before the time, so that a driver who tries again after a lost answer learns that it is cancelled.
  if trip.is_cancelled then
    raise exception 'trip_cancelled';
  end if;
  if trip.departs_at <= public.app_now() then
    raise exception 'trip_departed';
  end if;

  update public.trips set is_cancelled = true where id = trip.id;
  insert into public.trip_news (trip_id, member_id, kind, message)
  values (trip.id, auth.uid(), 'cancelled', public.checked_message(cancel_trip.message));
end
$$;

grant execute on function public.cancel_trip(uuid, text) to authenticated;

-- The cancelled trips that a member drives or was a passenger on, until departure.
-- They have a view of their own, so that a version of the app that doesn't know about cancelling
-- never shows a cancelled trip as one that still runs.
-- `contacts` is who the member may reach: the driver sees the passengers, and a passenger sees ONLY the driver.
-- Passengers see each other's names, in `other_passengers`.
create view public.cancelled_trips with (security_barrier) as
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
        jsonb_agg(
          jsonb_build_object('name', people.name, 'phone', people.phone, 'email', accounts.email)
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
      join auth.users as accounts on accounts.id = reachable.id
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

grant select on public.cancelled_trips to authenticated;

-- The rest works as before, except that cancelled trips are left out or refused.

-- What any member may see of trips that have not departed. NEVER add the house number, or how to reach the driver:
-- docs/adr/0002-booking-reveals-details.md. It is empty until they have finished signing up.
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
    and not trips.is_cancelled
    and exists (select from public.members where id = (select auth.uid()));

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
    and not trips.is_cancelled
    and public.danish_date(trips.departs_at) >= (select public.danish_date(public.app_now()));

-- Whether the signed-in member drives or rides on a trip that overlaps one departing at this moment.
-- Lock the member's row first, as post_trip and book_seat do, or two at the same moment can both pass.
-- The app can't call this itself.
create or replace function public.is_on_overlapping_trip(departs timestamptz, except_trip uuid default null) returns boolean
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
      and not trips.is_cancelled
      -- The moment a period ends is not part of it, so one trip may start exactly when another ends.
      and tstzrange(trips.departs_at, public.estimated_arrival(trips.departs_at))
        && tstzrange(departs, public.estimated_arrival(departs))
  )
$$;

-- Books a seat for the signed-in member. When it refuses, nothing is saved,
-- and the error message is one of the reasons below.
create or replace function public.book_seat(trip_id uuid, will_contact_driver boolean default false) returns void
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
  if trip.is_cancelled then
    raise exception 'trip_cancelled';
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

-- Changes a trip that the signed-in member drives. Passengers keep their seats. The direction can't be changed.
-- Returns the number of passengers, so that the app can tell the driver to let them know.
-- When it refuses, nothing is saved, and the error message is one of the reasons below or in check_trip.
create or replace function public.change_trip(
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
  if trip.is_cancelled then
    raise exception 'trip_cancelled';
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

-- Gives up the signed-in member's seat on a trip, so that it can be booked again at once.
-- When it refuses, nothing is changed, and the error message is one of the reasons below.
create or replace function public.leave_trip(trip_id uuid, message text default null) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  trip public.trips;
begin
  -- Always lock the member before the trip, as book_seat does, or two operations could wait for each other forever.
  perform from public.members where id = auth.uid() for no key update;
  -- Makes everything that happens on this trip wait in line.
  select * into trip from public.trips where id = leave_trip.trip_id for no key update;

  delete from public.bookings as b where b.trip_id = trip.id and b.passenger_id = auth.uid();
  -- Checked before the time, so that a member who tries again after a lost answer learns that they have left.
  if not found then
    raise exception 'not_booked';
  end if;
  -- The booking stays, so that the passenger still sees that the trip is cancelled.
  if trip.is_cancelled then
    raise exception 'trip_cancelled';
  end if;
  if trip.departs_at <= public.app_now() then
    raise exception 'trip_departed';
  end if;

  insert into public.trip_news (trip_id, member_id, kind, message)
  values (trip.id, auth.uid(), 'left', public.checked_message(leave_trip.message));
end
$$;

-- Hands out messages to send, those about the soonest trips first. A message that is not reported as sent
-- is handed out again after 1, 2, 4... minutes, at most an hour apart, until the trip departs or 12 tries have failed.
-- What it says about the trip is read now and not when it was saved, so that it is never out of date.
-- NEVER add the house number: docs/adr/0002-booking-reveals-details.md.
create or replace function public.claim_deliveries(sender_key text, most int)
returns table (
  message_id bigint, phone_id uuid, endpoint text, p256dh text, auth text, kind text, trip_id uuid,
  direction text, departs_at timestamptz, arrives_at timestamptz, street text, town text,
  driver_name text, seats_left int, seconds_left int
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
      trips.departs_at <= public.app_now()
      or (deliveries.attempts >= 12 and deliveries.next_try_at <= public.app_now())
      or (messages.kind = 'new_trip' and (trips.is_cancelled or not members.new_trip_alerts))
    );

  return query
  with due as (
    select deliveries.message_id, deliveries.phone_id
    from public.deliveries
    join public.messages on messages.id = deliveries.message_id
    join public.trips on trips.id = messages.trip_id
    where deliveries.next_try_at <= public.app_now()
    order by trips.departs_at, deliveries.message_id
    limit claim_deliveries.most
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
    trips.direction, trips.departs_at, public.estimated_arrival(trips.departs_at), trips.street, trips.town,
    drivers.name,
    (trips.seats - (select count(*) from public.bookings where bookings.trip_id = trips.id))::int,
    ceil(extract(epoch from trips.departs_at - public.app_now()))::int
  from claimed
  join public.messages on messages.id = claimed.message_id
  join public.phones on phones.id = claimed.phone_id
  join public.trips on trips.id = messages.trip_id
  join public.members as drivers on drivers.id = trips.driver_id
  order by trips.departs_at, messages.id;
end
$$;
