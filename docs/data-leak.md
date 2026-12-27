# If data leaks

For the owner. A leak means that someone has seen, taken, changed or deleted members' details without being allowed to. A stolen laptop, a lost password or a mistake in the app counts too, not only a hacker. **If you aren't sure, begin anyway.**

**The most important rule: from the moment you know that details have leaked, you have 72 hours to tell Datatilsynet**, the Danish data protection authority. Weekends and holidays count. You don't need to know everything first. You can send more later.

Write down what you find and when, from the first minute. You need it for the report. **Don't write about it in an issue or a pull request**: they are public, and others could use the same hole before it is closed. Claude can help you with every step, but [must not see members' details](removing-a-member.md).

## 1. The first 15 minutes: stop it

1. **Save the traces.** Supabase deletes its logs after one day. Open `svendborgturen-live` at [Supabase](https://supabase.com/dashboard), choose **Logs**, set the time to the last 24 hours, and use **Download logs** for each of API Gateway, Auth and Postgres. Skip this for now if details are visible to strangers at this very moment.
2. **Save the members' emails**, because you may have to write to them. In the **SQL Editor**, run the line below, and download the answer as a file on your own computer. Delete the file when it is all over.

   ```sql
   select email from auth.users;
   ```
3. **Close the app.** At Supabase, choose **Settings**, **General**, **Pause project**. Nobody can read or change anything after that, not even with a stolen key. Members see that there is no connection. **Resume project** opens it again.

Is only one member's account affected, because someone else knows their password? Then don't close the app. Ask the member to choose **Glemt adgangskode?** when signing in. A new password signs out everyone else, within an hour at the latest.

## 2. The first day: shut them out

Find the lines that fit what happened. If you don't know, do all of them. Do the first one first: whoever is in your email can get into everything else.

| What someone may have got into | What to do |
|---|---|
| Your own email | Choose a new password, turn on two-step sign-in, and sign out everywhere |
| Your account at [GitHub](https://github.com/settings/security), [Supabase](https://supabase.com/dashboard/account/security), [Cloudflare](https://dash.cloudflare.com/profile/authentication), Brevo, Sentry or Simply.com | The same. Then replace the keys below that belong to that account. [GitHub's security log](https://github.com/settings/security-log) shows what has been done there |
| The database password | Supabase: open the project, press **Connect** at the top, and choose **Reset database password**. Then put the new one in `DATABASE_PASSWORD` at GitHub, both [here](https://github.com/SimIvers/svendborgturen/settings/environments) under `live` and in the [backup repository](https://github.com/SimIvers/svendborgturen-backup/settings/secrets/actions) |
| Supabase's secret key | Supabase, **Project Settings**, **API Keys**: delete the secret key. The app doesn't use it |
| The key for updating the app (`CLOUDFLARE_API_TOKEN`) | Cloudflare, **Manage Account**, **Account API Tokens**: delete it, make a new one as in [releases](releases.md#4-add-the-keys-for-test-then-for-live), and put it at GitHub |
| The keys for emails | Delete the key at Brevo and the hook's secret at Supabase, and make new ones as in [emails](emails.md#4-add-the-keys-for-test-then-for-live) |
| The keys for notifications | See [notifications](notifications.md#the-keys) |
| The secret key for the backups | Make a new pair as in [backups](backups.md#setting-it-up). Then delete the old runs of **Nightly backup** and **Closed accounts** in the backup repository, because the old key still opens them |
| The database itself, or members' sign-ins | Sign everyone out, see below |

New keys at GitHub only work after a release: open the newest run under [Release](https://github.com/SimIvers/svendborgturen/actions/workflows/release.yml), press **Re-run all jobs**, and approve live.

**To sign everyone out**, open the project again and run this in the **SQL Editor**. It also removes all passwords, so everyone must choose a new one with **Glemt adgangskode?**. Leave out the second line if the passwords can't have leaked. They are stored scrambled, but a simple password can still be guessed from that.

```sql
delete from auth.sessions;
update auth.users set encrypted_password = '';
```

Someone who is already in can stay for up to an hour after this. To end that at once, open [JWT keys](https://supabase.com/dashboard/project/_/settings/jwt), press **Rotate keys**, and then revoke the old key.

**Don't open the app again before the hole is closed.** If it is in the app, ask Claude to fix it.

## 3. Find out what was taken

You need to be able to answer these. "We don't know yet" is a fine answer to begin with.

- What happened, when did it begin, and when did you find out?
- Which details, and about how many people? The [privacy notice](https://svendborgturen.dk/privatliv) lists everything that is saved.
- Can it hurt them? For example, a phone number, or a home address together with the times when someone is away.

The logs from step 1 show who asked the database for what. Look for many requests from the same internet address, or at odd hours. They hold internet addresses, so don't give them to Claude. Ask Claude what to look for instead.

## 4. Within 72 hours: tell Datatilsynet

Fill in the form **[Indberetning af brud på sikkerhed](https://virk.dk/myndigheder/stat/SAMSIK/selvbetjening/Indberetning_af_brud_paa_sikkerhed/)** at Virk. You sign in with MitID. [Datatilsynet explains it here](https://www.datatilsynet.dk/sikkerhedsbrud/anmeld-sikkerhedsbrud).

- It asks what happened, what it can mean for the people, what you have done about it, and how to reach you.
- **Don't write members' names or details in it**, unless a field asks for them.
- **Download a copy** when you have sent it. It is deleted from their system after 30 days.
- Are you late? Send it anyway, and say why.
- In doubt? Call Datatilsynet at **33 19 32 00** (Monday, Tuesday, Thursday and Friday from 10 to 12.30), or write to dt@datatilsynet.dk.

You may leave out the report only if the leak is unlikely to harm anyone, for example if a locked backup was taken but not its key. If you are in doubt, report it. Either way, **keep a note** of what happened, what it could mean and what you did. The law asks for that every time.

## 5. Tell the members

You must tell the people affected, without waiting, if it can hurt them seriously. Tell them in all other cases too, unless it is clear that nothing can come of it. They trusted you with their details.

Write from your own inbox, with everyone in **Bcc** so that they can't see each other's addresses. Many inboxes allow only some hundred addresses a day. Change what is in brackets:

> **Emne: Vigtigt om dine oplysninger i Svendborgturen**
>
> Hej
>
> [Den 3. marts] opdagede vi, at [en fremmed har haft adgang til oplysninger i Svendborgturen]. Det gælder [navn, telefonnummer og e-mail]. [Adgangskoder er ikke med.]
>
> Det kan betyde, at [du får opkald eller beskeder fra nogen, der udgiver sig for at være en anden]. Du skal [være ekstra forsigtig med links og aldrig give koder til nogen]. [Vælg en ny adgangskode i appen under "Glemt adgangskode?". Har du brugt den samme andre steder, så skift den også dér.]
>
> Vi har [lukket hullet og fortalt Datatilsynet om det]. Du kan skrive til mig på hej@svendborgturen.dk, hvis du har spørgsmål. Jeg er ked af, at det er sket.
>
> Venlig hilsen
> Simon Iversen, Svendborgturen

## 6. Afterwards

- Was data changed or deleted? [Restore a backup](backups.md#restoring-for-real) from before it happened.
- Create an issue about what to improve, but only when the hole is closed.
- Delete the file with emails and the logs from your computer when Datatilsynet has closed the case.

## Who to contact

| | |
|---|---|
| Datatilsynet | [datatilsynet.dk](https://www.datatilsynet.dk/kontakt), 33 19 32 00 |
| Supabase | [Support](https://supabase.com/dashboard/support/new) |
| Cloudflare | [Support](https://dash.cloudflare.com/?to=/:account/support) |
| GitHub | [Support](https://support.github.com) |
| Brevo | [Help](https://help.brevo.com) |
| Sentry | [Help](https://www.sentry.help) |

## Once a year

Read this page, check that the links work and that two-step sign-in is on everywhere, and [practise a restore](backups.md#practising-a-restore).
