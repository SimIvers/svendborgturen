# Statistics

For the owner, to see whether the app helps: how many trips are posted, how many seats are offered and booked, and how many trips are cancelled.

The figures are only totals. They never show who travelled, and members can't see them. There is no screen for them in the app.

## See the figures

1. Open [Supabase](https://supabase.com/dashboard) and choose the project: `svendborgturen-live` for the real figures, `svendborgturen-test` for trying it out. **Check the name at the top.**
2. Open **SQL Editor**. SQL is the language that databases understand. Paste this line and press **Run**:

   ```sql
   select * from statistics;
   ```

This only reads. It can't change anything.

You get one line for each month and direction, with the newest month first. A made-up example:

| month | direction | trips_posted | trips_cancelled | seats_offered | seats_booked |
|---|---|---|---|---|---|
| 2027-03 | from_nyborg | 38 | 2 | 104 | 61 |
| 2027-03 | to_nyborg | 41 | 3 | 112 | 70 |

| Column | What it means |
|---|---|
| `month` | The month the trip departed, in Danish time |
| `direction` | `to_nyborg` is from Svendborg to Nyborg station, and `from_nyborg` is the way back |
| `trips_posted` | All trips, also the cancelled ones |
| `trips_cancelled` | How many of them were cancelled, also because the driver's account was deleted |
| `seats_offered` | Seats for passengers on the trips that were **not** cancelled |
| `seats_booked` | How many of those seats were booked at departure |

In the example, 41 trips to Nyborg were posted in March and 3 were cancelled. The other 38 had 112 seats, and 70 of them were booked.

## Good to know

- **Upcoming trips are not counted.** A trip is counted from the moment it departs, or should have. The line for this month therefore grows until the month is over.
- A month and direction without any trips has no line.
- Old trips stay in the figures after [the nightly clean-up](clean-up.md) has removed their personal details, and after people delete their accounts.
- The app doesn't keep count of passengers who give up their seat, so the figures don't show it.
- Booked is not the same as travelled. The app doesn't know if someone didn't show up.

## Before you share them

The figures have no names, but in a month with very few trips, people who know each other may guess who drove. Share only months with many trips, or add several months together.

## For whoever changes the code

The figures come from the view `statistics` in `supabase/migrations/20261228150000_statistics.sql`. It must stay closed to the app, and must never show people, places or exact days. It may only use what the clean-up leaves on a trip.
