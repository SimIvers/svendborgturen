# Sign-in settings

Supabase handles codes and passwords. Its settings for a developer's computer are in `supabase/config.jsonc`. The test version and the live version have their own settings, and they need these values. [Setting it up the first time](releases.md#5-check-the-sign-in-settings) shows where to find them.

| Setting | Value | Why |
|---|---|---|
| Confirm email | **On for live**, off for test | On live, nobody can use an email that isn't theirs. For test, see below |
| Confirm phone | On | The app sends no text messages. But if this is off, signing up with a password tells a stranger whether an email has an account |
| Code length | 6 digits | The app's text says 6 |
| Code expiry | 3600 seconds | Codes stop working after an hour |
| Time between emails to one person | 60 seconds | Stops someone from flooding another person's inbox |
| Shortest password | 8 characters | |
| Require current password when changing password | On | The app always asks for the current password. This makes Supabase check it as well, in case someone goes around the app. It has one gap: Supabase lets a sign-in made with an emailed code through, which is also how a forgotten password is reset |
| Checking codes, per internet address | 30 per 5 minutes | Stops someone from guessing a code |
| Asking for codes, per internet address | 30 per 5 minutes | |
| Signing in, per internet address | 150 per 5 minutes, at most 30 at once | Stops someone from guessing passwords |
| Send Email hook | On, with our program's address | Our program sends the codes, see [Emails](emails.md). The email is the same for everyone, so it doesn't tell whether an account exists |
| Emails per hour | 100 | Supabase starts at 2, for everyone together |

The three limits per internet address are Supabase's defaults (read 26 December 2026 in [its documentation](https://supabase.com/docs/guides/auth/rate-limits)). **The copy on your computer doesn't apply them**, so no test covers them. Check them by hand on the test version once it sends real codes (#24): the 31st wrong code within five minutes must be refused with "too many requests" (429). No test covers that a code expires after an hour either, so try an old code there too.

## The test version skips the code

So that the owner can try signing up again and again, the test version sends no email and accepts any 6 digits (`src/emailCodes.ts`). This needs **Confirm email** to be off in the test database, which holds only made-up people.

Live can't be tricked the same way. The shortcut is left out when the live app is built, and the live database refuses to let anyone in without the emailed code, whatever the app says. **So never turn Confirm email off for `svendborgturen-live`.**

Issue #24 brings real emails to the test version. Turn the setting on again there, and remove the shortcut.

## The codes are emailed by our own program

Supabase's own email service is only for trying things out. It [sends only to the people in the owner's Supabase team, and at most two emails an hour](https://supabase.com/docs/guides/auth/auth-smtp). So Supabase hands each code to our program, which emails it. [Emails](emails.md) explains how, and how to set it up.

## Leaked passwords

The app checks new passwords against [Have I Been Pwned](https://haveibeenpwned.com/Passwords), a free public list of leaked passwords. The password is scrambled on the phone, and only the first 5 of the 40 scrambled characters are sent, so the list never learns the password. If the list can't be reached, the app asks the person to try again.

The app does this check, not Supabase, whose own version needs a paid plan. Someone who goes around the app can therefore choose a leaked password, but only for their own account.
