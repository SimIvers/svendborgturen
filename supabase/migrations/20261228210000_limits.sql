-- Stops a member from using the app to flood others with notifications, or to make our program contact any address.
-- The limits are far above what people need.

-- As before, but the address must belong to a notification service that phones and browsers really use:
-- Google (Chrome and most Android phones), Apple, Mozilla (Firefox) and Microsoft (Edge).
create or replace function public.connect_phone(endpoint text, p256dh text, auth text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  perform from public.members where id = me for no key update;
  if not found then
    raise exception 'not_a_member';
  end if;
  -- The sender calls this address. The keys always have these lengths.
  if endpoint is null or length(endpoint) > 2000
    or endpoint !~ '^https://([a-z0-9-]+\.)+(googleapis\.com|google\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'
    or p256dh is null or p256dh !~ '^[A-Za-z0-9_-]{87}$'
    or auth is null or auth !~ '^[A-Za-z0-9_-]{22}$'
  then
    raise exception 'phone_keys_invalid';
  end if;

  -- If someone else used this phone before, it stops being theirs.
  insert into public.phones as p (member_id, session_id, endpoint, p256dh, auth, connected_at)
  values (me, (auth.jwt() ->> 'session_id')::uuid, connect_phone.endpoint, connect_phone.p256dh, connect_phone.auth, public.app_now())
  on conflict on constraint phones_endpoint_key do update
  set member_id = excluded.member_id, session_id = excluded.session_id,
    p256dh = excluded.p256dh, auth = excluded.auth, connected_at = excluded.connected_at;

  -- Nobody has more than a few. This stops someone from adding thousands of addresses for us to call.
  delete from public.phones where id in (
    select id from public.phones where member_id = me order by connected_at desc, id offset 10
  );
end
$$;

-- Every new trip is announced to everyone. Cancelled trips count too, or someone could post and cancel without end.
-- post_trip locks the driver's row first, so two trips at the same moment can't both pass.
create function public.limit_trips() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if (
    select count(*) from public.trips where driver_id = new.driver_id and departs_at > public.app_now()
  ) >= 60 then
    raise exception 'too_many_trips';
  end if;
  return new;
end
$$;
create trigger limit_trips before insert on public.trips
for each row execute function public.limit_trips();

-- Booking and changing are announced to the others on the trip. Each time counts, and so does leaving.
-- NEVER limit leaving or cancelling: people must always be able to say that they are not coming.
create function public.limit_trip_news() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if (
    select count(*) from public.trip_news where trip_id = new.trip_id and member_id = new.member_id
  ) >= 20 then
    raise exception 'too_many_changes';
  end if;
  return new;
end
$$;
create trigger limit_trip_news before insert on public.trip_news
for each row when (new.kind in ('booked', 'changed')) execute function public.limit_trip_news();
