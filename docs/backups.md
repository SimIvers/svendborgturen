# Backups

If the live data is lost, the service can be restored from the night before. A copy of the live database is made every night, locked, and kept for 30 days in a **private** repository at GitHub, `svendborgturen-backup`. The test version has only made-up people, so it has no backups.

| What | When | Kept for |
|---|---|---|
| **Nightly backup:** members, trips, bookings, messages, and everything needed to sign in again | Every night. Planned for 3:41 (4:41 in summer), but GitHub often starts it later in the morning. Always after the [clean-up](clean-up.md) | 30 days |
| **Closed accounts:** which accounts are gone, and which emails can't sign up again | Several times a day. We ask for every hour, but GitHub leaves most of them out | 7 days. Each list covers the last 35 days, so only the newest is needed |

GitHub deletes the files by itself when the time is up. It is not punctual, but that does no harm.

**Why the second list?** A backup still has the accounts that were deleted after it was made. Without the list, a restore would bring those people back.

## The keys

The files are locked with [age](https://age-encryption.org), a well-known program for this. It uses two keys:

- **The public key only locks.** GitHub has it.
- **The secret key opens.** Only the owner has it, in the password manager and on paper. It isn't at Supabase or Cloudflare, Claude never sees it, and GitHub only gets it for the few minutes that a restore takes. **If it is lost, nobody can open the backups.** Then make a new pair, and the backups work again from the next night.

The key that scrambles the emails of [removed members](removing-a-member.md) is in the backup too, in a file of its own.

So someone who gets into GitHub can't read the backups. They could do harm in other ways, so keep two-step sign-in on.

## If a backup fails

The owner gets an email in two ways: normally from GitHub as soon as a run fails (it writes to whoever added the files), and from [Sentry](warnings.md) if no backup has finished for 36 hours, or no list for 26 hours. The second also covers runs that never started.

Open **Actions** in `svendborgturen-backup`, choose the failed run, and give Claude the text of the error. **Run workflow** makes a new backup at once.

## Setting it up

**This was done in December 2026.** It is kept here in case it has to be done again, which takes about 15 minutes. The backups run in the private repository [svendborgturen-backup](https://github.com/SimIvers/svendborgturen-backup), which only the owner can open, and do nothing until step 3.

1. **Make the keys.** Open [make-key.html](../backup/make-key.html), press **Download raw file**, open the file on your computer, and press **Make the keys**. Save the secret key in your password manager, and write it on paper. Keep the page open for step 3. It can't send anything.
2. **Add the live database.** In `svendborgturen-backup`, open [Actions secrets](https://github.com/SimIvers/svendborgturen-backup/settings/secrets/actions), and press **New repository secret** for each of these:
   - `DATABASE_ADDRESS`: at Supabase, open `svendborgturen-live`, press **Connect**, choose **Session pooler**, and copy the address. Leave `[YOUR-PASSWORD]` in it as it is.
   - `DATABASE_PASSWORD`: the database password for live, from your password manager. Don't make a new one, because releases use it too.
3. **Add the public key.** Open [Actions variables](https://github.com/SimIvers/svendborgturen-backup/settings/variables/actions), press **New repository variable**, name it `BACKUP_PUBLIC_KEY`, and paste the key that starts with `age1`. From now on, backups run by themselves.
4. **Try it.** Under [Actions](https://github.com/SimIvers/svendborgturen-backup/actions), open **Nightly backup**, press **Run workflow**, and do the same with **Closed accounts**. Both should get a green tick.
5. **Practise a restore**, as below.

If the repository ever has to be made again: make it **private**, put the three files from `backup/workflows` in its folder `.github/workflows`, and replace `PUT_THE_COMMIT_HERE` in two of them with the long number of the newest change in `main`.

## Practising a restore

Do this once a year. It takes a few minutes and touches neither test nor live: the newest backup goes into a database that exists only during the run.

1. In `svendborgturen-backup`, add the secret `BACKUP_SECRET_KEY` with your secret key.
2. Under **Actions**, open **Restore**, press **Run workflow**, leave it on **practice**, and press the green button.
3. When it is green, open the step **Run backup/empty-database.sh start**. The step **Run backup/restore.sh files** is skipped, because it is only for a real restore. The last lines say how many accounts, members, trips and bookings came back. Is that about as many as you expect?
4. **Delete the secret `BACKUP_SECRET_KEY` again.** The key must not stay in the same place as the backups.

| Practised | With | Result |
|---|---|---|
| 27 December 2026, and again in the checks of every pull request | Made-up members, in a local database (`tests/members/backup.test.ts`) | Members could sign in and saw their trips. Accounts closed after the backup stayed closed |
| 29 December 2026 | The real backup of live, by the owner | The restore was green, and the numbers fitted |

## Restoring for real

Ask Claude to go through it with you. Expect one to two hours. The app is closed meanwhile.

**It always goes into a new, empty project.** The damaged one is left alone, in case something can still be saved from it.

1. **Save the newest list.** If the live database still answers, run **Closed accounts** in `svendborgturen-backup`, so that the list is up to date. If the damage may have reached the list itself, don't: use an older run instead, and give its number in step 5.
2. **Close the app.** At [Supabase](https://supabase.com/dashboard), open `svendborgturen-live`, and choose **Settings**, **General**, **Pause project**. This also makes room for the new one: the free plan allows two active projects, and [paused ones don't count](https://supabase.com/docs/guides/platform/billing-faq).
3. **Make the new project** in an EU region, with a new database password in your password manager. Never use one that has been used before.
4. **Tell the backup repository about it.** Add the secrets `NEW_DATABASE_ADDRESS` and `NEW_DATABASE_PASSWORD` (found as in [part 4 of the setup](releases.md#4-add-the-keys-for-test-then-for-live)), and `BACKUP_SECRET_KEY`.
5. **Restore.** Run **Restore** and choose **new project**. It takes the newest backup. If the mistake happened before that, open an older run of **Nightly backup** and give the number at the end of its address.

   **Were accounts deleted by mistake?** Then the mistake is on the list of closed accounts too, and they would be deleted again. Give the time just before it happened under **closed_before**. Accounts that members really deleted after that time then come back too, so tell those members. People you removed stay out.
6. **Look at the numbers** in the last lines. If something is wrong, or the run failed, delete the new project and begin again from step 3. The backup isn't changed by this.
7. **Set up the new project.** Go through its [sign-in settings](releases.md#5-check-the-sign-in-settings).
8. **Point live to it.** In the main repository, replace the three Supabase secrets of the environment `live` (`DATABASE_ADDRESS`, `DATABASE_PASSWORD`, `SUPABASE_PUBLISHABLE_KEY`). Open [Release](https://github.com/SimIvers/svendborgturen/actions/workflows/release.yml), press **Run workflow**, and approve live as usual. The app is now open again.
9. **Tidy up.** In `svendborgturen-backup`, put the new address and password in `DATABASE_ADDRESS` and `DATABASE_PASSWORD`, and delete `BACKUP_SECRET_KEY` and the two `NEW_` secrets. Run **Nightly backup**. Delete the old project when you are sure that you don't need it.
10. **Tell the members** what is written below.

What the restore does by itself before the app opens: it closes the accounts that were deleted or removed since the backup, keeps removed emails out, and removes personal details from trips older than 30 days.

### What members should know afterwards

- **Everything since the backup is gone:** new accounts, trips, bookings, cancellations, and changes to a profile. Everyone should check **Mine ture**, and call or text about trips in the next few days.
- **Everyone has to sign in again**, with the password they had when the backup was made. Notifications start again on each phone once they have.
- **If the old database was completely lost,** accounts deleted after the newest list was saved are back. That can be up to about half a day, because GitHub only saves the list every 4 to 11 hours. Those people must delete their account again.

## For whoever changes the code

- **A new table is backed up by itself.** If a table must not be restored, leave it out in `backup/backup.sh`.
- **Every way of closing an account** is noted in `closed_accounts` by a trigger on Supabase's own table of accounts. The nightly clean-up deletes lines older than 35 days.
- **Rows that a migration adds to a table** would be there twice after a restore, and the test then fails. Leave the table out, as with `jobs`.
- **The backup repository runs one exact version of `backup/`**, so that a mistake in `main` can't reach the live database without the owner's approval. After changing `backup.sh`, `common.sh` or `scripts/database-address.sh`, put the new commit in its two files. `restore.yml` uses `main`.
- **The two jobs add themselves to `jobs`** when they first finish, not in a migration. Otherwise test would warn about backups that it doesn't have.
- **Never run a backup in this repository.** Its logs and files are public. The backup repository stops if it isn't private.
- **When Supabase moves to a newer Postgres**, change `postgres_tools` in `backup/common.sh` to the same main version.
- **Cost:** nothing. Private repositories get about 2,000 free minutes a month and 500 MB for files. This uses about 800 minutes.
