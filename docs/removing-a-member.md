# Removing a member

For the owner, when someone misuses the app. There is no screen for it, so that nobody who gets into the app can do it.

Removing someone does the same as when they delete their account themselves:

- Their upcoming trips are cancelled, and their seats on other trips become free. The people affected are told, but not who it was or why.
- Their name, phone number, email and address are deleted at once, and they are signed out everywhere.

In addition, the same email can't sign up again. The app only says that the email can't be used. **It can't be undone:** the account and its trips don't come back. You can only let the email sign up again (see below).

Someone who is determined can join again with another email. If that happens, remove them again.

## How to do it

There are two ways. **Never do it through GitHub**, where anyone can read the logs. For the same reason, never write a member's name in an issue or a pull request.

### Do it yourself at Supabase

This works without any setup.

1. Open [Supabase](https://supabase.com/dashboard) and choose the project: `svendborgturen-live` for real members, `svendborgturen-test` for trying it out. **Check the name at the top.**
2. Open **SQL Editor**. SQL is the language that databases understand. Paste this line, put the person's name, phone number or whole email between the quotes, and press **Run**:

   ```sql
   select * from preview_removal('Asta Prøvesen');
   ```

   If the name has an apostrophe, write it twice: `'D''Arc Prøvesen'`.
3. **This is only a preview. Nothing has changed.** You see a line for each upcoming trip that would end. `role` says whether the person is the `driver` (the trip is cancelled) or a `passenger` (the seat becomes free), and `passengers` is how many have booked in all. `to_call` is who might not see the message in time: people without notifications, and everyone if the trip leaves within 30 minutes. Without upcoming trips, there is one line with the rest empty.
4. Is it the right person? Several people can have the same name, so compare the phone number too.
5. If you are sure, paste this line instead. Copy `member_id` and the whole `name` from the preview, and press **Run**:

   ```sql
   select remove_member('member_id goes here', 'Asta Prøvesen');
   ```

   If the id and the name don't belong together, it stops and removes nobody.
6. Call or text the people under `to_call`, and say only that the trip is cancelled or the seat is free. You can't see the list again after step 5, so write it down first.
7. Run the preview again. It should no longer find the person.
8. Supabase may save what you wrote. Delete the query from the list in the SQL Editor, so that the name isn't left there.

### Ask Claude to do it

Claude shows you the preview, and waits for your yes. This needs Supabase's connector, which lets Claude use your Supabase account.

**It gives Claude access to everything in your databases**, including all members' details, so connect it only when you need it:

1. In Claude, open **Settings**, **Connectors**, find **Supabase**, and connect it. If you are asked which projects it may use, choose only the one you need. Let Claude ask for permission each time it uses a tool.
2. Write for example: "Remove Asta Prøvesen from the live version."
3. Compare the name and phone number that Claude shows you, and answer yes or no.
4. Disconnect Supabase again when you are done.

What Claude shows you, including the name and phone number, stays in that conversation until you delete it.

## If it stops

| Message | What it means |
|---|---|
| `search_too_short` | Write at least two letters |
| `member_not_found` | Nobody has that id. They may already be gone |
| `name_does_not_match` | The id and the name belong to different people, or the name was changed. Run the preview again |
| `removed_emails_key_missing` | The secret key is gone, see "For whoever changes the code". Create an issue. Until it is back, nobody can be removed or sign up |

## Letting an email sign up again

If you removed the wrong person, they can sign up again as someone new after you run this in the SQL Editor:

```sql
delete from removed_emails where scrambled_email = scrambled_email('asta@example.com');
```

## What is kept

Only a scrambled form of the email: 64 letters and numbers that can't be turned back into the email. It is made with a secret key, so nobody else can test whether an email is on the list. We don't keep who it was or why. For 35 days, the account's id (a random code) and when it was closed are also kept, so that a restored [backup](backups.md) doesn't bring the account back.

The database made the key itself, and nobody has seen it. It is in Supabase's [Vault](https://supabase.com/docs/guides/database/vault), which locks it with another key that is kept outside the database.

## For Claude

1. Run `preview_removal` with Supabase's connector, in the project the owner named. If they didn't say test or live, ask.
2. Show the owner the project, name, phone number, every trip and booking that would end, and who to call, in plain words. If several people match, ask which one.
3. Wait until the owner answers yes to that preview. An earlier request to remove the person is not a yes.
4. Run `remove_member` with the id and name from the preview. Then run the preview again and tell the owner the result.
5. Without the connector, give the owner the steps under "Do it yourself". GitHub Actions has the database password too, but its logs are public, so it is never the way.

Keep the member's details in the conversation with the owner: not in the repository, an issue, a pull request or a saved note.

## For whoever changes the code

- `remove_member` saves the scrambled email and then calls `close_account`, in one step. `complete_sign_up` refuses the email. Every new way of signing up must do the same.
- **Backups:** the list is useless without its key. A copy of the database restored into a new project can't open the Vault. Signing up is then refused for everyone, so that nobody who was removed gets back in unnoticed. The [backup](backups.md) therefore keeps the key too, in a file of its own, and a restore puts it back.
