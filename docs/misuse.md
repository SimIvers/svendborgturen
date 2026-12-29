# Misuse

Anyone with an email address can join. These rules make it hard to collect other members' phone numbers and addresses, or to post trips that are not real. The owner chose them on 28 December 2026.

| Rule | What a member notices |
|---|---|
| Phone numbers and house numbers show **from 24 hours before departure**, and only to those on the trip | Before that, the trip says when they will come. Street and town always show |
| A member can book with at most **10 different drivers in 7 days**. Trips they have left count too | The app says when they can book with a new driver. Drivers they already booked with that week are always fine |
| A driver can post **one trip a day in each direction** | The app asks them to change the trip they have. A cancelled trip counts only if someone had booked it |
| **Rapportér misbrug** (report misuse) on trips with others on them | It opens an email to hej@svendborgturen.dk with the trip already written in it |

A member can also send at most 5 bugs or ideas a day, see [Feedback](feedback.md).

Leaving and cancelling are never limited, because people must always be able to say that they are not coming.

Deleting the account and joining again with the same email doesn't start the count of drivers over. Someone with several emails can still get around the limit.

## When a warning or a report comes

The owner gets an [email](warnings.md) when someone cancels or leaves at least 5 trips in 7 days, or reaches the limit of 10 drivers. **It is not proof of anything.** A commuter who has been ill for a week can cancel 5 trips. The email never says who it is.

1. Open [Supabase](https://supabase.com/dashboard) and choose `svendborgturen-live`. **Check the name at the top.**
2. Open **SQL Editor**, paste this line, and press **Run**:

   ```sql
   select * from possible_misuse();
   ```

3. Each line is one person, with the newest first. Everything is from the last 7 days.

   | Column | What it says |
   |---|---|
   | `name`, `phone` | Who it is. Empty if the account is gone |
   | `member_since` | The day they joined. A new account with many bookings is more suspicious than an old one |
   | `drivers_booked` | How many drivers they booked with, or 0 if they are below the limit |
   | `trips_cancelled`, `trips_left` | Their own trips that they cancelled, and other people's trips that they left. Both are 0 if there are fewer than 5 in all |
   | `last_danish_time` | When it last happened |

4. Call the person if you are in doubt. If it is misuse, follow [Removing a member](removing-a-member.md).
5. Press **Resolve** on the problem in Sentry.

As with removing a member, **never write who it is about at GitHub or to Claude**.

## For whoever changes the code

- The rules are in `supabase/migrations/20261229090000_misuse.sql`. The limits are triggers, so they hold for every way of booking or posting.
- `recent_drivers` remembers who booked with whom, with a scrambled email instead of the account. The [clean-up](clean-up.md) empties it after 7 days.
- A hidden phone number or house number is empty text and not null, because the previous version of the app expects text.
- The tests are `tests/members/misuse.test.ts` and `tests/browser/misuse.spec.ts`.
