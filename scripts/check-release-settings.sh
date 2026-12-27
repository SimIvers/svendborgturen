#!/usr/bin/env bash
# Stops unless live waits for the owner's approval and only main can be released.
# Without those settings, GitHub would change live without asking. GitHub runs this before
# every release and every "go back".
set -euo pipefail

stop() {
  echo "::error::$1 See docs/releases.md."
  exit 1
}

for version in test live; do
  environment="repos/$GITHUB_REPOSITORY/environments/$version"
  settings=$(gh api "$environment") || stop "The environment '$version' is missing."

  if jq -e '.deployment_branch_policy.custom_branch_policies == true' <<<"$settings" >/dev/null; then
    branches=$(gh api "$environment/deployment-branch-policies" --jq '[.branch_policies[].name] | join(" ")')
  else
    branches="any branch"
  fi
  [ "$branches" = main ] || stop "The environment '$version' must be limited to the branch main, but allows: $branches."

  if [ "$version" = live ]; then
    jq -e 'any(.protection_rules[]; .type == "required_reviewers")' <<<"$settings" >/dev/null ||
      stop "The environment 'live' does not ask for approval. Turn on required reviewers."
  fi
done
