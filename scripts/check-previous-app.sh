#!/usr/bin/env bash
# Checks that the app from before a change still works with the database from after it, so that the release can be
# undone (docs/releases.md). Also puts the new database rules on top of saved trips and bookings, as a release does.
#   scripts/check-previous-app.sh [commit to compare with, usually the one before]
#   scripts/check-previous-app.sh live
# With "live" it compares with what members have now, which can be many changes behind.
# It rebuilds the database on this computer. GitHub runs it both ways on every pull request.
set -euo pipefail
cd "$(dirname "$0")/.."

folder=supabase/migrations
if [ "${1:-}" = live ]; then
  if ! previous=$(scripts/live-release.sh https://svendborgturen.dk); then
    # It must still be possible to merge what repairs live. The daily check tells the owner that live is down.
    echo "::warning::Live doesn't say which release it is, so this change is only compared with the last merged one."
    exit 0
  fi
  if [ "$previous" = "$(git rev-parse HEAD^1)" ]; then
    echo "Live has the last merged change, so the other check covers it."
    exit 0
  fi
  echo "Live was made from $previous"
else
  previous=$(git rev-parse "${1:-HEAD^1}")
fi

stop() {
  echo "::error::$1"
  exit 1
}

edited=$(git diff --name-only --no-renames --diff-filter=MDT "$previous" HEAD -- "$folder")
[ -z "$edited" ] || stop "Never edit or remove a migration that has been merged. Add a new one instead: $edited"

new=$(git diff --name-only --no-renames --diff-filter=A "$previous" HEAD -- "$folder")
if [ -z "$new" ]; then
  echo "The database doesn't change, so the previous app still fits."
  exit 0
fi

# Supabase refuses a migration that is older than the newest one it has. That would only show in the release.
newest=$(git ls-tree --name-only "$previous" "$folder/" | sort | tail -n 1)
for file in $new; do
  [[ $file > $newest ]] || stop "$file must have a later time in its name than $newest."
done

# A rule that is changed on purpose can make a test of the previous app fail. The new migration then says so:
#   -- previous app may fail: the name of the test
skipped=$(sed -n 's/^-- previous app may fail: *//p' $new)

previous_app=$(mktemp -d)
trap 'git worktree remove --force "$previous_app"' EXIT
git worktree add --quiet --detach "$previous_app" "$previous"
(cd "$previous_app" && npm ci --no-audit --no-fund)

run_previous_tests() {
  local skip=()
  if [ -n "$skipped" ]; then
    echo "Left out, as the new migration asks: $skipped"
    # Turns the names into one pattern. Signs with a special meaning in a pattern match any one sign.
    skip=(--grep-invert "$(sed 's/[^[:alnum:] ]/./g' <<<"$skipped" | paste -sd '|')")
  fi
  (cd "$previous_app" && npx playwright test --project android --trace off "$@" "${skip[@]}")
}

echo "The previous app with the previous database, to fill it with members, trips and bookings"
npx supabase start --workdir "$previous_app"
npx supabase db reset --local --workdir "$previous_app"
run_previous_tests booking cancelling leaving notifications

echo "Updating the database: $new"
npx supabase migration up

echo "The previous app with the new database"
run_previous_tests
echo "The previous app still works."
