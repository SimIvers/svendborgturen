#!/usr/bin/env bash
# Releases the code in this folder to one version: scripts/release.sh test|live
# GitHub runs it, see .github/workflows/release.yml. Any failure stops it, so the app never
# changes when its database could not be updated.
set -euo pipefail
source "$(dirname "$0")/database-address.sh"

version=$1
case $version in test | live) ;; *) echo "Say which version: test or live"; exit 1 ;; esac

for name in CLOUDFLARE_ACCOUNT_ID CLOUDFLARE_API_TOKEN DATABASE_ADDRESS DATABASE_PASSWORD SUPABASE_PUBLISHABLE_KEY; do
  if [ -z "${!name:-}" ]; then
    echo "::error::$name is missing for the $version version. See docs/releases.md."
    exit 1
  fi
done

use_database_secrets # Sets $project and $database.
supabase_url="https://$project.supabase.co"

if [ "$version" = live ] && [ "$project" = "${TEST_DATABASE:?The name of the test database is needed}" ]; then
  echo "::error::Live has been given the keys of the test database. See docs/releases.md."
  exit 1
fi
if [[ $SUPABASE_PUBLISHABLE_KEY != sb_publishable_* ]]; then
  echo "::error::SUPABASE_PUBLISHABLE_KEY must be the key that starts with sb_publishable_. Never use the secret key here."
  exit 1
fi

# The owner sets these by hand at Supabase, so make sure that nobody can sign up with an email that isn't theirs.
echo "Checking the sign-in settings"
sign_in=$(curl --fail --silent --show-error --retry 5 --retry-all-errors --max-time 30 \
  --header "apikey: $SUPABASE_PUBLISHABLE_KEY" "$supabase_url/auth/v1/settings")
if ! jq -e '.mailer_autoconfirm == false and .phone_autoconfirm == false and .external.anonymous_users == false' <<<"$sign_in" >/dev/null; then
  problem="At Supabase, 'Confirm email' and 'Confirm phone' must be on for $version, and anonymous sign-ins off. See docs/sign-in-settings.md."
  if [ "$version" = live ]; then
    echo "::error::$problem"
    exit 1
  fi
  echo "::warning::$problem"
fi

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
echo '{}' >"$new_keys/secrets.json"
push_key=$(curl --fail --silent --show-error --retry 5 --retry-all-errors --max-time 30 \
  --request POST --header "apikey: $SUPABASE_PUBLISHABLE_KEY" "$supabase_url/rest/v1/rpc/push_public_key")
if [ "$push_key" = null ]; then
  echo "Making the keys for notifications"
  node scripts/make-sender-keys.ts "$new_keys"
fi

# What emails need, from the owner. See docs/emails.md. Cloudflare keeps what it got before if one is missing here.
if [ -n "${BREVO_API_KEY:-}" ] && [[ ! $BREVO_API_KEY =~ ^xkeysib-[A-Za-z0-9-]+$ ]]; then
  echo "::error::BREVO_API_KEY must be an API key from Brevo, which starts with xkeysib-. See docs/emails.md."
  exit 1
fi
if [ -n "${EMAIL_HOOK_SECRET:-}" ] && [[ ! $EMAIL_HOOK_SECRET =~ ^v1,whsec_[A-Za-z0-9+/]+=*$ ]]; then
  echo "::error::EMAIL_HOOK_SECRET must be the whole secret from Supabase, which starts with v1,whsec_. See docs/emails.md."
  exit 1
fi
# Opens the totals for the owner's dashboard, so it must be too long to guess. The app works without it.
# A copied key often ends with a line break that nobody sees, so that is left out.
FIGURES_KEY=$(printf %s "${FIGURES_KEY:-}")
if [ -n "$FIGURES_KEY" ] && [[ ! $FIGURES_KEY =~ ^[A-Za-z0-9_-]{32,}$ ]]; then
  echo "::error::FIGURES_KEY must be at least 32 letters and digits. See docs/statistics.md."
  exit 1
fi
# Lets members' feedback into the list at GitHub. The app works without it, but asks them to write an email instead.
if [ -n "${FEEDBACK_TOKEN:-}" ] && [[ ! $FEEDBACK_TOKEN =~ ^github_pat_[A-Za-z0-9_]+$ ]]; then
  echo "::error::FEEDBACK_TOKEN must be a fine-grained token from GitHub, which starts with github_pat_. See docs/feedback.md."
  exit 1
fi
if [ -z "${FEEDBACK_TOKEN:-}" ]; then
  echo "::warning::FEEDBACK_TOKEN is missing, so members of the $version version may not be able to send feedback. See docs/feedback.md."
fi
for name in BREVO_API_KEY EMAIL_HOOK_SECRET; do
  if [ -z "${!name:-}" ]; then
    echo "::warning::$name is missing, so the $version version may not be able to send emails. See docs/emails.md."
  fi
done
if [ "$version" = test ] && [ -z "${ALLOWED_EMAILS:-}" ]; then
  echo "::warning::ALLOWED_EMAILS is missing, so the test version may not email anyone. See docs/emails.md."
fi
# The values are read from the environment, so that they are never part of a command that others could see.
jq '. + ({BREVO_API_KEY: env.BREVO_API_KEY, EMAIL_HOOK_SECRET: env.EMAIL_HOOK_SECRET, ALLOWED_EMAILS: env.ALLOWED_EMAILS,
  FIGURES_KEY: env.FIGURES_KEY, FEEDBACK_TOKEN: env.FEEDBACK_TOKEN}
  | with_entries(select((.value // "") != "")))' "$new_keys/secrets.json" >"$new_keys/all-secrets.json"

# Where error reports go. The app works without it.
sentry_dsn=${SENTRY_DSN:-}
if [ -z "$sentry_dsn" ]; then
  echo "::warning::SENTRY_DSN is missing, so nobody is told if the $version version crashes. See docs/warnings.md."
elif [[ ! $sentry_dsn =~ ^https://[a-z0-9]+@[a-z0-9.-]+/[0-9]+$ ]]; then
  echo "::error::SENTRY_DSN is not an address from Sentry. Copy it again. See docs/warnings.md."
  exit 1
fi
# Cloudflare's check that someone is a person. Without the key, the app doesn't ask.
if [ -n "${VITE_TURNSTILE_SITE_KEY:-}" ] && [[ ! $VITE_TURNSTILE_SITE_KEY =~ ^0x[A-Za-z0-9_-]{10,30}$ ]]; then
  # The secret key has the same start but is usually longer, and the app would show it to everyone.
  echo "::error::TURNSTILE_SITE_KEY must be the site key from Cloudflare, and never the secret key. See docs/sign-in-settings.md."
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
  --var "VERSION:$version" --var "RELEASE:$commit" --var "SENTRY_DSN:$sentry_dsn" \
  --secrets-file "$new_keys/all-secrets.json"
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
