-- Totals for the owner's dashboard, see docs/statistics.md. The program at Cloudflare hands them out to whoever has the
-- owner's key. NEVER add anything about a single member or trip: the dashboard is kept outside our own services.
create function public.figures(sender_key text) returns table (
  sign_ups bigint, members bigint,
  trips_offered bigint, trips_cancelled bigint, seats_booked bigint,
  upcoming_trips bigint, upcoming_seats bigint, upcoming_seats_booked bigint
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  members_now bigint := (select count(*) from public.members);
begin
  perform public.check_sender(sender_key);
  return query
  select
    -- Everyone who ever signed up is either still a member or has closed their account.
    members_now + (select count(*) from public.counted_steps where step = 'closed_account'),
    members_now,
    count(*),
    count(*) filter (where trips.is_cancelled),
    -- Seats on a cancelled trip helped nobody, as in the view "statistics".
    coalesce(sum(booked.seats) filter (where not trips.is_cancelled), 0)::bigint,
    count(*) filter (where not trips.is_cancelled and trips.departs_at > public.app_now()),
    coalesce(sum(trips.seats) filter (where not trips.is_cancelled and trips.departs_at > public.app_now()), 0)::bigint,
    coalesce(sum(booked.seats) filter (where not trips.is_cancelled and trips.departs_at > public.app_now()), 0)::bigint
  from public.trips
  left join (
    select bookings.trip_id, count(*) as seats from public.bookings group by bookings.trip_id
  ) as booked on booked.trip_id = trips.id;
end
$$;

grant execute on function public.figures(text) to anon;
