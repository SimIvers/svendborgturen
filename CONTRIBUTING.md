# Contributing

Thank you for wanting to help. Danish and English are both fine. Svendborgturen is run by one person in their spare time, so an answer can take some days.

## Bugs and ideas

[Open an issue](https://github.com/SimIvers/svendborgturen/issues/new/choose), or use the form in the app. Everyone can read issues, so leave out phone numbers, addresses and other people's names. Security problems go [another way](SECURITY.md).

## Changing the code

Please write an issue before you make anything big, so that you don't spend time on something that doesn't fit.

1. Make your own copy of the repository with **Fork** at the top of its GitHub page, and [start the app on your computer](README.md#try-it-on-your-computer).
2. Make a branch (a separate line of work) for your change.
3. Start with a test that fails, and then write the code that makes it pass. [How the app is tested](docs/testing.md) shows how.
4. Open a pull request (a proposed change) to `main`. Say what it changes for members, and link to the issue.

GitHub then runs the [automatic checks](docs/testing.md#2-on-every-pull-request). If it is your first pull request, they may wait until the owner starts them. All of them must be green before the change can be merged. Merging updates the test version, and members get the change when the owner [approves the release](docs/releases.md).

## Rules that are easy to miss

- **Never use real people.** Names, phone numbers, emails and addresses in tests, pictures and examples must be made up.
- **Use [our words](CONTEXT.md)** in code, tests and text.
- **All text that members see** is in Danish and in `src/text.ts`.
- **Never edit a migration** (a file in `supabase/migrations`) that has been merged. Add a new one, and make sure that [the previous app still works](docs/releases.md#rule-for-changing-the-database).
- **If you change what is saved, who sees it, how long it is kept or which companies handle it,** update the privacy notice in the same pull request. It is the part called `privacy` in `src/text.ts`.
- **If you change how something works,** update its page in `docs` too.

By contributing, you agree that your change is shared under the [MIT licence](LICENSE).
