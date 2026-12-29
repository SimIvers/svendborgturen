#!/usr/bin/env bash
# Says which commit a version of the app was made from, by asking the app itself. GitHub's own list can't tell,
# because it doesn't know what "Go back" brought back.
#   scripts/live-release.sh https://svendborgturen.dk
set -euo pipefail

answer=$(curl --fail --silent --show-error --retry 3 --retry-delay 1 --retry-all-errors --max-time 20 "$1/release.txt")
if [[ $answer =~ ^[0-9a-f]{40}$ ]]; then
  echo "$answer"
elif [[ $answer == '<!doctype html>'* ]]; then
  # Without that file, the app answers with its first page. Only the release of 28 December 2026 can be live without it.
  echo 864880e577a6a67ceeaf48936638620d5ebd1937
else
  echo "$1 did not say which release it is." >&2
  exit 1
fi
