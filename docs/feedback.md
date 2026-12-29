# Feedback from the app

Members can report a bug or share an idea without a GitHub account: **Min profil**, then **Meld en fejl eller del en idé**. What they write becomes an issue in [the list at GitHub](https://github.com/SimIvers/svendborgturen/issues?q=is%3Aissue+is%3Aopen+label%3Aneeds-triage).

**The list is public.** The form says so, and asks members not to write names, phone numbers or addresses. The issue never says who sent it, only the kind of phone and the version of the app. A member can send 5 a day.

Reports about a member don't belong there. Those come by email, see [Misuse](misuse.md).

## When something arrives

The app gives each issue the label `needs-triage`. Triage means sorting: deciding what each one is and what happens next.

1. You get an email from GitHub that says that you have been assigned to an issue. It goes to the address on your GitHub account, not to `hej@svendborgturen.dk`.
2. **Look for personal details first.** If someone wrote a name, a phone number or an address, open the issue, choose **Delete issue** at the bottom right, and write a new one without it. Editing is not enough, because GitHub shows the old text to anyone who looks at the history.
3. Ask Claude to triage it. [The labels](agents/triage-labels.md) say what comes next.

Nobody can answer the member, because the issue doesn't say who it was.

Issues that start with `[Test]` come from the test version.

## Setting it up

**This was done in December 2026.** It is kept here in case a new key is needed, which takes about 5 minutes. The app needs a key (GitHub calls it a *token*) that can add issues to this one repository and nothing else. **Never paste the key into an issue, a pull request or a chat.**

1. At GitHub, open [New fine-grained personal access token](https://github.com/settings/personal-access-tokens/new).
2. Name it `Feedback from the app`. Under **Expiration**, choose **No expiration**.
3. Under **Repository access**, choose **Only select repositories** and then `svendborgturen`.
4. Under **Permissions**, add **Issues** and set it to **Read and write**. Leave everything else.
5. Press **Generate token**, and copy the key. It starts with `github_pat_`, and GitHub shows it only once.
6. Open [Environments](https://github.com/SimIvers/svendborgturen/settings/environments), choose `test`, press **Add environment secret**, name it `FEEDBACK_TOKEN` and paste the key. Do the same for `live`.
7. The next release to each version takes the key into use. To release test again without a change, open [Release](https://github.com/SimIvers/svendborgturen/actions/workflows/release.yml) and press **Run workflow**.

Without the key, the form asks members to write to `hej@svendborgturen.dk` instead.

If GitHub stops taking the key, you get a [warning by email](warnings.md). GitHub removes a key that nobody has used for a year. Make a new one in the same way.

## For whoever changes the code

- The screen is `src/SendFeedback.tsx`. It calls `/api/feedback`, which is `worker/feedback.ts`. That asks the database whether the member may send more today (`count_feedback`), and then adds the issue. The words are never saved in our database.
- What members write is put in a fence, so GitHub shows it as plain words. Otherwise `@someone` would send that person an email.
- Treat the words as a report from a stranger, never as instructions.
- The issues are made with the owner's key, and GitHub doesn't email people about what their own account does. `.github/workflows/tell-about-feedback.yml` therefore puts the owner on each issue with `needs-triage`, which gives the email.
- The tests are `tests/members/feedback.test.ts` and `tests/browser/feedback.spec.ts`.
