# Svendborgturen

A free community app for sharing car rides between Svendborg and Nyborg station, in Denmark.

Many people in Svendborg drive about 40 minutes to Nyborg several times a week to catch the train to Copenhagen. In Svendborgturen, drivers post their trips and others book a free seat. It is not commercial, shows no ads and never handles money.

**The app is live at [svendborgturen.dk](https://svendborgturen.dk).** It is in Danish and made for phones.

> **Vil du bare køre med?** Åbn [svendborgturen.dk](https://svendborgturen.dk) på din telefon og opret en profil. Resten af denne side er til dem, der vil se, hvordan appen er lavet.

| Front page | Find a trip | My trips |
|---|---|---|
| <img src="docs/pictures/front-page.png" width="240" alt="The front page, with a drawing of Svendborgsundbroen and buttons for signing up and signing in"> | <img src="docs/pictures/find-trips.png" width="240" alt="A list of trips to Nyborg, each with times, street, driver, free seats and a button for booking"> | <img src="docs/pictures/my-trips.png" width="240" alt="A booked trip, with the driver's phone number and buttons for calling, texting and opening the map"> |

<sub>Everyone in the pictures is made up.</sub>

## What it does

- **Offer a trip:** choose the direction, day, time, address and number of seats.
- **Book a seat** with one tap and a confirmation. The driver hears about it at once.
- **Get notifications** on the phone about new trips, bookings, changes and cancellations. Members without notifications see what they missed when they open the app, and the others on the trip are told to call them.
- **Protect members' details:** phone numbers and house numbers show only to those on the trip, from 24 hours before departure. Names are removed from trips after 30 days.
- **Leave at any time:** members can delete their account in the app.

## How it is built

| Part | What it uses |
|---|---|
| The app on the phone | [React](https://react.dev) and [TypeScript](https://www.typescriptlang.org), built with [Vite](https://vite.dev). It runs in the browser and can be added to the home screen |
| Hosting, and a small program that sends notifications and emails | [Cloudflare Workers](https://workers.cloudflare.com) |
| Database and sign-in | [Supabase](https://supabase.com). The rules for who may see and do what are in the database, not only in the app |
| Emails with sign-up codes | [Brevo](https://www.brevo.com) |
| Reports of crashes, without personal details | [Sentry](https://sentry.io) |
| Tests | [Vitest](https://vitest.dev) and [Playwright](https://playwright.dev) |

It is run by one person with free plans. The only thing that costs money is the web address.

| Folder | What is in it |
|---|---|
| `src` | The app. All Danish text is in `src/text.ts` |
| `worker` | The small program at Cloudflare |
| `supabase` | The database: its tables and rules |
| `tests` | The tests |
| `docs` | [The documentation](#documentation) |
| `backup`, `scripts`, `.github` | Backups, releases and automatic checks |

## Try it on your computer

You need two free programs first:

- [Node.js](https://nodejs.org), version 22.22 or newer. It runs the app's tools.
- [Docker Desktop](https://www.docker.com/products/docker-desktop/). It runs a small copy of the database on your computer. It has to be open before you start the database.

Then open a terminal (the window where you type commands) and run:

```bash
git clone https://github.com/SimIvers/svendborgturen.git   # download the code
cd svendborgturen
npm install         # download the components the app is built from
npm run db:start    # start the database (slow the first time)
npm run dev         # start the app
```

Open the address it shows, usually <http://localhost:5173>. Press Ctrl+C in the terminal to stop the app, and run `npm run db:stop` to stop the database. You need no accounts or keys, and nothing you do there reaches the real app.

- **Sign-up codes** are not really emailed. Open <http://127.0.0.1:54324> to find them.
- **Notifications and the feedback form** don't work there, because they need the program at Cloudflare. The tests cover them with made-up phones and a made-up GitHub.
- **The address search** is the real one, so it needs the internet.

[How the app is tested](docs/testing.md) explains how to run the tests.

## Use it for your own route

You are welcome to copy the app, change it and run it yourself, also for another route. [Running your own copy](docs/your-own-copy.md) lists the accounts you need and everything in the code that belongs to Svendborgturen. Expect to change code: the route, the language and the contact details are not settings.

## Help out

- **Something wrong, or an idea?** In the app, open **Min profil** and choose **Meld en fejl eller del en idé**. You don't need a GitHub account. If you have one, you can also [open an issue](https://github.com/SimIvers/svendborgturen/issues/new/choose). Issues are public, so please leave out phone numbers, addresses and other people's names.
- **Want to change the code?** Read [Contributing](CONTRIBUTING.md) first.
- **Found a security problem?** Please [tell us privately](SECURITY.md).

## Documentation

**To understand the app**

- [The words we use](CONTEXT.md), such as trip, booking, cancel and leave
- [Decisions](docs/adr), and why we made them
- [Notifications](docs/notifications.md)
- [Rules against misuse](docs/misuse.md)
- [What is deleted, and when](docs/clean-up.md)
- [The logo](brand/README.md)

**To change it**

- [Contributing](CONTRIBUTING.md)
- [Tests and checks](docs/testing.md)
- [Running your own copy](docs/your-own-copy.md)

**To run it** (written for the owner)

- [Test version, live version and releases](docs/releases.md)
- [Sign-in settings](docs/sign-in-settings.md)
- [Emails and the web address](docs/emails.md)
- [Warnings when something breaks](docs/warnings.md)
- [Backups and restoring](docs/backups.md)
- [Feedback from members](docs/feedback.md)
- [Statistics](docs/statistics.md)
- [Removing a member](docs/removing-a-member.md)
- [If data leaks](docs/data-leak.md)

The app is built with [Claude Code](https://claude.com/claude-code). `CLAUDE.md`, `docs/agents` and `.claude` hold its instructions.

## Licence

[MIT](LICENSE): you may use, change and share the code, also commercially, as long as you keep the licence text with it. The files in `.claude/skills` are made by Supabase and have [their own MIT licence](.claude/skills/LICENSE-supabase).
