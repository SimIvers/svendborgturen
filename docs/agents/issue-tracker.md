# Issue tracker: GitHub

Issues and specs for this repo live as GitHub issues in `SimIvers/svendborgturen`. They are public.

Use `gh api` (REST) for all operations. `gh issue` and `gh pr` use GraphQL, which Claude's cloud sessions refuse.

## Conventions

`R` stands for `repos/SimIvers/svendborgturen`. Write it out in full in each command.

- **Create an issue**: `gh api R/issues -f title="..." -F body=@body.md -f "labels[]=..."`
- **Read an issue**: `gh api R/issues/<number>` and `gh api "R/issues/<number>/comments?per_page=100"`
- **List issues**: `gh api "R/issues?state=open&labels=<label>&per_page=100" --jq '.[] | select(.pull_request | not) | {number, title, labels: [.labels[].name]}'`. This endpoint also returns pull requests, so the `select` is needed. Read further pages with `&page=N`.
- **Comment on an issue**: `gh api R/issues/<number>/comments -F body=@comment.md`
- **Add a label**: `gh api R/issues/<number>/labels -f "labels[]=..."`
- **Remove a label**: `gh api -X DELETE R/issues/<number>/labels/<label>`
- **Close**: comment first, then `gh api -X PATCH R/issues/<number> -f state=closed -f state_reason=completed` (or `not_planned`)

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

GitHub shares one number space across issues and PRs. `gh api R/issues/<number>` works for both, and a PR has a `pull_request` field.

## When a skill says "publish to the issue tracker"

Create a GitHub issue.

## When a skill says "fetch the relevant ticket"

Read the issue and its comments.

## Blocking and sub-issues

Both take the other issue's numeric **database id** (`gh api R/issues/<number> --jq .id`), not its `#number`.

- **Blocked by**: `gh api R/issues/<number>/dependencies/blocked_by -F issue_id=<blocker id>`
- **Sub-issue**: `gh api R/issues/<parent number>/sub_issues -F sub_issue_id=<child id>`

A ticket is ready when every issue blocking it is closed. If either call fails, put `Blocked by: #<n>` or `Part of #<n>` at the top of the issue body instead.

## Wayfinding operations

Used by `/wayfinder`. The **map** is one issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body.

- **Child ticket**: a sub-issue of the map, labelled `wayfinder:<type>` (`research`, `prototype`, `grilling` or `task`).
- **Next ticket**: the first open child, in map order, with no open blocker and no assignee.
- **Claim**: `gh api R/issues/<number>/assignees -f "assignees[]=SimIvers"`, before any other change.
- **Resolve**: comment with the answer, close the issue, then add a one-line summary with a link to the map's Decisions-so-far.
