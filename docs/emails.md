# Emails

The app sends three emails, all in Danish and all from `hej@svendborgturen.dk`:

| Email | When | Says why |
|---|---|---|
| A code with 6 digits | Someone signs up or has forgotten their password | Someone has written this address in the app |
| A warning | An account has not been used for two years, see [the nightly clean-up](clean-up.md) | They have an account with this address |
| News of a new member, only to the owner | Someone has finished signing up | Nothing about who it is, only how many members there are now |

Everything about trips is sent as [notifications](notifications.md), never as email.

## How it works

1. Someone asks for a code. Supabase makes it, and hands it to our small program at Cloudflare. Supabase calls this a *Send Email hook*. A signature shows the program that the call really comes from Supabase.
2. The program hands the finished email to [Brevo](https://www.brevo.com), a company that delivers emails.
3. If Brevo doesn't answer or has a problem, the program tries once more. Brevo drops the second one if it already has the first, so nobody gets the same email twice.
4. If it still fails, the app says that something went wrong, and the owner [gets an email](warnings.md). The person can press **Send en ny kode**.

A warning about an unused account that can't be sent is tried again every night. The 30 days until the account is deleted don't start before Brevo has taken the email.

**The owner gets one email for each new member**, within a minute or two. It goes to `hej@svendborgturen.dk`, which is forwarded to the owner's inbox. It never says who the member is, so members' details stay out of that inbox. After 20 of these emails in a day, the rest are told in one email just after midnight. That leaves room for the codes, which come out of the same 300 emails a day. If Brevo doesn't take one, the program tries again after ten minutes. The test version sends them too, with `SvendborgTest` as the sender.

**Apart from that, the test version emails only the addresses on the owner's list** (`ALLOWED_EMAILS`). Anything after a plus is ignored: with `asta@example.com` on the list, `asta+1@example.com` and `asta+2@example.com` work too. Gmail, Outlook and iCloud deliver them all to the same inbox, so one inbox is enough to sign up many times.

## Setting it up

**This was done in December 2026.** It is kept here in case it has to be done again. Some buttons may have slightly different names. **Never paste a key into an issue, a pull request or a chat.**

### 1. Connect the web address to Cloudflare

1. Open [Cloudflare](https://dash.cloudflare.com), **Domains**, and press **Onboard a domain**. Write `svendborgturen.dk` and choose the **Free** plan.
2. Delete any records that Cloudflare found. They belong to the seller's empty start page. Press **Continue**.
3. Copy the two *name servers* (they tell the internet who looks after the web address). Where you bought it, replace the name servers there with these two.

Cloudflare emails you when it is done. It can take up to a day.

### 2. Forward the contact address to your own inbox

1. At Cloudflare, open **Compute**, **Email Service**, **Email Routing**, and press **Onboard Domain**. Choose `svendborgturen.dk` and press **Done**. Cloudflare adds the records it needs.
2. Open **Destination Addresses**, and add your own address. Open the email that Cloudflare sends you, and press **Verify email address**.
3. Open **Routing Rules**, press **Create routing rule**, write `hej`, choose **Send to an email** and your own address, and save.

A reply from your own inbox shows your own address, not `hej@`.

### 3. Prove to Brevo that the web address is ours

1. In [Brevo](https://app.brevo.com), open **Settings**, **Senders, Domains, IPs**, **Domains**, press **Add a domain** and write `svendborgturen.dk`.
2. If Brevo offers to do it automatically, choose that and sign in to Cloudflare. Otherwise copy each record that Brevo shows to Cloudflare, under **DNS**, **Records**. Turn the orange cloud (**Proxy status**) off for those of the type CNAME. Then press **Authenticate this email domain** in Brevo.
3. Under **Senders**, add the name `Svendborgturen` with the address `hej@svendborgturen.dk`.
4. Under **Settings**, **Transactional emails**, **Retention rules**: keep **All senders**, set the logs to **1 month**, and keep **Never store previews**. The privacy notice says so.
5. Under **Settings**, **Security**, **Authorized IPs**: if blocking is **Activated** for **API keys**, press **Deactivate for API**. Our program at Cloudflare has no fixed address, so Brevo would block it. If it isn't activated, look again after a month, because Brevo may turn it on by itself.

Brevo's records and Cloudflare's forwarding work side by side. Two rules if you ever change them: there may be only one record that starts with `v=spf1`, and only one named `_dmarc`.

### 4. Add the keys for test, then for live

Add these under [Environments](https://github.com/SimIvers/svendborgturen/settings/environments), first for `test` and then for `live`, with **Add environment secret**.

| Secret | Where it comes from |
|---|---|
| `BREVO_API_KEY` | Brevo: **Settings**, **SMTP & API**, **API Keys & MCP**, **Generate API key**. No expiration, not an MCP key. Make one for each version |
| `EMAIL_HOOK_SECRET` | Supabase, part 5 below |
| `ALLOWED_EMAILS`, only for `test` | The addresses that the test version may email, with a comma between them |

### 5. Let Supabase hand the codes to our program

Do this at [Supabase](https://supabase.com/dashboard) for `svendborgturen-test`, and then for `svendborgturen-live`.

1. Open **Authentication**, **Hooks**, press **Add hook** and choose **Send Email**. Choose **HTTPS** as the type.
2. Write the address:
   - test: `https://svendborgturen-test.simon-sport.workers.dev/api/send-email`
   - live: `https://svendborgturen.dk/api/send-email`
3. Press **Generate secret**, copy all of it (it starts with `v1,whsec_`), and add it at GitHub as `EMAIL_HOOK_SECRET`. Then save the hook.
4. Open **Authentication**, **Rate Limits**, and set emails to `100` per hour. Supabase starts at 2, which is too few.

### 6. Release

Open the newest run under [Release](https://github.com/SimIvers/svendborgturen/actions/workflows/release.yml) and press **Re-run all jobs**. The program gets new keys only in a release.

### 7. Open the live version at the web address

At Cloudflare, open **Workers & Pages**, `svendborgturen`, **Domains**, and add the custom domain `svendborgturen.dk`. Cloudflare does the rest.

### 8. Try it

1. On the test version, ask for a code with an address on the list. Do it with a Gmail, an Outlook and an iCloud inbox. The code should arrive within a minute, and not in spam.
2. Ask for one with another address. The app should refuse.
3. Send an email to `hej@svendborgturen.dk` from an address other than your own. It should arrive in your inbox.

## If emails end up in spam

A new web address has no reputation, so email services may distrust it for the first weeks. The app tells people to look in their spam folder.

1. Mark the email as **not junk**, and ask the first members to do the same.
2. Look at the email's source (in Outlook on a computer: the three dots, **View**, **View message source**). The line `Authentication-Results` should say `spf=pass`, `dkim=pass` and `dmarc=pass`. If one doesn't, check Brevo's records in part 3 above.

## Things to know

- **Brevo's free plan sends 300 emails a day**, for test and live together.
- **Brevo turns off a key that hasn't been used for 90 days.** The program uses it every night, so that this can't happen, and warns the owner if Brevo refuses it.
- **After "Go back" to a version from before emails existed**, no codes can be sent until the newer version is back.
- **At most 10 warnings are sent in one night.** The rest wait for the next.

## For whoever changes the code

- New members wait in the table `new_members` until the owner has been told. The limit of 20 is in `new_members_to_tell`. Both are in the migration `20261229180000_new_member_emails.sql`.
- `worker/emails.ts` sends, `worker/emailTexts.ts` puts the emails together, and the words are in `src/text.ts`.
- On a developer's computer Supabase sends the code itself, to a local inbox, with `supabase/templates/code.html`. A test checks that it is the same email. If you change the words, copy the result there.
- Supabase waits five seconds for the program. More tries, or longer ones, won't fit.
- Changing the email of an account is refused, because the app doesn't offer it.
