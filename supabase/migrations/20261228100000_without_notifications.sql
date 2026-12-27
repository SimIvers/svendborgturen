-- Helps people without notifications: others on the trip can see who must be called or texted instead,
-- and they can see themselves what they have missed.

-- Members with a phone that gets notifications. Signing out ends the sign-in, and the phone gets nothing more,
-- even if it has not been deleted yet: see claim_notifications.
-- The app can't open this view. The three below use it, and only for people on the same trip.
create view public.members_with_phones as
  select phones.member_id
  from public.phones
  join auth.sessions on sessions.id = phones.session_id;

-- The three views below work as before, but also say who gets notifications.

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
            'phone', passengers.phone,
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
        jsonb_agg(
          jsonb_build_object(
            'name', people.name,
            'phone', people.phone,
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

-- The view below asks this for the signed-in member, so the app may call it now.
-- It only tells people about their own trips.
alter function public.is_on_overlapping_trip(timestamptz, uuid) security definer;
grant execute on function public.is_on_overlapping_trip(timestamptz, uuid) to authenticated;

-- What has happened on the member's own trips, until midnight after the day of the trip. It is what notifications say,
-- also for members who can't get them. We don't save who has read it: docs/adr/0001-app-notifications-only.md.
-- What is out of date is left out, by the same rules as in claim_notifications. Change them in both places.
-- NEVER add the house number, or how to reach anyone: a member may have left the trip, or it may be cancelled.
create view public.my_trip_news with (security_barrier) as
  select
    messages.id,
    messages.kind,
    trips.id as trip_id,
    trips.direction,
    trips.departs_at,
    public.estimated_arrival(trips.departs_at) as arrives_at,
    trips.street,
    trips.town,
    drivers.name as driver_name,
    -- Who booked or left.
    case when messages.kind in ('booked', 'left') then people.name end as passenger_name,
    -- What someone wrote when they left or cancelled.
    news.message,
    messages.kind = 'changed' and public.is_on_overlapping_trip(trips.departs_at, trips.id) as overlaps
  from public.messages
  join public.trip_news as news on news.id = messages.news_id
  join public.trips on trips.id = messages.trip_id
  join public.members as drivers on drivers.id = trips.driver_id
  left join public.members as people on people.id = news.member_id
  where messages.member_id = (select auth.uid())
    and public.danish_date(trips.departs_at) >= (select public.danish_date(public.app_now()))
    and (not trips.is_cancelled or messages.kind = 'cancelled')
    and (
      messages.kind <> 'changed'
      or trips.id in (select bookings.trip_id from public.bookings where bookings.passenger_id = (select auth.uid()))
    )
    and not exists (
      select from public.messages as newer
      join public.trip_news as newer_news on newer_news.id = newer.news_id
      where newer.trip_id = messages.trip_id and newer.member_id = messages.member_id
        and newer.id > messages.id and newer_news.member_id = news.member_id
    );

grant select on public.my_trip_news to authenticated;
