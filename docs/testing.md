# How the app is tested

Every change goes through the same four steps. If something fails, it stops there. To run the tests yourself, see [Running the tests](#running-the-tests-on-your-computer).

```mermaid
flowchart TD
  A[1. A change is made, starting with a test] --> B[2. Checks on the pull request]
  B -->|all green| C[Merged into main]
  C --> D[Checks again, then the test version is updated]
  D --> E[3. A robot opens the real test version]
  E -->|works| F[The owner tries it and approves]
  F --> G[Live is updated, and a robot opens it too]
  G --> H[4. A daily check every morning]
```

## 1. While a change is made

A new feature or a fix starts with a test that fails. The code is written until it passes. So every rule in the app has a test that would notice if it stopped working.

## 2. On every pull request

A *pull request* is a proposed change on GitHub. It can't be merged before these are green:

| Check | What it does |
|---|---|
| **Type check** | Finds pieces of code that don't fit together |
| **Member tests** | Made-up members try what they may and may not do, in a real database. They also cover notifications, emails, clean-up and backups |
| **Browser tests** | Green when these three are: |
| · **Android** | A robot uses every screen in Chrome's engine at phone size, and checks that it works for people with poor eyesight or a screen reader |
| · **iPhone and whole story** | The same screens in Safari's engine, which every browser on an iPhone uses. Then the whole story, see below |
| · **Previous app with new database** | Checks that a release can be undone, see below |
| **Secret scan** | Finds passwords or keys published by mistake |
| **Component scan** | Finds components with a known serious security problem |

**The whole story** (`tests/browser/whole-story.spec.ts`) is an *end-to-end test*: it takes no shortcuts. One person with an Android phone and one with an iPhone sign up with an emailed code. One posts a trip, the other gets the notification and books, the time changes, and the trip is cancelled. The program that sends notifications at Cloudflare does the sending. It finds parts that work alone but not together.

**An older iPhone** (`tests/browser/older-iphone.spec.ts`) runs with the iPhone tests. Apple stops updating old phones, so some members have an old version of Safari. The app is made for iOS 15.4 and newer, and this test opens it, signs in and books a seat in Safari's engine from 2022. One line that an old phone doesn't understand gives an empty page, and no crash report is sent. On an even older iPhone the app doesn't open.

**Previous app with new database** (`scripts/check-previous-app.sh`) only has work to do when a change touches the database. It fills a database with the previous app, updates it as a release does, and runs all the previous app's Android tests again. It also refuses a change to a migration (a database update) that was already merged. It runs twice: once with the last merged change, and once with the release that is live now, because live can be many changes behind. So something can only be removed from the database once live has an app that no longer uses it. If live doesn't answer, the second run gives a warning and lets the change through, so that live can still be repaired.

The same checks run once more when the change is merged. There, a browser test that fails gets a second try, because it was green on the pull request a moment before. Something that is really broken fails twice.

## 3. After every release

A robot opens the real address on both kinds of phone (`tests/deployed`). It checks that the app opens, that the database answers, that a stranger can't read anything about members, and that the program at Cloudflare is there. It changes nothing.

If this fails on the test version, live can't be approved. If it fails on live, [go back to the previous version](releases.md#going-back-to-the-previous-version).

## 4. Every morning

The [Daily check](https://github.com/SimIvers/svendborgturen/actions/workflows/daily-check.yml) opens the live version. It also asks the address search and the list of leaked passwords a question each (`tests/outside`), because they belong to others and can change without telling us. If something is wrong, the owner gets [an email](warnings.md).

Between the checks, the app itself reports crashes, see [Warnings by email](warnings.md).

GitHub turns off daily jobs in a public repository after 60 days without changes, and emails the owner first. Turn it on again with the button on the page above.

## When a check is red

1. Open the red check on the pull request, and find the line with ✘. The name of the test says what no longer works.
2. For the browser tests, open **Summary** and download **what-failed** at the bottom. It has a picture of the screen, and a recording called `trace.zip` that can be opened on [trace.playwright.dev](https://trace.playwright.dev). They are kept for a week and show only made-up people.
3. Fix the code. Never delete, skip or weaken a test to make it green.

When this happens in a release, GitHub sends the owner an email called **Run failed**. The release really has stopped, but members rarely notice: live is only affected if **Live version** or **Try the live version** is red. Open the run to see which.

## What a person still has to try

- **Real notifications on real phones.** The tests stop at the door of Apple's and Google's services.
- **Real emails**, and whether they land in spam.
- **How it feels** on a phone in the hand. Try each release on the test version before approving live.

## Running the tests on your computer

First [get the app running](../README.md#try-it-on-your-computer). There are two kinds of test, and each has an example to copy:

- **Member tests** sign in as made-up members and check what they can and can't do in a real database. Example: `tests/members/sign-up.test.ts`.
- **Browser tests** open the whole app at phone size, in the same server that Cloudflare uses, and press the buttons. Example: `tests/browser/sign-up.spec.ts`.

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
- In a browser test that only looks at the app, use Playwright's `page.clock.setFixedTime(...)`. If the database's rules matter too, use `setClock` from `tests/browser/people.ts`.

The database only accepts a chosen time on your computer and in the automatic checks, never in the real app.

## For whoever changes the code

- Tests of single rules belong in `tests/members`, and tests of single screens in `tests/browser`. Keep the whole story to the main road.
- Safari's engine in the tests has no notifications, so `phoneThatAnswers` adds made-up ones. While Playwright's clock is running, it also hides the details of a crash.
- The app's background program (`public/service-worker.js`) is turned off in the iPhone tests, because Playwright can't control the engine's requests once it runs. Tests of it need `test.skip(({ browserName }) => browserName === 'webkit', …)`.
- If a rule is changed on purpose, a test of the previous app may have to fail. Write why in the new migration, with a line for each test: `-- previous app may fail: the name of the test`.
- We don't compare pictures of the screens. They change with every small adjustment, and would be red far more often than something is wrong.
