-- A driver can change a trip while someone is about to book it. The app now says what the member was looking at, and
-- the booking is refused if the time, street or town is another by now. The member then sees the new ones first.
-- The house number is not part of it, because nobody sees it before they have booked.

-- The previous version of the app leaves out the last three, and then nothing is compared. It is dropped first, because
-- a second operation with the same name would make it unclear which one that app means.
drop function public.book_seat(uuid, boolean);

create function public.book_seat(
  trip_id uuid, will_contact_driver boolean default false,
  seen_departs_at timestamptz default null, seen_street text default null, seen_town text default null
) returns void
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
  if (coalesce(seen_departs_at, trip.departs_at), coalesce(seen_street, trip.street), coalesce(seen_town, trip.town))
    is distinct from (trip.departs_at, trip.street, trip.town) then
    raise exception 'trip_changed';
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

grant execute on function public.book_seat(uuid, boolean, timestamptz, text, text) to authenticated;
