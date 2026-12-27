# Svendborgturen

A free community ride sharing web app for phones, for trips between Svendborg and Nyborg station. The app's text is in Danish. Code, issues and documentation are in English.

## Working rules

- This repository is public. Never commit or post secrets, or members' names, phone numbers, emails or addresses. Use made-up people in tests and examples.
- Make every change on a branch and open a pull request. Never push to `main`.
- Work test-first. A bug fix starts with a test that fails because of the bug.
- The previous version of the app must keep working after a database change, so that a release can be undone. See `docs/releases.md`.
- Use the `ui-ux-pro-max:design` skill whenever you build or change a screen. Keep the minimalist Scandinavian look the owner approved in the prototype, and use the skill to refine it, not replace it.
- The owner is new to programming. Explain terms in plain language in pull requests and issues.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels, plus `urgent`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `CONTEXT.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Cloud sessions

Before running tests in a cloud container, see `docs/agents/cloud-sessions.md`.

### Removing a member

When the owner asks to remove, ban or block someone from the app, follow `docs/removing-a-member.md`.
