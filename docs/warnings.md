# Warnings by email

The owner gets an email when something breaks. The app and the small program at Cloudflare send reports to [Sentry](https://sentry.io), a service that gathers them and sends the emails.

| What the email says | What has happened | When it comes |
|---|---|---|
| A technical name, such as **TypeError** | The app or the program has crashed: there is a mistake in the code | At once from the app. Within half an hour from the program |
| **Notifications are not reaching members** | At least one notification has failed five times, or has waited half an hour without a try | 15 to 60 minutes after the first failure |
| **Emails can not be sent** | Someone asked for a code, and it could not be emailed. Or the email service refused our key or a warning about an unused account during the night, or an email to the owner about a new member. See [Emails](emails.md) | At once |
| **Feedback from the app can not be sent to GitHub** | A member sent a bug or an idea, and GitHub didn't take it. The key has probably run out. See [Feedback](feedback.md) | At once |
| **A regular job has not run on time** | The job named in the email didn't finish when it should | Depends on the job. For `use_the_database`, 13 hours after it last ran. For `clean_up`, 49 hours. For `backup`, 36 hours, and for `closed_accounts`, 26 hours (see [Backups](backups.md)). `daily_check` means that the [daily check](testing.md#4-every-morning) found something wrong: open its newest run at GitHub to see what |
| **Someone has cancelled or left many trips** | One member has cancelled or left at least 5 trips in 7 days. See [Misuse](misuse.md) | Within half an hour, at most once a day |
| **Someone has booked with many drivers** | One member has booked with 10 different drivers in 7 days, so they can't book with any new ones for now. See [Misuse](misuse.md) | Within half an hour, at most once a day |
| Something about the monitor **program-at-cloudflare** | The program has stopped, so no notifications are sent | After about an hour |

Each email says whether it is from `test` or `live`. Sentry may put several problems that come close together in one email, up to half an hour later.

## When an email comes

**Claude picks up most problems by itself.** It looks in Sentry every two hours, from 6:24 to 22:24 Danish time. If there is a mistake in the code, Claude fixes it, tests it and gets a release ready.

| Claude does | You do |
|---|---|
| Finds the cause, and fixes it with a test that would have caught it | [Approve the release](releases.md#releasing-a-change) for live when Claude says that it is ready |
| Merges the fix when all checks pass, so it reaches the test version | Look into the two warnings about **someone** who has cancelled or booked a lot. Claude never sees who it is, see [Misuse](misuse.md) |
| Presses **Resolve** in Sentry when the fix is on live | What only you can, such as making a new key. Claude tells you how |

You don't have to wait for the next look. Give Claude the link in the email, or the text, and ask what is wrong.

**Remember Resolve** for what you handle yourself. Sentry emails once about each problem, and again only if a problem that was resolved comes back. If an old one is left open, you won't hear about it the next time.

The looks are a scheduled task in the owner's Claude project. Ask Claude there to change how often it looks, or to stop. Those who run [their own copy](your-own-copy.md) don't get this, and have to look at the emails themselves.

## What is in a report

Only the version, the kind of phone (iPhone or Android), the kind of mistake and where in the code it happened. Names, phone numbers, emails, addresses and messages are never sent. The internet address of the phone is not saved, and neither is the rough location that Sentry would otherwise work out from it. That depends on two settings in Sentry, see part 2 below.

This works because `src/errorReports.ts` puts each report together from a few harmless parts, instead of removing what must not be there. Anything in quotes in an error message is left out, because browsers put values there.

## Setting it up

**Parts 1 to 4 were done on 27 December 2026.** They are kept here in case it has to be done again, which takes about 10 minutes. Until it is done, the app works as usual but sends no reports. Some buttons may have slightly different names.

### 1. Make a project at Sentry

1. Open [Sentry](https://sentry.io), choose **Projects**, and press **Create Project**.
2. Choose **React** as the platform.
3. Under alerts, choose the option to make them later (**I'll create my own alerts later**).
4. Name it `svendborgturen` and press **Create Project**.
5. The next page shows some code with an address called the **DSN**. It looks like `https://` followed by letters and numbers, an `@`, and more. Copy only the address, without the quotes. You don't need the rest of that page. If you leave it, you find the DSN again under the project's **Settings**, **Client Keys (DSN)**.

### 2. Tell Sentry not to save internet addresses or locations

In the project's **Settings**, open **Security & Privacy**.

1. Turn on **Prevent Storing of IP Addresses**. The reports already ask for this. The setting is an extra safeguard.
2. Under **Advanced Data Scrubbing**, press **Add Rule**. Choose the method **Remove** and the data type **Anything**, write `$user.geo.**` as the source, and save. Without this rule, Sentry saves the city that an internet address seems to be in, [even when it doesn't save the address](https://docs.sentry.io/security-legal-pii/scrubbing/server-side-scrubbing/).

### 3. Ask for emails

1. Open **Alerts** and press **Create Alert**.
2. As the source, choose all issues in the project `svendborgturen`. Leave the environment at **All Environments**.
3. Under **When**, add two: **A new issue is created** and **A resolved issue regresses**. Leave **If** empty.
4. Under **Then**, choose **Notify on preferred channel**, **Member**, and yourself.
5. Press **Create Alert**.

### 4. Tell the app where to send reports

1. Open [Actions variables](https://github.com/SimIvers/svendborgturen/settings/variables/actions), press **New repository variable**, name it `SENTRY_DSN`, and paste the DSN. It is not a secret: it only lets someone send reports, not read them.
2. Open the newest run under [Release](https://github.com/SimIvers/svendborgturen/actions/workflows/release.yml), press **Re-run all jobs**, and approve live as usual. Or wait: the next release does the same.

### 5. Try each warning

1. Open [Try the warnings](https://github.com/SimIvers/svendborgturen/actions/workflows/try-warnings.yml), press **Run workflow**, choose **test**, and press the green **Run workflow** button.
2. Eight problems should arrive by email, one for each row in the table at the top. Some of them may share an email, so count the problems and not the emails. Give it half an hour.
3. In Sentry, press **Resolve** on the seven that say `only_a_try`. The one about `program-at-cloudflare` ends by itself within half an hour.
4. Do the same with **live**, but only once the live version sends reports. Otherwise Sentry starts waiting for signs of life that don't come.

No emails? Look under **Issues** in Sentry. If the problems are there, check the alert in part 3. If not, open the run at GitHub and see what it says.

## For whoever changes the code

- **A new regular job** adds a row to the table `jobs` in its migration, with how long after its last run the owner should hear about it. Every time it has finished, it calls `job_finished`, or updates the row itself if it runs in the database. Nothing else is needed. The backups are the exception: they [add themselves](backups.md#for-whoever-changes-the-code), because only live has them.
- **Test and live share one Sentry project**, because Sentry's free plan watches one program for signs of life. It keeps the two versions apart.
- **The free plan takes 5,000 reports a month.** The program therefore reports at most twice an hour, and the app at most five crashes each time it is opened. [Why we don't use Sentry's own component](adr/0004-own-error-reports.md).
- **Readable code:** the app is published with source maps (files that tell which line of our code each part came from), so Sentry can point to the right line.
- **After "Go back" to a version from before this existed**, Sentry reports that `program-at-cloudflare` has stopped. That is expected. In the same way, `clean_up` is reported as late after going back to a version from before the [nightly clean-up](clean-up.md).
