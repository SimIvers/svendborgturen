-- A member can delete their account. Everyone affected is told, but not who it was, and nothing about the member is left.
-- What statistics need stays: the trips they drove, and how many people were on the trips they joined.

-- Empty once that person has deleted their account.
alter table public.trips alter column driver_id drop not null;
alter table public.trips alter column house_number drop not null;
alter table public.bookings alter column passenger_id drop not null;
alter table public.trip_news alter column member_id drop not null;

alter table public.trips drop constraint trips_driver_id_fkey;
alter table public.trips add constraint trips_driver_id_fkey
  foreign key (driver_id) references public.members on delete set null;
alter table public.bookings drop constraint bookings_passenger_id_fkey;
alter table public.bookings add constraint bookings_passenger_id_fkey
  foreign key (passenger_id) references public.members on delete set null;
alter table public.trip_news drop constraint trip_news_member_id_fkey;
alter table public.trip_news add constraint trip_news_member_id_fkey
  foreign key (member_id) references public.members on delete set null;

-- Works as before, except that taking a driver's details out of a trip is not a change that passengers need to hear about.
drop trigger save_news_about_change on public.trips;
create trigger save_news_about_change after update on public.trips
for each row when (
  new.driver_id is not null
  and (old.departs_at, old.street, old.house_number, old.town)
    is distinct from (new.departs_at, new.street, new.house_number, new.town)
) execute function public.save_news_about_change();

-- Ends a member's trips and bookings, and takes the member out of the ones that have departed or were cancelled.
-- It is a trigger, so that people are told however the member is deleted, also from Supabase's own pages.
create function public.take_member_out_of_trips() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  -- This also saves the messages to the others on each trip: see tell_about_news.
  insert into public.trip_news (trip_id, member_id, kind)
  select trips.id, old.id, case when trips.driver_id = old.id then 'cancelled' else 'left' end
  from public.trips
  where not trips.is_cancelled
    and trips.departs_at > public.app_now()
    and (
      trips.driver_id = old.id
      or trips.id in (select bookings.trip_id from public.bookings where bookings.passenger_id = old.id)
    );

  delete from public.bookings
  using public.trips
  where bookings.passenger_id = old.id
    and trips.id = bookings.trip_id
    and not trips.is_cancelled
    and trips.departs_at > public.app_now();
  update public.bookings set passenger_id = null where passenger_id = old.id;

  -- The house number may be the driver's home.
  update public.trips
  set driver_id = null, house_number = null, is_cancelled = is_cancelled or departs_at > public.app_now()
  where driver_id = old.id;

  -- Only the last thing they did on each trip is still news, and only if they left or cancelled.
  -- That matters more from now on: without a name, nobody can tell which news is about the same person.
  delete from public.trip_news as news
  where news.member_id = old.id
    and (
      news.kind in ('booked', 'changed')
      or exists (
        select from public.trip_news as newer
        where newer.trip_id = news.trip_id and newer.member_id = old.id and newer.id > news.id
      )
    );
  update public.trip_news set member_id = null, message = null where member_id = old.id;
  return old;
end
$$;

create trigger take_member_out_of_trips before delete on public.members
for each row execute function public.take_member_out_of_trips();

-- Deletes an account with everything about the member. It is fine if the account is already gone.
-- The app can't call this itself. Use it for every way of ending a membership.
create function public.close_account(member_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  -- Always lock the member before the trips, as book_seat does. All the trips must be locked before the member is
  -- deleted. Otherwise someone who is booking one of them could wait for the member, who is waiting for the trip.
  perform from public.members where id = close_account.member_id for no key update;
  perform from public.trips
  where driver_id = close_account.member_id
    or id in (select bookings.trip_id from public.bookings where bookings.passenger_id = close_account.member_id)
  order by id
  for no key update;

  -- Supabase may keep a log of sign-ups and sign-ins. Some of its lines have the email address but not the member's id.
  delete from auth.audit_log_entries as log
  using auth.users
  where users.id = close_account.member_id
    and (
      users.id::text in (log.payload ->> 'actor_id', log.payload -> 'traits' ->> 'user_id')
      or users.email in (log.payload ->> 'actor_username', log.payload -> 'traits' ->> 'user_email')
    );
  -- Takes everything else with it: the member, their phones, and the sign-in on every phone and computer.
  delete from auth.users where id = close_account.member_id;
end
$$;

create function public.delete_my_account() returns void
language sql security definer
set search_path = ''
as $$ select public.close_account(auth.uid()) $$;

grant execute on function public.delete_my_account() to authenticated;

-- The rest works as before, but also when someone has deleted their account. What is missing is then an empty text and
-- not null, because the previous version of the app would show null as a word.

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
    coalesce(trips.house_number, '') as house_number,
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

-- What has happened on the member's own trips, until midnight after the day of the trip. It is what notifications say,
-- also for members who can't get them. We don't save who has read it: docs/adr/0001-app-notifications-only.md.
-- What is out of date is left out, by the same rules as in claim_notifications. Change them in both places.
-- NEVER add the house number, or how to reach anyone: a member may have left the trip, or it may be cancelled.
create or replace view public.my_trip_news with (security_barrier) as
  select
    messages.id,
    messages.kind,
    trips.id as trip_id,
    trips.direction,
    trips.departs_at,
    public.estimated_arrival(trips.departs_at) as arrives_at,
    trips.street,
    trips.town,
    coalesce(drivers.name, '') as driver_name,
    -- Who booked or left.
    case when messages.kind in ('booked', 'left') then coalesce(people.name, '') end as passenger_name,
    -- What someone wrote when they left or cancelled.
    news.message,
    messages.kind = 'changed' and public.is_on_overlapping_trip(trips.departs_at, trips.id) as overlaps
  from public.messages
  join public.trip_news as news on news.id = messages.news_id
  join public.trips on trips.id = messages.trip_id
  left join public.members as drivers on drivers.id = trips.driver_id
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

-- Hands out messages to send: first those about people's own trips, then new-trip alerts, and the soonest trips first.
-- A message that is not reported as sent is handed out again after 1, 2, 4... minutes, at most an hour apart,
-- until it is no longer useful or 12 tries have failed.
-- What it says about the trip is read now and not when it was saved, so that it is never out of date.
-- NEVER give the house number to anyone who is not on the trip: docs/adr/0002-booking-reveals-details.md.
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
    case when messages.kind = 'changed' then trips.house_number end,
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
