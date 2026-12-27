-- Tells people about their own trips: the driver when someone books or leaves, and the passengers when the trip
-- is changed or cancelled. Triggers do it, so that it always happens in the same step as the change itself.
--
--   a booking, or a new time or place  ->  trip_news  ->  messages  ->  deliveries  ->  the program at Cloudflare
--
-- Leaving and cancelling already saved trip_news. Now they all do, and it is passed on.

alter table public.trip_news drop constraint trip_news_kind_check;
alter table public.trip_news add constraint trip_news_kind_check
  check (kind in ('booked', 'left', 'changed', 'cancelled'));

alter table public.messages drop constraint messages_kind_check;
alter table public.messages add constraint messages_kind_check
  check (kind in ('new_trip', 'booked', 'left', 'changed', 'cancelled'));
-- What the message is about. Empty for new-trip alerts.
alter table public.messages add column news_id bigint references public.trip_news on delete cascade;
alter table public.messages add constraint messages_news_check check ((news_id is null) = (kind = 'new_trip'));
create index on public.messages (news_id);

create function public.save_news_about_booking() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.trip_news (trip_id, member_id, kind) values (new.trip_id, new.passenger_id, 'booked');
  return null;
end
$$;

create trigger save_news_about_booking after insert on public.bookings
for each row execute function public.save_news_about_booking();

create function public.save_news_about_change() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.trip_news (trip_id, member_id, kind) values (new.id, new.driver_id, 'changed');
  return null;
end
$$;

-- Nobody needs to hear about a new number of seats.
create trigger save_news_about_change after update on public.trips
for each row when (
  (old.departs_at, old.street, old.house_number, old.town)
    is distinct from (new.departs_at, new.street, new.house_number, new.town)
) execute function public.save_news_about_change();

-- One message to each person who must hear the news. Members without a phone get one too: it can't be sent,
-- but it can show them what they have missed. The switch for new-trip alerts makes no difference here.
create function public.tell_about_news() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.kind in ('booked', 'left') then
    insert into public.messages (member_id, trip_id, kind, news_id)
    select trips.driver_id, new.trip_id, new.kind, new.id from public.trips where trips.id = new.trip_id;
  else
    insert into public.messages (member_id, trip_id, kind, news_id)
    select bookings.passenger_id, new.trip_id, new.kind, new.id
    from public.bookings where bookings.trip_id = new.trip_id;
  end if;
  return null;
end
$$;

create trigger tell_about_news after insert on public.trip_news
for each row execute function public.tell_about_news();

-- Whether this member drives or rides on a trip that overlaps one departing at this moment.
-- The app can't call this itself.
create function public.has_overlapping_trip(member_id uuid, departs timestamptz, except_trip uuid) returns boolean
language sql stable
set search_path = ''
as $$
  select exists (
    select from public.trips
    where (
        trips.driver_id = has_overlapping_trip.member_id
        or trips.id in (
          select bookings.trip_id from public.bookings where bookings.passenger_id = has_overlapping_trip.member_id
        )
      )
      and trips.id is distinct from except_trip
      and not trips.is_cancelled
      -- The moment a period ends is not part of it, so one trip may start exactly when another ends.
      and tstzrange(trips.departs_at, public.estimated_arrival(trips.departs_at))
        && tstzrange(departs, public.estimated_arrival(departs))
  )
$$;

-- The same for the signed-in member. It works as before, but the rule itself is now above.
-- Lock the member's row first, as post_trip and book_seat do, or two at the same moment can both pass.
create or replace function public.is_on_overlapping_trip(departs timestamptz, except_trip uuid default null) returns boolean
language sql stable
set search_path = ''
as $$ select public.has_overlapping_trip(auth.uid(), departs, except_trip) $$;

-- Hands out messages to send: first those about people's own trips, then new-trip alerts, and the soonest trips first.
-- A message that is not reported as sent is handed out again after 1, 2, 4... minutes, at most an hour apart,
-- until it is no longer useful or 12 tries have failed.
-- What it says about the trip is read now and not when it was saved, so that it is never out of date.
-- NEVER give the house number to anyone who is not on the trip: docs/adr/0002-booking-reveals-details.md.
create function public.claim_notifications(sender_key text, most int, only_alerts boolean default false)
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
    drivers.name,
    case when messages.kind in ('booked', 'left') then people.name end,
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
  join public.members as drivers on drivers.id = trips.driver_id
  left join public.trip_news as news on news.id = messages.news_id
  left join public.members as people on people.id = news.member_id
  order by messages.kind = 'new_trip', trips.departs_at, messages.id;
end
$$;

grant execute on function public.claim_notifications(text, int, boolean) to anon;

-- Only the previous version of the app uses this. It takes every message for a new-trip alert, so it gets nothing else.
-- The rest wait until the newest version is back. Remove this function in a later release.
create or replace function public.claim_deliveries(sender_key text, most int)
returns table (
  message_id bigint, phone_id uuid, endpoint text, p256dh text, auth text, kind text, trip_id uuid,
  direction text, departs_at timestamptz, arrives_at timestamptz, street text, town text,
  driver_name text, seats_left int, seconds_left int
)
language sql security definer
set search_path = ''
as $$
  select
    message_id, phone_id, endpoint, p256dh, auth, kind, trip_id, direction, departs_at, arrives_at, street, town,
    driver_name, seats_left, seconds_left
  from public.claim_notifications(sender_key, most, only_alerts => true)
$$;
