# Statistics

For the owner. There are two sets of figures:

- **Trips**: whether the app helps. How many trips are posted and cancelled, and how many seats are offered and booked.
- **Members**: how far people get, and whether they keep using the app.

The figures are only totals. They never show who did what, and members can't see them. There is no screen for them in the app.

## See the figures

1. Open [Supabase](https://supabase.com/dashboard) and choose the project: `svendborgturen-live` for the real figures, `svendborgturen-test` for trying it out. **Check the name at the top.**
2. Open **SQL Editor**. SQL is the language that databases understand. Paste this line and press **Run**:

   ```sql
   select * from statistics;
   ```

   For the members, paste this instead:

   ```sql
   select * from member_statistics;
   ```

This only reads. It can't change anything.

## Trips

You get one line for each month and direction, with the newest month first. A made-up example:

| month | direction | trips_posted | trips_cancelled | seats_offered | seats_booked | trips_with_passengers |
|---|---|---|---|---|---|---|
| 2027-03 | from_nyborg | 38 | 2 | 104 | 61 | 29 |
| 2027-03 | to_nyborg | 41 | 3 | 112 | 70 | 33 |

| Column | What it means |
|---|---|
| `month` | The month the trip departed, in Danish time |
| `direction` | `to_nyborg` is from Svendborg to Nyborg station, and `from_nyborg` is the way back |
| `trips_posted` | All trips, also the cancelled ones |
| `trips_cancelled` | How many of them were cancelled, also because the driver's account was deleted |
| `seats_offered` | Seats for passengers on the trips that were **not** cancelled |
| `seats_booked` | How many of those seats were booked at departure. **The most important number**: it is the closest one to people sharing a car |
| `trips_with_passengers` | How many trips ran with at least one passenger |

In the example, 41 trips to Nyborg were posted in March and 3 were cancelled. The other 38 had 112 seats, and 70 of them were booked. 33 of the 38 trips had at least one passenger.

### Good to know

- **Upcoming trips are not counted.** A trip is counted from the moment it departs, or should have. The line for this month therefore grows until the month is over.
- A month and direction without any trips has no line.
- Old trips stay in the figures after [the nightly clean-up](clean-up.md) has removed their personal details, and after people delete their accounts.
- The app doesn't keep count of passengers who give up their seat, so the figures don't show it.
- Booked is not the same as travelled. The app doesn't know if someone didn't show up.

## Members

You get one line for each month, with the newest first. The columns follow a new member's way into the app. Such a row of steps is called a *funnel*, because some people stop at each step.

| Column | What it counts in that month | If the number is low, look at |
|---|---|---|
| `month` | The month in Danish time | |
| `asked_for_a_code` | New people who gave their email | How people hear about the app, and the front page |
| `typed_the_code` | Those who typed the code from the email | Whether the emails land in spam |
| `finished_sign_up` | New members | The questions in the last step |
| `offered_first_trip` | Members who offered a trip for the first time | |
| `booked_first_seat` | Members who booked a seat for the first time | Whether there are trips at the right times |
| `got_started` | Members who did either of the two for the first time. This is called *activation*: the app has become useful to them | What new members see first |
| `opened_app` | Members who opened the app at least once | Whether the trips fit their week |
| `closed_account` | Accounts that were closed, for any reason | |

Look once a month, and ask: **which step loses the most people, and what one thing will we change?**

- **The counting starts when this is released.** Earlier months can't be filled in, and in the first month `opened_app` leaves out those who were members already.
- **With few members, count people and not percent.** One person of eight is 12 percent.
- Someone can ask for a code in one month and book in the next, so the steps of one month are not exactly the same people.
- The numbers stay when people delete their accounts. Your own account counts too.
- They don't show what people look at in the app. Ask a few members instead.

## The dashboard

The owner has a private dashboard at claude.ai with the totals so far: sign-ups, trips offered and seats booked. Claude fetches them from `https://svendborgturen.dk/api/figures` twice a day, and keeps one reading for each week to show how the numbers grow.

That address gives eight totals and nothing else: `sign_ups`, `members`, `trips_offered`, `trips_cancelled`, `seats_booked`, `upcoming_trips`, `upcoming_seats` and `upcoming_seats_booked`. Claude never sees a name, a phone number or a single trip. The numbers differ from the two tables above, because they also count upcoming trips.

The address only answers someone who has the right key. Without a key, it is closed. To open it:

1. Make the key: 40 random letters and digits, without symbols. On a Mac, open **Terminal**, paste this line and press Enter. It makes a key and copies it without showing it. Paste it in both places below before you copy anything else, and never send it in a chat or an email.

   ```bash
   openssl rand -hex 20 | tr -d '\n' | pbcopy
   ```
2. At GitHub, open [Environments](https://github.com/SimIvers/svendborgturen/settings/environments), choose `live`, press **Add environment secret**, name it `FIGURES_KEY` and paste the key.
3. At claude.ai, open the project's settings, then the cloud environment, and open **Network secrets** and add a secret with `svendborgturen.dk` under **Allowed websites** and the same key as the **Value**. Claude can then use the key without seeing it.
4. Approve the next release to live. The key works from then on.

To close the address again, delete the secret `FIGURES_KEY` at Cloudflare: open the app `svendborgturen`, **Settings**, **Variables and Secrets**. Delete it at GitHub too, or the next release puts it back.

## Before you share them

The figures have no names, but when there are few trips or members, people who know each other may guess who it was. Share only months with many, or add several months together.

## For whoever changes the code

The dashboard's totals are the operation `figures` in `supabase/migrations/20261229150000_figures.sql`, handed out by `worker/figures.ts`. They leave our own services, so they must never say anything about a single member or trip.

Both views are in `supabase/migrations/20261228230000_member_statistics.sql`. The members' figures come from `counted_steps`, which gets a line with only the month and the step each time someone takes one. Triggers add the lines. Never add who it was, or a more exact time.

The view `statistics` must stay closed to the app, and must never show people, places or exact days. It may only use what the clean-up leaves on a trip.
