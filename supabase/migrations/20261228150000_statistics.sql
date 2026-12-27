-- Figures on how the app is used, for the owner. How to get them: docs/statistics.md.
-- One line for each month and direction with trips. A trip counts once it has departed, or should have.
-- It uses only what the nightly clean-up leaves on a trip, so old trips stay in the figures.
-- NEVER open it to the app, and NEVER add who travelled, the street, the town or the exact day.
create view public.statistics with (security_barrier) as
  select
    to_char(trips.departs_at at time zone 'Europe/Copenhagen', 'YYYY-MM') as month,
    trips.direction,
    count(*) as trips_posted,
    count(*) filter (where trips.is_cancelled) as trips_cancelled,
    -- Seats on a cancelled trip helped nobody, so only trips that ran are counted.
    coalesce(sum(trips.seats) filter (where not trips.is_cancelled), 0) as seats_offered,
    coalesce(sum(booked.seats) filter (where not trips.is_cancelled), 0)::bigint as seats_booked
  from public.trips
  cross join lateral (
    select count(*) as seats from public.bookings where bookings.trip_id = trips.id
  ) as booked
  where trips.departs_at <= (select public.app_now())
  group by 1, 2
  order by 1 desc, 2;
