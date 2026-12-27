# How notifications work

1. **A member turns them on.** The phone asks for permission, and gives the app an address at its own notification service: Apple's for iPhones, usually Google's for Android. The database keeps that address.
2. **A driver posts a trip.** The database saves the trip and one message for each member who wants new-trip alerts, in the same step. Either both are saved or neither is.

   The same happens when someone books or leaves (a message to the driver), and when a trip gets a new time or place or is cancelled (a message to each passenger). These come even if new-trip alerts are turned off.
3. **Within a minute, the message is sent.** A small program at Cloudflare (`worker/notifications.ts`) asks the database every minute for messages that are waiting. It locks each one so that only that phone can read it, and hands it to Apple or Google, who deliver it.
4. **If that fails, it is tried again** after 1, 2, 4 minutes and so on, at most an hour apart. It stops after 12 tries, or when it is too late to be useful. A new-trip alert is useful until the trip departs or is cancelled. A message about someone's own trip is useful until 40 minutes after departure, or until there is newer news. For example, nobody hears that a trip has a new time after hearing that it is cancelled.

5. **If a phone keeps refusing for five minutes**, its member is told in **Min profil** and **Mine ture** that messages don't arrive, and the others on their trips are asked to call them, as with [members without notifications](#members-without-notifications). It ends by itself when a message gets through. The app can only see that Apple or Google has taken the message, not that the phone has shown it.

Signing out, or changing the password on another phone, stops notifications on that phone.

When a member deletes their account, the passengers on their upcoming trips are told that the trip is cancelled, and the drivers they had booked with are told that "En passager" has left. The name is already gone by then. The database does this however the account is deleted (`take_member_out_of_trips`), also at Supabase. In code, always use `close_account`, which first makes other changes to the same trips wait.

## Members without notifications

A member has notifications if at least one phone is connected, still signed in, and not refusing messages. Everyone else still gets the messages about their own trips saved (step 2), and the app helps in four ways:

- **They are told what they risk**, in **Mine ture** when they have trips, and in **Min profil**.
- **They are reminded to turn notifications on**, in the app on the home screen. Permission belongs to each phone, and on an iPhone the app on the home screen is separate from the browser. So it starts without permission there, even if the member said yes in the browser. **Besked om nye ture** is saved with the member, so it can be on while the phone is not ready. The reminder stays above the tabs in **Find ture** and **Mine ture** until notifications are on or the member closes it. The phone remembers that it was closed until the member signs out.
- **They see what they missed.** The view `my_trip_news` in the database holds what has happened on their own trips, until midnight after the day of the trip. The app shows what is new in **Find ture** and **Mine ture**, with a number on the **Mine ture** tab until they have opened it. Members with notifications see it too, because a notification can fail or be swiped away. The phone itself remembers what has been shown. The database never knows, so on a new phone it shows up as new again.
- **The others are told to call or text.** After a change or cancellation the driver sees the passengers without notifications, and after booking or leaving a passenger sees the driver if they have none.

## Things to know

- **On iPhone** it only works when the app is on the home screen, with iOS 16.4 or newer. Apple decides this.
- **25 messages are sent a minute** at most, because Cloudflare's free plan limits how much the program may calculate. Messages about people's own trips go first, and then alerts about the soonest trips. If hundreds of members turn alerts on, a new trip takes several minutes to reach everyone, and it is time to look at this again.
- **The address must belong to Google, Apple, Mozilla or Microsoft** (`connect_phone`), because our program calls it. If a real phone is refused, its service may use a new address: add it there.
- **Nobody can flood the others.** A driver can have 60 upcoming trips, and one person can book or change the same trip about 10 to 20 times. Leaving and cancelling always work.
- **Failed sending** shows up at Cloudflare: **Workers & Pages**, choose the app, **Logs**. The line says why, if Apple or Google gave a reason. If they keep failing, the owner [gets an email](warnings.md).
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
