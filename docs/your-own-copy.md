# Running your own copy

For someone who wants to run the app themselves, for example for another route. You are welcome to: the [licence](../LICENSE) allows it. To only try it, [start it on your computer](../README.md#try-it-on-your-computer) instead, which needs none of this.

There is no installer. You need to be comfortable with changing code, and setting up the accounts takes some hours. We haven't tried the whole way with a fresh copy ourselves, so please [open an issue](https://github.com/SimIvers/svendborgturen/issues/new/choose) if something is missing here.

**You become responsible for your members' details.** In the EU, that means following the GDPR. Write your own privacy notice before anyone joins, because ours names our owner.

## 1. Copy the code

Press **Fork** on GitHub. The copy is public, like this one. GitHub turns the automatic jobs off in a fork: open **Actions** and turn them on when you are ready.

Never put passwords or keys in the code. They go into GitHub's settings, as the guides below explain.

## 2. Change what belongs to Svendborgturen

| What | Where |
|---|---|
| The name, the contact address, all text and the privacy notice | `src/text.ts` |
| The name in the browser and on the home screen | `index.html` and `public/app-*.webmanifest` |
| The logo and icons | [`brand`](../brand/README.md) and `src/Logo.tsx` |
| The names of the two apps at Cloudflare, and their web addresses | `wrangler.jsonc` |
| The sender's name and address in emails | `worker/emails.ts` and, for emails on your own computer, `supabase/templates/code.html` |
| The repository that feedback goes to | `worker/feedback.ts` |
| The address that tells Apple and Google who sends notifications | `subject` in `worker/notifications.ts` |
| The live address that the checks open | `.github/workflows/daily-check.yml` and `scripts/check-previous-app.sh` |
| The repository that the backups take their program from | `backup/workflows` |
| The contact address for security problems | `SECURITY.md` |

Some tests look for the old name, address or repository, and will tell you what they miss. The guides in `docs` link to our GitHub pages and use our names, so replace `SimIvers/svendborgturen`, `svendborgturen.dk` and `svendborgturen-test.simon-sport.workers.dev` with your own as you read.

**Please choose your own name and logo**, so that members don't mix up the two services.

### Another route

The app knows one route, with a fixed station at one end.

| What | Where |
|---|---|
| The name of the station and the directions | `src/text.ts` |
| The travel time of 40 minutes | `src/time.ts`, and the function for the arrival time in `supabase/migrations/20261227140000_trips.sql` |
| Which municipalities the address search covers, and the postcode shown first | `src/addresses.ts` |
| Danish phone numbers with 8 digits | `src/details.ts` and `supabase/migrations/20261227220000_danish_phones_and_no_emails.sql` |

In the code and the database, the directions are called `to_nyborg` and `from_nyborg`. Members never see those names, so the easiest is to leave them. The address search only knows Danish addresses, and the rules follow Danish time. Another country needs more work.

Change the database by adding a new file in `supabase/migrations`, not by editing the old ones. A check refuses edited ones.

## 3. Make the accounts

All have free plans that were enough for us. Turn on two-step sign-in for each.

| Account | What for | Needed? |
|---|---|---|
| [GitHub](https://github.com) | The code, the checks and the releases | Yes |
| [Cloudflare](https://www.cloudflare.com) | Shows the app, and sends notifications and emails | Yes |
| [Supabase](https://supabase.com) | Database and sign-in. Make two projects, one for test and one for live, in a region near your members | Yes |
| A web address | Brevo needs one to send emails from. This is the only thing that costs money | Yes, for real members |
| [Brevo](https://www.brevo.com) | Emails with sign-up codes | Yes, for real members |
| [Sentry](https://sentry.io) | Emails you when something breaks | No, but you won't hear about problems |

## 4. Set it up

Follow these in order:

1. [Test version, live version and releases](releases.md#setting-it-up-the-first-time): the apps, the keys and the first release.
2. [Emails](emails.md#setting-it-up): without them, nobody can sign up.
3. [The check that people are people](sign-in-settings.md#checking-that-people-are-people), against programs that sign up.
4. [Warnings by email](warnings.md#setting-it-up).
5. [Backups](backups.md#setting-it-up): before real members join. You need a private repository of your own for them.
6. [Feedback from the app](feedback.md#setting-it-up), if you want it. Without it, the app asks members to write an email.

In your repository's **Settings**, under **Rules**, also protect `main`: require a pull request, and require the checks **Type check**, **Member tests**, **Browser tests**, **Secret scan** and **Component scan**. Otherwise a change with mistakes can be merged.

## Getting our later changes

Your copy doesn't follow ours by itself. On your fork's page, **Sync fork** fetches our newest changes. If you have changed the same lines, you have to choose between them.
