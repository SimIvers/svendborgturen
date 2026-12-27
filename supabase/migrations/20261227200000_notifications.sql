-- New-trip alerts are a choice, and every member can change it. Nothing is sent before a phone is connected as well.
alter table public.members add column new_trip_alerts boolean not null default true;

-- The phones that get a member's notifications. The app can't open this table.
-- The address (endpoint) belongs to the phone's own notification service, for example Apple's or Google's.
-- The two keys are the phone's own, and make the message unreadable to that service.
create table public.phones (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members on delete cascade,
  -- The sign-in that connected it. When that ends, the phone gets nothing more: see claim_deliveries.
  session_id uuid not null,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  connected_at timestamptz not null
);
alter table public.phones enable row level security;
create index on public.phones (member_id);

-- What to tell one member about one trip. Saved in the same step as the change it is about.
-- To send another kind of message, only add rows here: the trigger below passes them on to the member's phones.
create table public.messages (
  id bigint generated always as identity primary key,
  member_id uuid not null references public.members on delete cascade,
  trip_id uuid not null references public.trips on delete cascade,
  kind text not null check (kind in ('new_trip')),
  created_at timestamptz not null default public.app_now()
);
alter table public.messages enable row level security;
create index on public.messages (member_id);
create index on public.messages (trip_id);

-- A message that one phone has not received yet. It is deleted once it has been sent, or given up.
create table public.deliveries (
  message_id bigint not null references public.messages on delete cascade,
  phone_id uuid not null references public.phones on delete cascade,
  attempts smallint not null default 0,
  next_try_at timestamptz not null default public.app_now(),
  primary key (message_id, phone_id)
);
alter table public.deliveries enable row level security;
create index on public.deliveries (phone_id);
create index on public.deliveries (next_try_at);

-- The program at Cloudflare that sends the notifications (worker/notifications.ts). There is one, or none before
-- the first release has made its keys (scripts/release.sh). Only a scrambled form of its key is kept.
create table public.sender (
  only_row boolean primary key default true check (only_row),
  key_hash text not null,
  -- Not secret. Phones need it to know who may send to them.
  push_public_key text not null
);
alter table public.sender enable row level security;

-- Empty until notifications have been set up. The release asks for it without signing in.
create function public.push_public_key() returns text
language sql stable security definer
set search_path = ''
as $$ select push_public_key from public.sender $$;

grant execute on function public.push_public_key() to anon, authenticated;

create view public.my_notifications with (security_barrier) as
  select new_trip_alerts, public.push_public_key() as push_public_key
  from public.members where id = (select auth.uid());

grant select on public.my_notifications to authenticated;

create function public.set_new_trip_alerts(is_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.members set new_trip_alerts = is_on where id = auth.uid();
  if not found then
    raise exception 'not_a_member';
  end if;
end
$$;

grant execute on function public.set_new_trip_alerts(boolean) to authenticated;

-- Sends the member's notifications to this phone from now on. The app calls it every time it is opened,
-- so it must be fine to call it again for the same phone.
create function public.connect_phone(endpoint text, p256dh text, auth text) returns void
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
  -- The sender calls this address, so it must look like one. The keys always have these lengths.
  if endpoint is null or endpoint !~ '^https://[a-z0-9.-]+/' or length(endpoint) > 2000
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

grant execute on function public.connect_phone(text, text, text) to authenticated;

-- Passes new messages on to the phones. "skip locked" leaves out a phone that is being removed at this very moment.
-- Without it, posting a trip could fail because someone else signs out.
create function public.deliver_new_messages() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.deliveries (message_id, phone_id)
  select new_messages.id, phones.id
  from new_messages join public.phones on phones.member_id = new_messages.member_id
  for key share of phones skip locked;
  return null;
end
$$;

create trigger deliver_new_messages after insert on public.messages
referencing new table as new_messages
for each statement execute function public.deliver_new_messages();

-- Saves an alert for everyone who wants them, except the driver, together with the new trip.
-- Members without a phone are left out, because an alert is no use to them later.
create function public.alert_about_new_trip() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.messages (member_id, trip_id, kind)
  select members.id, new.id, 'new_trip'
  from public.members
  where members.new_trip_alerts
    and members.id <> new.driver_id
    and exists (select from public.phones where phones.member_id = members.id)
  for key share of members skip locked;
  return null;
end
$$;

create trigger alert_about_new_trip after insert on public.trips
for each row execute function public.alert_about_new_trip();

-- The two operations below are for the sender only. It doesn't sign in, but must show its key.
create function public.check_sender(sender_key text) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not exists (
    select from public.sender where key_hash = encode(sha256(convert_to(check_sender.sender_key, 'UTF8')), 'hex')
  ) then
    raise exception 'sender_unknown';
  end if;
end
$$;

-- Hands out messages to send, those about the soonest trips first. A message that is not reported as sent
-- is handed out again after 1, 2, 4... minutes, at most an hour apart, until the trip departs or 12 tries have failed.
-- What it says about the trip is read now and not when it was saved, so that it is never out of date.
-- NEVER add the house number: docs/adr/0002-booking-reveals-details.md.
create function public.claim_deliveries(sender_key text, most int)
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
      or (messages.kind = 'new_trip' and not members.new_trip_alerts)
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

grant execute on function public.claim_deliveries(text, int) to anon;

-- `delivered` is a list of {message_id, phone_id}. `gone` is phones that no longer take notifications.
create function public.report_deliveries(sender_key text, delivered jsonb, gone uuid[]) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.check_sender(sender_key);
  delete from public.deliveries
  using jsonb_to_recordset(delivered) as done (message_id bigint, phone_id uuid)
  where deliveries.message_id = done.message_id and deliveries.phone_id = done.phone_id;
  delete from public.phones where id = any (gone);
end
$$;

grant execute on function public.report_deliveries(text, jsonb, uuid[]) to anon;
