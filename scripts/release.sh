#!/usr/bin/env bash
# Releases the code in this folder to one version: scripts/release.sh test|live
# GitHub runs it, see .github/workflows/release.yml. Any failure stops it, so the app never
# changes when its database could not be updated.
set -euo pipefail

version=$1
case $version in test | live) ;; *) echo "Say which version: test or live"; exit 1 ;; esac

for name in CLOUDFLARE_ACCOUNT_ID CLOUDFLARE_API_TOKEN DATABASE_ADDRESS DATABASE_PASSWORD SUPABASE_PUBLISHABLE_KEY; do
  if [ -z "${!name:-}" ]; then
    echo "::error::$name is missing for the $version version. See docs/releases.md."
    exit 1
  fi
done

# DATABASE_ADDRESS is copied from Supabase with a placeholder in brackets where the password goes.
if [[ ! $DATABASE_ADDRESS =~ ^postgres(ql)?://postgres\.([a-z0-9]+):\[[^]]*\]@[^/]+/postgres$ ]]; then
  echo "::error::DATABASE_ADDRESS is not the Session pooler address with the password left out. See docs/releases.md."
  exit 1
fi
project=${BASH_REMATCH[2]}
supabase_url="https://$project.supabase.co"

if [ "$version" = live ] && [ "$project" = "${TEST_DATABASE:?The name of the test database is needed}" ]; then
  echo "::error::Live has been given the keys of the test database. See docs/releases.md."
  exit 1
fi
if [[ $SUPABASE_PUBLISHABLE_KEY != sb_publishable_* ]]; then
  echo "::error::SUPABASE_PUBLISHABLE_KEY must be the key that starts with sb_publishable_. Never use the secret key here."
  exit 1
fi

password=$(jq -rn '$ENV.DATABASE_PASSWORD | @uri')
# GitHub hides the password itself in the log, but not this spelling of it. In this command, % is written %25.
echo "::add-mask::${password//%/%25}"
database="${DATABASE_ADDRESS/\[*\]/$password}?sslmode=require"

echo "Updating the $version database"
npx supabase db push --remote="$database" --yes
npx supabase db query --remote="$database" --file scripts/test-clock-is-absent.sql --yes

echo "Checking that the public key belongs to the same database"
curl --fail --silent --show-error --retry 5 --retry-all-errors --max-time 30 \
  --request POST --header "apikey: $SUPABASE_PUBLISHABLE_KEY" "$supabase_url/rest/v1/rpc/stay_awake"

# Notifications need keys that nobody ever sees. The first release makes them here, and later ones leave them alone,
# because with new keys every phone would have to be connected again.
new_keys=$(mktemp -d)
trap 'rm -rf "$new_keys"' EXIT
secrets=()
push_key=$(curl --fail --silent --show-error --retry 5 --retry-all-errors --max-time 30 \
  --request POST --header "apikey: $SUPABASE_PUBLISHABLE_KEY" "$supabase_url/rest/v1/rpc/push_public_key")
if [ "$push_key" = null ]; then
  echo "Making the keys for notifications"
  node scripts/make-sender-keys.ts "$new_keys"
  secrets=(--secrets-file "$new_keys/secrets.json")
fi

# Where error reports go. The app works without it.
sentry_dsn=${SENTRY_DSN:-}
if [ -z "$sentry_dsn" ]; then
  echo "::warning::SENTRY_DSN is missing, so nobody is told if the $version version crashes. See docs/warnings.md."
elif [[ ! $sentry_dsn =~ ^https://[a-z0-9]+@[a-z0-9.-]+/[0-9]+$ ]]; then
  echo "::error::SENTRY_DSN is not an address from Sentry. Copy it again. See docs/warnings.md."
  exit 1
fi
commit=$(git rev-parse HEAD)

echo "Updating the $version app"
# The app gets these when it is built. All are public.
VITE_SUPABASE_URL=$supabase_url VITE_SUPABASE_PUBLIC_KEY=$SUPABASE_PUBLISHABLE_KEY \
  VITE_SENTRY_DSN=$sentry_dsn VITE_RELEASE=$commit npm run "build:$version"
output=$(mktemp)
WRANGLER_OUTPUT_FILE_PATH=$output npx wrangler deploy --env "$version" \
  --var "SUPABASE_URL:$supabase_url" --var "SUPABASE_PUBLISHABLE_KEY:$SUPABASE_PUBLISHABLE_KEY" \
  --var "VERSION:$version" --var "RELEASE:$commit" --var "SENTRY_DSN:$sentry_dsn" "${secrets[@]}"
# Last, so that the next release makes new ones if Cloudflare didn't get these.
if [ "$push_key" = null ]; then npx supabase db query --remote="$database" --file "$new_keys/sender.sql" --yes; fi
address=$(jq -r 'select(.type == "deploy") | .targets[]? | select(startswith("https://"))' "$output" | head -n 1)
if [ -z "$address" ]; then
  echo "::error::Cloudflare did not say where the $version app is."
  exit 1
fi

echo "Checking that $address shows the new app"
for attempt in {1..12}; do
  # The header makes Cloudflare treat this as someone opening a page.
  if curl --fail --silent --max-time 10 --header 'Sec-Fetch-Mode: navigate' "$address/mine-ture" | cmp --silent - "dist/$version/index.html"; then
    echo "The $version version is updated: $address"
    if [ -n "${GITHUB_OUTPUT:-}" ]; then printf '%s\n' "address=$address" "database=$project" >>"$GITHUB_OUTPUT"; fi
    exit 0
  fi
  sleep 5
done
echo "::error::$address does not show the new app."
exit 1
