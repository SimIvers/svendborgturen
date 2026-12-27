-- What has happened on a trip that the others on it must hear about. Each row is saved together with
-- the change itself, so one can't happen without the other. The app can't open this table.
-- It holds messages and links to members, so it must be emptied for a trip after 30 days:
-- docs/adr/0003-remove-personal-details-from-old-trips.md
create table public.trip_news (
  -- Also gives the order that things happened in.
  id bigint generated always as identity primary key,
  trip_id uuid not null references public.trips on delete cascade,
  -- Who did it.
  member_id uuid not null references public.members on delete cascade,
  kind text not null check (kind in ('left')),
  message text,
  happened_at timestamptz not null default public.app_now()
);
alter table public.trip_news enable row level security;

create index on public.trip_news (trip_id);
create index on public.trip_news (member_id);

-- The rule for the optional message when someone leaves a trip. Returns the tidied message, or null if it is empty.
-- The app can't call this itself.
create function public.checked_message(message text) returns text
language plpgsql immutable
set search_path = ''
as $$
declare
  -- Spaces at the ends go, and several spaces or line breaks in a row become one space.
  tidy text := nullif(btrim(regexp_replace(message, '[[:space:]\u00a0]+', ' ', 'g')), '');
begin
  -- A phone only shows the first lines of a notification. The app has the same limit in src/ConfirmWithMessage.tsx.
  if length(tidy) > 200 then
    raise exception 'message_too_long';
  end if;
  return tidy;
end
$$;

-- Gives up the signed-in member's seat on a trip, so that it can be booked again at once.
-- When it refuses, nothing is changed, and the error message is one of the reasons below.
create function public.leave_trip(trip_id uuid, message text default null) returns void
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
  if trip.departs_at <= public.app_now() then
    raise exception 'too_late_to_leave';
  end if;

  insert into public.trip_news (trip_id, member_id, kind, message)
  values (trip.id, auth.uid(), 'left', public.checked_message(leave_trip.message));
end
$$;

grant execute on function public.leave_trip(uuid, text) to authenticated;
