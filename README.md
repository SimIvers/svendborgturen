# Svendborgturen

A free community app for sharing car rides between Svendborg and Nyborg station.

Many people in Svendborg drive about 40 minutes to Nyborg to catch the train to Copenhagen. Svendborgturen will let drivers post their trips and let others book a free seat. It is not commercial and never handles money.

**Status:** being built. You can sign up, sign in, change your profile, address and password, delete your account, post a trip under **Tilbyd tur**, book a seat under **Find ture**, see your trips, change or cancel them or give up a seat under **Mine ture**, and get notifications about new trips and your own trips. Without notifications, you see what you missed when you open the app.

## Report a bug or suggest an idea

In the app, open **Min profil** and choose **Meld en fejl eller del en idé**. You don't need a GitHub account.

If you have one, you can also open an [issue](https://github.com/SimIvers/svendborgturen/issues/new/choose). Issues are public, so please leave out phone numbers, addresses and other people's names.

Found a way to see or do something that you shouldn't be able to? [Write to us instead](SECURITY.md).

## Run the app on your computer

You need two free programs first:

- [Node.js](https://nodejs.org), version 22.22 or newer. It runs the app's tools.
- [Docker Desktop](https://www.docker.com/products/docker-desktop/). It runs a small copy of the database on your computer. It has to be open before you start the database.

Then open a terminal (the window where you type commands) in the project's folder:

```bash
npm install         # download the components the app is built from
npm run db:start    # start the database (slow the first time)
npm run dev         # start the app
```

Open the address it shows, usually <http://localhost:5173>. Press Ctrl+C in the terminal to stop.

No real emails are sent from your computer. To find your sign-up code, open <http://127.0.0.1:54324>, where the emails end up instead.

Notifications can't reach a phone from your computer, so the app says that they are not ready there. The tests use made-up phones. [How notifications work](docs/notifications.md) explains the rest.

The app uses the database on your computer by itself. To build it for another database, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLIC_KEY`. The settings that a database needs for signing in are in [docs/sign-in-settings.md](docs/sign-in-settings.md).

## Run the tests

[How the app is tested](docs/testing.md) explains the whole flow. There are two kinds, and each has an example to copy:

- **Member tests** sign in as made-up members and check what they can and can't do in a real database. Example: `tests/members/sign-up.test.ts`.
- **Browser tests** open the whole app at phone size, in the same server that Cloudflare uses, and press the buttons. They run in the engines of Chrome (Android) and Safari (iPhone). They also check that each screen works for people with poor eyesight or a screen reader. Example: `tests/browser/sign-up.spec.ts`.

The first time, download the browsers that the tests use:

```bash
npx playwright install chromium webkit
```

The test of the backups needs [age](https://github.com/FiloSottile/age#installation), a small program that locks files.

Then:

```bash
npm run db:start       # start the database (slow the first time)
npm test               # run both kinds of test
npm run typecheck      # check that the pieces of code fit together
npm run db:stop        # stop the database when you are done
```

You can run one kind with `npm run test:members` or `npm run test:browser`, and one phone with `npm run test:browser -- --project iphone` (or `android`). After changing or downloading something in the `supabase` folder, run `npm run db:reset` to rebuild the database. This deletes what is in the copy on your computer, and nothing else.

### Setting the clock in a test

Many rules depend on the time, so tests can choose it.

- In a member test, call `setClock('2027-01-15T07:30:00+01:00')`. For this to work, database rules must ask `app_now()` for the time, never `now()`.
- In a browser test, use Playwright's `page.clock.setFixedTime(...)`.

The database only accepts a chosen time on your computer and in the automatic checks, never in the real app.

## Automatic checks

GitHub runs these on every pull request and before every release, and shows a red cross if one fails:

| Check | What it looks for |
|---|---|
| Type check | Pieces of code that don't fit together |
| Member tests | A rule in the database that no longer works |
| Browser tests | A screen that no longer works or is hard to use on Android or iPhone, or a database change that the previous app can't live with |
| Secret scan | Passwords or keys published by mistake |
| Component scan | Components with a known serious security problem |

Once a week, Dependabot (GitHub's update helper) opens pull requests with newer versions of the components.

## How changes are made

1. Every bug or idea starts as an issue. Those that members send from the app become issues by themselves, see [Feedback](docs/feedback.md).
2. The change is made on its own branch, starting with a test.
3. A pull request shows the change, and it is reviewed before it is merged into `main`.
4. Merging updates the test version. The owner tries it there, and approves it before it goes to the live version.

[Test version, live version and releases](docs/releases.md) explains how to release and how to go back. [Warnings by email](docs/warnings.md) explains how the owner hears about it when something breaks. [Emails](docs/emails.md) explains how codes are sent, and how the web address is connected. [The nightly clean-up](docs/clean-up.md) explains which personal details are deleted, and when. [Backups](docs/backups.md) explains how the data is saved every night and how to restore it. [Removing a member](docs/removing-a-member.md) is for when someone misuses the app. The privacy notice, which tells members how their details are used, is the part called `privacy` in `src/text.ts`. It must be updated in the same pull request as anything that changes what is saved, who sees it, how long it is kept or which companies handle it. [If data leaks](docs/data-leak.md) says what the owner must do, and whom to tell. [Statistics](docs/statistics.md) shows the owner how much the app is used.

## Licence

[MIT](LICENSE)
