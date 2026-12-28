# The nightly clean-up

Every night at 2:17 (3:17 in summer), the small program at Cloudflare asks the database to clean up. It calls `clean_up_trips`, and then `delete_unused_accounts`. Both began in `supabase/migrations/20261228140000_clean_up.sql`, and the newest version of the first is in `20261229090000_misuse.sql`. Last, it calls `forget_closed_accounts` in `20261228170000_backup.sql`. **What it removes can't be brought back**, except from a [backup](backups.md), which is kept for 30 days.

| What | When | What is removed | What stays |
|---|---|---|---|
| A trip | The first night after 30 days have passed since departure | The driver, the passengers, the house number, everything written about the trip, and every saved notification about it | Date, time, direction, street, town, seats, number of bookings, and whether it was cancelled |
| The note of which driver someone booked with, which the [limit of 10 drivers](misuse.md) needs | The first night after 7 days | The note | Nothing |
| An unused account | The first night after both: nobody has used it for two years, and 30 days have passed since the warning email | The whole account, as when a member deletes it | Nothing about the member, apart from the line below |
| The note that an account was closed (a random code and the time), which a restored [backup](backups.md) needs | The first night after 35 days | The note | Nothing |

If the clean-up has not finished for 49 hours, which is two nights missed, the owner [gets an email](warnings.md). Running it twice does no harm. At most 50 accounts are deleted in one night, and the rest wait for the next.

## What counts as using an account

The database keeps the last day that each member opened the app, and nothing more precise. Signing in also counts, and so does Supabase renewing the sign-in while the app is open. The latest of these decides. People who started signing up but never finished are treated the same way.

**An account is never deleted without a warning.** If the member opens the app after the warning, the account is kept, and they get a new warning if they stay away for another two years.

## The warning email

After the clean-up, the program asks `accounts_to_email` who should be warned, sends at most 10 [emails](emails.md) a night, and then calls `accounts_warned` for those that the email service has **taken**. That starts the 30 days. An email that fails is tried again the next night, and nobody is deleted without one.

The view `accounts_to_warn` has people's addresses, so it must stay closed to the app.
