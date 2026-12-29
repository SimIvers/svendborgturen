# Test version, live version and releases

There are two copies of the app. They share no database, keys or data.

| | Test version | Live version |
|---|---|---|
| Who it is for | The owner, to try changes. Only made-up people. | Members |
| How to recognise it | A dark bar at the top says **Testversion** | No bar |
| App at Cloudflare | `svendborgturen-test` | `svendborgturen` |
| Database at Supabase | `svendborgturen-test` | `svendborgturen-live` |
| Changes when | A pull request is merged | The owner approves |

## Releasing a change

1. Merge the pull request. GitHub runs the checks again, updates the test version, and [lets a robot open it](testing.md#3-after-every-release). This takes some minutes.
2. Open [Release](https://github.com/SimIvers/svendborgturen/actions/workflows/release.yml) and choose the newest run. The box **Test version** has a link. Try the change on your phone.
3. Happy with it? In the same run, press **Review deployments**, tick **live**, and press **Approve and deploy**.

Not happy? Don't approve. Live stays as it is. Approve only the newest run: an older one stops by itself if something newer has been merged. Approving an older one gives a "Run failed" email.

Each release updates the database first and the app after that. If the database can't be updated, the release stops and the old app stays.

### What members notice

Members have either the whole old release or the whole new one.

- **While live is being updated**, for less than a minute, the old app runs on the new database. The checks make sure that this works, see [How the app is tested](testing.md).
- **Someone who opens the app afterwards** gets the new release.
- **Someone who already has it open** gets the new release when they come back to the app, for example after locking the phone. It opens itself again on the same screen (`src/useNewRelease.ts`). If they are filling something in, or the screen shows something that is only shown once, it waits until they move on.

A release takes everything that has been merged, so approve it only when all of that is ready for members. A feature that needs several pull requests should not show up in the app before the last of them.

## Going back to the previous version

1. Open [Go back to the previous version](https://github.com/SimIvers/svendborgturen/actions/workflows/go-back.yml) and press **Run workflow**.
2. Choose **test** or **live**, and press the green **Run workflow** button.
3. For live, approve it in the same way as a release.

The old app is back within a minute or two. An open app changes when you come back to it, or when you reload the page. If GitHub doesn't work, do it at Cloudflare: **Workers & Pages**, choose the app, **Deployments**, the three dots next to the older version, **Rollback**.

Four things to know:

- **Only the app goes back, not the database.** Nothing that members have saved is lost.
- **Is the check for people on?** Going back to a version from before 28 December 2026 locks people out unless you [turn it off](sign-in-settings.md#turning-it-off) first.
- **Press it once.** Pressing it again goes back to the version you just left. If the same faulty app comes back, choose an older version at Cloudflare as described above.
- **The next release brings the newest code again.** Fix the mistake, or undo it with the **Revert** button on its pull request, before you approve another release.

### Rule for changing the database

The previous app must keep working after a database change, or going back would not help. Add new things in one release, and remove what they replace in a later one. Never edit a migration (a file in `supabase/migrations`) that has been merged. Add a new one. A check on every pull request makes sure of this, see [How the app is tested](testing.md).

## Can Supabase pause the live version?

Yes. On the free plan, [Supabase pauses a database](https://supabase.com/docs/guides/platform/free-project-pausing) that has had too little use for a week. It says that "a few" requests a day is typically enough, but doesn't promise it.

- **How we prevent it:** Cloudflare makes both versions use their database four times a day (`worker/index.ts`).
- **The safety net:** Supabase emails the owner about a week before it pauses anything. If that email comes, open the project at Supabase, which also counts as a sign of life, and create an issue.
- **If it is paused anyway:** open the project at Supabase and press **Resume project**. The data is still there.
- **The only guarantee** is Supabase's paid plan, which costs more than the budget for this project.

## The address search

Address suggestions come from [Adressevælger](https://github.com/Klimadatastyrelsen/adressevaelger), the Danish state's free address search. It asks for an access code (they call it a *token*). The app uses the shared code that they publish for everyone, which is temporary. It is not a secret: anyone who uses the app can see it.

If the app says that it can't search for addresses, and their guide shows a new code:

1. Open [Actions variables](https://github.com/SimIvers/svendborgturen/settings/variables/actions), press **New repository variable**, name it `ADDRESS_SEARCH_CODE`, and paste the new code.
2. Open the newest run under [Release](https://github.com/SimIvers/svendborgturen/actions/workflows/release.yml), press **Re-run all jobs**, and approve live as usual.

In the meantime, members can still save their profile without an address, and drivers can post trips with the address from their profile.

## Setting it up the first time

**This was done in December 2026.** It is kept here in case it has to be done again, and for those who [run their own copy](your-own-copy.md). It takes about 30 minutes, once the accounts and the two projects at Supabase exist. Some buttons may have slightly different names. **Never paste a password or key into an issue, a pull request or a chat.** They only go into the GitHub pages below.

### 1. Make two empty apps at Cloudflare

They will be filled by the first release. They must exist first, so that each key can be limited to one of them.

1. Open [Cloudflare](https://dash.cloudflare.com) and choose **Workers & Pages** (it may be under **Compute**).
2. Press **Create**, choose the **Hello World** example, name it exactly `svendborgturen-test`, and press **Deploy**.
3. Do the same again with the name `svendborgturen`.
4. On the **Workers & Pages** page, find **Account ID** and copy it. You need it in part 3 below. It is not a secret.

### 2. Make two places for keys at GitHub

GitHub calls them *environments*.

1. Open [Environments](https://github.com/SimIvers/svendborgturen/settings/environments), press **New environment**, name it `test`, and press **Configure environment**.
2. Under **Deployment branches and tags**, choose **Selected branches and tags**, press **Add deployment branch or tag rule**, write `main`, and press **Add rule**.
3. Do the same again with the name `live`.
4. For `live` only: tick **Required reviewers**, add yourself, leave **Prevent self-review** off, and press **Save protection rules**. This is what makes live wait for you.

### 3. Add the account ID

Open [Actions variables](https://github.com/SimIvers/svendborgturen/settings/variables/actions), press **New repository variable**, name it `CLOUDFLARE_ACCOUNT_ID`, and paste the Account ID.

### 4. Add the keys for test, then for live

A *secret* is a value that GitHub stores and never shows again. Do this whole part twice: first for `test`, then for `live`. Keep the [environment](https://github.com/SimIvers/svendborgturen/settings/environments) open in one browser tab, and fetch the keys in another.

**From Cloudflare, one secret.** This key (Cloudflare calls it a *token*) lets GitHub update one app and nothing else. Open **Manage Account**, **Account API Tokens**, and press **Create Token**. Choose to start from scratch, set the scope to **Specified Workers**, choose only `svendborgturen-test` (the second time only `svendborgturen`), and choose the role **Editor**. Create it and copy it, because it is shown only once.

- **Add environment secret**: `CLOUDFLARE_API_TOKEN`

**From Supabase, three secrets.** Open the project `svendborgturen-test` (the second time `svendborgturen-live`). If they don't exist yet, make both at Supabase first, in an EU region, and save each database password in your password manager.

- Press **Connect** at the top, choose **Session pooler** (the kind of address that GitHub can reach), and copy the address. Leave `[YOUR-PASSWORD]` in it as it is.
  **Add environment secret**: `DATABASE_ADDRESS`
- Take the database password from your password manager. If you don't have it, make a new one with **Reset database password** in the same window.
  **Add environment secret**: `DATABASE_PASSWORD`
- Open **Project Settings**, **API Keys**, and copy the **Publishable key**, which starts with `sb_publishable_`. Don't use the secret key on the same page.
  **Add environment secret**: `SUPABASE_PUBLISHABLE_KEY`

Each environment now has four secrets.

Notifications need keys too, but there is nothing to do: the first release makes them and gives them to Cloudflare. [How notifications work](notifications.md) says how to replace them.

### 5. Check the sign-in settings

Do this for `svendborgturen-test` and then for `svendborgturen-live` at [Supabase](https://supabase.com/dashboard).

1. Open **Authentication**, **Sign In / Providers**, and open **Email**.
2. **Confirm email** must be **on** for both. Off means that anyone can sign up without proving that the email is theirs. Set the shortest password to `8`, the code's (*OTP*) expiry to `3600` seconds and its length to `6`. Turn on **Require current password when changing password**. Press **Save**.
3. Leave **Phone** as it is. The app sends no text messages.
4. Open **Authentication**, **Rate Limits**. Check that verifying codes and asking for codes are both at `30` per 5 minutes. Don't raise those. The number of emails per hour is set in [Emails](emails.md).

[Sign-in settings](sign-in-settings.md) explains each value, and how to [check that people are people](sign-in-settings.md#checking-that-people-are-people).

**Nobody can sign up on live before the emails are set up.** [Emails](emails.md) has the steps. Until then, Supabase only sends to the owner's own address, and its email holds a link and not a code.

### Trying the sign-up on the test version

The test version emails real codes, but only to the addresses on your list, see [Emails](emails.md). To sign up as someone new with the same inbox, write `+1`, `+2` and so on before the `@`. Press **Start forfra** in the dark bar to sign out and begin again. Use made-up names and phone numbers.

To sign in again as someone you made earlier, note their email and password. To tidy up, open **Authentication**, **Users** in `svendborgturen-test` and delete people there. Always check the project's name first.

### 6. Set up the warnings

[Warnings by email](warnings.md) explains how to get an email when something breaks. The app works without it. [Backups](backups.md#setting-it-up) explains how to save the live data every night, which must be in place before real members join.

### 7. Try the way back once

After the first release, use **Go back to the previous version** on **test**. There is no older Svendborgturen yet, so the test address should show Cloudflare's "Hello World". Press it once more to get the app back.

If a release fails at Cloudflare with "Authentication error" and code 10000, some users have solved it by editing the key at Cloudflare and adding a second permission, **Workers Scripts: Read**, for the whole account. It allows reading, not changing.
