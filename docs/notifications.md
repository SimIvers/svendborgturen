# How notifications work

1. **A member turns them on.** The phone asks for permission, and gives the app an address at its own notification service: Apple's for iPhones, usually Google's for Android. The database keeps that address.
2. **A driver posts a trip.** The database saves the trip and one message for each member who wants new-trip alerts, in the same step. Either both are saved or neither is.

   The same happens when someone books or leaves (a message to the driver), and when a trip gets a new time or place or is cancelled (a message to each passenger). These come even if new-trip alerts are turned off.
3. **Within a minute, the message is sent.** A small program at Cloudflare (`worker/notifications.ts`) asks the database every minute for messages that are waiting. It locks each one so that only that phone can read it, and hands it to Apple or Google, who deliver it.
4. **If that fails, it is tried again** after 1, 2, 4 minutes and so on, at most an hour apart. It stops after 12 tries, or when it is too late to be useful. A new-trip alert is useful until the trip departs or is cancelled. A message about someone's own trip is useful until 40 minutes after departure, or until there is newer news. For example, nobody hears that a trip has a new time after hearing that it is cancelled.

Signing out, or changing the password on another phone, stops notifications on that phone.

## Things to know

- **On iPhone** it only works when the app is on the home screen, with iOS 16.4 or newer. Apple decides this.
- **25 messages are sent a minute** at most, because Cloudflare's free plan limits how much the program may calculate. Messages about people's own trips go first, and then alerts about the soonest trips. If hundreds of members turn alerts on, a new trip takes several minutes to reach everyone, and it is time to look at this again.
- **Failed sending** shows up at Cloudflare: **Workers & Pages**, choose the app, **Logs**. If they keep failing, the owner [gets an email](warnings.md).
- **If the app goes back to a version from before own-trip messages existed**, those messages wait in the database until the newer version is back, or until they are too late. New-trip alerts keep working.
- **Only a passenger on the trip** gets a house number in a notification, and only when the time or place has changed.

## The keys

Sending needs three keys: one that lets the program collect messages from the database, and a pair that proves to Apple and Google who is sending. The first release of each version makes them by itself and stores them at Cloudflare (`scripts/release.sh`). Nobody has to copy them, and nobody ever sees them. Test and live have different ones.

If a key may have leaked, or the app at Cloudflare has been deleted and made again, make new ones:

1. Open the project at [Supabase](https://supabase.com/dashboard) (check the name: test or live), choose **SQL Editor**, and run `delete from public.sender;`
2. Open the newest run under [Release](https://github.com/SimIvers/svendborgturen/actions/workflows/release.yml), press **Re-run all jobs**, and approve live as usual.

Each phone is connected again the next time its member opens the app. Until then it gets nothing.

## Trying it on real phones

The automatic tests can't do this part. Use the [test version](https://svendborgturen-test.simon-sport.workers.dev), with one iPhone and one Android phone, and a made-up member on each.

1. On each phone, sign up or sign in. Open **Min profil**, then **Guide til iPhone og Android**, and follow the steps. On iPhone you sign in again after opening the app from the home screen.
2. Press **Slå notifikationer til** and allow it. **Min profil** should now say **Slået til på denne telefon**.
3. Close the app on both phones. On a computer, sign in as a third member and post a trip.
4. Within about a minute, both phones should show the trip: which way, day, departure and arrival, street and town, driver and seats, and no house number.
5. Tap it. The app should open on that trip.
6. Turn off **Besked om nye ture** on one phone and post another trip. Only the other phone should show it.
7. Try the messages about own trips. Let one phone's member book a trip that the other one drives, then change the time, then cancel it. The driver's phone should show the booking. The passenger's phone should show the new time, and then that the trip is cancelled. Tap one: the app should open on **Mine ture**.
