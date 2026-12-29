# Sign-in settings

Supabase handles codes and passwords. Its settings for a developer's computer are in `supabase/config.jsonc`. The test version and the live version have their own settings, and they need these values. [Setting it up the first time](releases.md#5-check-the-sign-in-settings) shows where to find them.

| Setting | Value | Why |
|---|---|---|
| Confirm email | On | Nobody can use an email that isn't theirs |
| Confirm phone | On | The app sends no text messages. But if this is off, signing up with a password tells a stranger whether an email has an account |
| Code length | 6 digits | The app's text says 6. Supabase had it at 8 on the test version, so check it on both |
| Code expiry | 3600 seconds | Codes stop working after an hour |
| Time between emails to one person | 60 seconds | Stops someone from flooding another person's inbox |
| Shortest password | 8 characters | |
| Require current password when changing password | On | The app always asks for the current password. This makes Supabase check it as well, in case someone goes around the app. It has one gap: Supabase lets a sign-in made with an emailed code through, which is also how a forgotten password is reset |
| Checking codes, per internet address | 30 per 5 minutes | Stops someone from guessing a code |
| Asking for codes, per internet address | 30 per 5 minutes | |
| Signing in, per internet address | 150 per 5 minutes, at most 30 at once | Stops someone from guessing passwords |
| Send Email hook | On, with our program's address | Our program sends the codes, see [Emails](emails.md). The email is the same for everyone, so it doesn't tell whether an account exists |
| CAPTCHA protection | On, with Turnstile by Cloudflare, but only after the steps [below](#checking-that-people-are-people) | Stops programs from signing up, using up our emails or guessing passwords |
| Emails per hour | 100 | Supabase starts at 2, for everyone together |

Each release checks the first two, and that nobody can sign in without an email. Live isn't released if they are wrong. The rest must be checked by hand.

The three limits per internet address are Supabase's defaults (read 26 December 2026 in [its documentation](https://supabase.com/docs/guides/auth/rate-limits)). **The copy on your computer doesn't apply them**, so no test covers them. Check them by hand on the test version: the 31st wrong code within five minutes must be refused with "too many requests" (429). No test covers that a code expires after an hour either, so try an old code there too.

## The codes are emailed by our own program

Supabase's own email service is only for trying things out. It [sends only to the people in the owner's Supabase team, and at most two emails an hour](https://supabase.com/docs/guides/auth/auth-smtp). So Supabase hands each code to our program, which emails it. [Emails](emails.md) explains how, and how to set it up.

## Checking that people are people

[Turnstile](https://www.cloudflare.com/application-services/products/turnstile/) is a free check by Cloudflare of whether someone is a person or a program. It runs when someone asks for a code or signs in with a password. Most people see nothing, and a few have to tick a box. Members who are signed in already never meet it, except when they change their password.

The app asks Cloudflare and gives the answer to Supabase, which checks it with a secret key. It stops programs, and not a person who signs up by hand.

### Turning it on

This was done in December 2026, and is kept here in case it has to be done again. **Follow the order.** If Supabase asks for an answer that the app doesn't give, nobody can sign in or sign up.

1. At [Cloudflare](https://dash.cloudflare.com), open **Turnstile** and press **Add widget**. Name it `svendborgturen`. Add the addresses `svendborgturen.dk`, `svendborgturen.simon-sport.workers.dev` and `svendborgturen-test.simon-sport.workers.dev`. Choose the mode **Managed**, and create it. You get a **site key** (public) and a **secret key**. Leave the page open.
2. Open [Actions variables](https://github.com/SimIvers/svendborgturen/settings/variables/actions), press **New repository variable**, name it `TURNSTILE_SITE_KEY`, and paste the **site key**. Never put the secret key there.
3. Release to test again: open the newest run under [Release](https://github.com/SimIvers/svendborgturen/actions/workflows/release.yml) and press **Re-run all jobs**. Wait until the test version is updated.
4. At [Supabase](https://supabase.com/dashboard), choose `svendborgturen-test`. Open **Authentication**, **Bot and Abuse Protection** (it may also be called **Attack Protection**), turn on **Enable Captcha protection**, choose **Turnstile by Cloudflare**, paste the **secret key**, and save. The names may differ a little.
5. Open the test version, sign out and sign in again. If it works, do step 4 for `svendborgturen-live`, but only **after** live has been released with the site key.

### Turning it off

Turn **Enable Captcha protection** off at Supabase. It works at once and needs no release. Do it

- if people write that they can't sign in, for example because Cloudflare has a problem, and
- **before** you [go back](releases.md#going-back-to-the-previous-version) to a version from before 28 December 2026, because it doesn't give any answer.

### For whoever changes the code

- `src/humanCheck.ts` gets an answer. Each works once, so every request needs its own. Give it along with `signInWithOtp` and `signInWithPassword`, also in new screens. Checking a code and staying signed in need none (tried on 28 December 2026 with the copy of Supabase on a developer's computer).
- If Cloudflare gives no answer, the app asks Supabase without one, so that turning the check off at Supabase is enough.
- Only the test version has a made-up site key in the browser tests. They are in `tests/browser/human-check.spec.ts`, with a made-up Cloudflare. **No test covers the real one**, so try it by hand after a change.

## Leaked passwords

The app checks new passwords against [Have I Been Pwned](https://haveibeenpwned.com/Passwords), a free public list of leaked passwords. The password is scrambled on the phone, and only the first 5 of the 40 scrambled characters are sent, so the list never learns the password. If the list can't be reached, the app asks the person to try again.

The app does this check, not Supabase, whose own version needs a paid plan. Someone who goes around the app can therefore choose a leaked password, but only for their own account.
